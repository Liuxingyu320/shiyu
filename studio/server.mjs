import { createServer } from "node:http";
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { makeRegistry, change, clientView, adminView, checkLogin } from "./registry.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const host = "127.0.0.1";
const shared = ["ui.mjs", "domain.mjs", "style.css"];
const files = {
  client: [...shared, "app.mjs", "space.mjs", "style-engine.mjs", "views.mjs", "dialogs.mjs"],
  admin: [...shared, "admin.mjs"],
};
const error = (code, msg) => Object.assign(Error(msg), { code });
// The browser and Electron use the same role restrictions, storage and login
// rules. Electron calls the service in-process without opening HTTP ports.
export function studioHeaders(mime) {
  return {
    "Content-Type": mime + "; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Frame-Options": "DENY",
  };
}
export function studioAsset(role, path) {
  const name = path === "/" ? role + ".html" : path.slice(1);
  if (!Object.hasOwn(files, role) || !path.startsWith("/") ||
      (path !== "/" && !files[role].includes(name))) throw error(404, "页面不存在");
  const mime = name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : "text/javascript";
  return { body: readFileSync(join(root, "public", name)), mime };
}
export function failure(e) {
  const status = Number.isInteger(e.code) ? e.code : e instanceof SyntaxError ? 400 : 500;
  const message = status === 500 ? "本机服务操作失败，请检查存储空间。" :
    e instanceof SyntaxError ? "请求格式无效" : e.message;
  return { status, body: { error: message } };
}
export async function readBody(stream) {
  const parts = [];
  let length = 0;
  for await (const chunk of stream) {
    length += chunk.length;
    if (length > 16384) throw error(413, "请求过大");
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
export function createStudioService(dir) {
  const dbfile = dir && join(dir, "registry.json");
  let db = dbfile && existsSync(dbfile) ? JSON.parse(readFileSync(dbfile, "utf8")) : makeRegistry();
  const sessions = new Map(),
    fails = new Map();
  function save(next) {
    if (dir) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tmp = dbfile + "." + randomUUID() + ".tmp";
      writeFileSync(tmp, JSON.stringify(next), { mode: 0o600, flag: "wx" });
      renameSync(tmp, dbfile);
    }
    db = next;
  }
  function request(role, path, b, token) {
    if (!b || typeof b !== "object" || Array.isArray(b)) throw error(400, "格式错误");
    if (role !== "admin" && role !== "client") throw error(403, "未知角色");
    if (role === "admin") {
      if (path === "/api/change") {
        let next;
        try {
          next = change(db, b);
        } catch (e) {
          throw error(409, e.message);
        }
        save(next);
        if (["toggle", "unpair"].includes(b.op))
          for (const [k, v] of sessions) if (v.customer === b.customer) sessions.delete(k);
      } else if (path !== "/api/registry") throw error(404, "未知的管理操作");
      return adminView(db);
    }
    const now = Date.now();
    for (const [k, v] of sessions) if (v.until <= now) sessions.delete(k);
    if (path === "/api/login") {
      const next = structuredClone(db);
      let customer;
      if (b.demo === true) {
        customer = "sample";
        if (!db.customers.find((c) => c.id === customer)?.active) throw error(401, "示例账号已停用");
      } else {
        const login = String(b.login || "").toLowerCase();
        const f = (fails.get(login) || []).filter((t) => t > now - 60000);
        if (f.length >= 5) throw error(429, "尝试过多，一分钟后再试。");
        try {
          customer = checkLogin(next, login, b.password, b.device);
        } catch (e) {
          fails.set(login, [...f, now]);
          throw error(401, e.message);
        }
        fails.delete(login);
        if (db.revision !== next.revision) save(next);
      }
      const sid = randomUUID();
      sessions.set(sid, { customer, until: now + 12 * 3600000 });
      return { session: sid, ...clientView(db, customer) };
    }
    if (path === "/api/logout") {
      sessions.delete(token);
      return { ok: true };
    }
    if (path !== "/api/status") throw error(404, "未知的客户端操作");
    const s = sessions.get(token);
    if (!s) throw error(401, "登录已结束，请重新登录。");
    return clientView(db, s.customer);
  }
  return { request, initialize() { if (dir && !existsSync(dbfile)) save(db); } };
}
export async function startStudio({
  clientPort = 18468,
  adminPort = 18469,
  dir = join(root, "../.runtime/studio"),
} = {}) {
  const service = createStudioService(dir);
  const ports = {}, servers = [];
  function make(role) {
    return createServer(async (req, res) => {
      const origin = host + ":" + ports[role],
        path = req.url;
      const emit = (data, status = 200, mime = "application/json") => {
        res.writeHead(status, studioHeaders(mime));
        res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
      };
      try {
        if (
          req.headers.host !== origin ||
          (req.headers.origin && req.headers.origin !== "http://" + origin) ||
          (req.headers["sec-fetch-site"] === "cross-site" && req.headers["sec-fetch-mode"] !== "navigate")
        )
          throw error(403, "仅接受本机同源访问");
        if (req.method === "GET") {
          const { body, mime } = studioAsset(role, path);
          return emit(body, 200, mime);
        }
        if (
          req.method !== "POST" ||
          req.headers.origin !== "http://" + origin ||
          !/^application\/json(;|$)/.test(req.headers["content-type"] || "")
        )
          throw error(403, "仅接受同源操作");
        const b = await readBody(req);
        return emit(service.request(role, path, b, req.headers["x-studio-session"]));
      } catch (e) {
        const { status, body } = failure(e);
        emit(body, status);
      }
    });
  }
  const close = () =>
    Promise.all(
      servers.map(
        (s) =>
          new Promise((resolve) => {
            s.close(resolve);
            s.closeAllConnections();
          }),
      ),
    );
  try {
    for (const [role, port] of [
      ["client", clientPort],
      ["admin", adminPort],
    ]) {
      const s = make(role);
      s.listen(port, host);
      await once(s, "listening");
      servers.push(s);
      ports[role] = s.address().port;
    }
    service.initialize();
  } catch (e) {
    await close();
    throw e;
  }
  return { ports, close };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { ports, close } = await startStudio({
    clientPort: Number(process.env.STUDIO_PORT ?? 18468),
    adminPort: Number(process.env.STUDIO_ADMIN_PORT ?? 18469),
  });
  console.log("拾语 · 仅本机演示，勿输入真实凭据");
  for (const [k, n] of Object.entries(ports)) console.log(k, "http://" + host + ":" + n + "/");
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}
