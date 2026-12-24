import { protocol, session } from "electron";
import { readFileSync } from "node:fs";
import { studioHeaders, studioAsset, readBody, failure } from "../server.mjs";
import { desktopOrigin } from "./policy.mjs";
import { denyDevices } from "./guests.mjs";

protocol.registerSchemesAsPrivileged([{
  scheme: "shiyu", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}]);

const panelFiles = new Map([
  ["/panel", ["panel.html", "text/html"]],
  ["/panel.mjs", ["panel.mjs", "text/javascript"]],
  ["/rehearsal.mjs", ["rehearsal.mjs", "text/javascript"]],
  ["/panel.css", ["panel.css", "text/css"]],
]);

function asset(role, path) {
  if (role !== "panel" && role !== "dual") return studioAsset(role, path);
  if (["/ui.mjs", "/style.css"].includes(path)) return studioAsset("client", path);
  const file = (role==="dual" ? dualFiles : panelFiles).get(path);
  if (!file) throw Object.assign(Error("页面不存在"), { code: 404 });
  return { body: readFileSync(new URL(file[0], import.meta.url)), mime: file[1] };
}
const dualFiles = new Map([
  ["/dual",["dual/index.html","text/html"]],
  ["/dual.mjs",["dual/screen.mjs","text/javascript"]],
  ["/dual.css",["dual/screen.css","text/css"]],
]);

// A role is assigned to the native partition here, never selected by JS in the page.
export function localSession(role, request) {
  const store = session.fromPartition(role === "client" ? "persist:shiyu-workspace" : "shiyu-" + role);
  denyDevices(store);
  const local = (url) => url.startsWith(desktopOrigin + "/");
  store.webRequest.onBeforeRequest((details, done) => {
    done({ cancel: !local(details.url) && !details.url.startsWith("data:image/") });
  });
  const json = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: studioHeaders("application/json") });
  store.protocol.handle("shiyu", async (req) => {
    try {
      if (!local(req.url)) return json({error:"入口无效"}, 403);
      const path = req.url.slice(desktopOrigin.length);
      if (req.method === "GET") {
        const file = asset(role, path);
        return new Response(file.body, { headers: studioHeaders(file.mime) });
      }
      // Electron may omit Origin on same-origin custom scheme POSTs. Only
      // this role's isolated local session has a registered protocol handler.
      if (!["client","admin"].includes(role) || req.method !== "POST" ||
          (req.headers.has("origin") && req.headers.get("origin") !== desktopOrigin) ||
          !/^application\/json(;|$)/.test(req.headers.get("content-type") || "") || !req.body)
        return json({ error: "仅接受本地操作" }, 403);
      const data = await readBody(req.body);
      return json(request(role, path, data, req.headers.get("x-studio-session")));
    } catch (e) {
      const { body, status } = failure(e);
      return json(body, status);
    }
  });
  return store;
}
