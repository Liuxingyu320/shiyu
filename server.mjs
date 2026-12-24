import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { Device } from "./device.mjs";
import { connectMirror } from "./mirror.mjs";

const device = new Device(process.env.ANDROID_SERIAL, process.env.LAB_ADB_PORT);
await device.check();
const mirror = await connectMirror(device);
const port = Number(process.env.PORT || 18467);
const scenario = JSON.parse(await readFile(new URL("./android/src/main/assets/scenario.json", import.meta.url), "utf8"));
const files = new Map([["/",["index.html","text/html"]],["/app.js",["app.js","text/javascript"]],
  ["/style.css",["style.css","text/css"]]]);
let changing = false;
const server = createServer(async (req,res) => {
  const host = req.headers.host;
  const emit = (code, body, type="application/json; charset=utf-8") => {
    res.writeHead(code, { "content-type":type, "cache-control":"no-store", "x-content-type-options":"nosniff",
      "referrer-policy":"no-referrer", "content-security-policy":"default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'" });
    res.end(Buffer.isBuffer(body) || typeof body === "string" ? body : JSON.stringify(body));
  };
  if (![ "127.0.0.1:"+server.address().port, "localhost:"+server.address().port ].includes(host))
    return emit(403,{error:"仅接受本机访问。"});
  const path = new URL(req.url, "http://"+host).pathname;
  try {
    if (req.method === "GET") {
      if (files.has(path)) {
        const [name,mime]=files.get(path);
        return emit(200,await readFile(new URL("./web/"+name,import.meta.url)),mime+"; charset=utf-8");
      }
      if (path === "/api/state") return emit(200,await device.fixture());
      if (path === "/api/scenario") return emit(200,scenario);
      if (path === "/api/frame") return emit(200,await mirror.frame(),"image/png");
    }
    if (req.method === "POST" && ["/api/next","/api/open","/api/reset","/api/draft"].includes(path)) {
      if ((req.headers.origin && req.headers.origin !== "http://"+host) || !req.headers["content-type"]?.startsWith("application/json"))
        return emit(403,{error:"只接受本地原型的 JSON 操作。"});
      let raw=""; for await (const chunk of req) { raw+=chunk.toString("binary"); if (raw.length>8192) return emit(413,{error:"输入太长。"}); }
      const body=JSON.parse(Buffer.from(raw,"binary").toString("utf8"));
      if (changing) return emit(409,{error:"已有操作正在进行。"});
      changing=true;
      try {
        if (path === "/api/draft") {
          if (typeof body.text !== "string" || !body.text.length || body.text.length>500 ||
              !/^([a-f0-9-]{36})\.(lin|zhou)\.\d+$/.test(body.target))
            return emit(400,{error:"请输入 1–500 个 UTF-16 代码单元，并选择有效的模拟会话。"});
          return emit(200,await mirror.fill(body.target,body.text));
        }
        if (path === "/api/next" && typeof body.target !== "string") return emit(400,{error:"缺少来信标识。"});
        if (path === "/api/open" && !scenario.contacts.some(c=>c.id===body.contact)) return emit(400,{error:"联系人无效。"});
        return emit(200,await device.fixture(path.slice(5),body.contact ?? body.target ?? null));
      } finally { changing=false; }
    }
    emit(404,{error:"未找到此操作。"});
  } catch (err) { emit(err instanceof SyntaxError ? 400 : 409,{error:err.message}); }
});
server.listen(port,"127.0.0.1",()=>console.log("本地原型 http://127.0.0.1:"+server.address().port));
process.once("SIGTERM",()=>{ mirror.close(); server.close(); });
process.once("SIGINT",()=>{ mirror.close(); server.close(); });
