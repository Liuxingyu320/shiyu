import { readFileSync } from "node:fs";
import { guest } from "../guests.mjs";
import { studioHeaders } from "../../server.mjs";
import { draftTasks, origin } from "./draft-task.mjs";

// Isolated local substitute for each drafting account. No authentication,
// external navigation, site automation or connection to installed profiles.
const fixtureCode=readFileSync(new URL("./writer.js",import.meta.url));
export function trialProfile(route) {
  const tasks=draftTasks(route);
  const slot=guest({origin,url:origin+"/"});
  const {store,view}=slot;
  const page=view.webContents;
  view.setVisible(false);
  let stopped=false;
  store.protocol.handle("https", req=>{
    if (stopped) return new Response(null,{status:410});
    if (req.url.startsWith(origin+"/v1/")) return tasks.handle(req);
    if (req.method!=="GET") return new Response(null,{status:405});
    if (req.url===origin+"/")
      return new Response('<!DOCTYPE html><html lang="zh-CN"><title>拾语 · 隔离拟稿演练</title><body data-profile="'+route+'"><script src="/writer.js"></script></body></html>',{headers:studioHeaders("text/html")});
    if (req.url===origin+"/writer.js") return new Response(fixtureCode,{headers:studioHeaders("text/javascript")});
    return new Response(null,{status:404});
  });
  page.once("destroyed",()=>store.protocol.unhandle("https"));
  return {
    route, view, store,
    async start(){
      if (stopped || !(await slot.load()) || view.getVisible() || store.isPersistent() ||
          await page.executeJavaScript('localStorage.getItem("trial")')!==route) throw Error("拟稿空间初始化失败");
    },
    async suggest(texts) {
      if (stopped || page.isDestroyed() || page.getURL()!==origin+"/" || view.getVisible()) throw Error("演练页已关闭");
      const id=tasks.open(texts);
      try {
        // Only the generated task id enters this script. The private page
        // retrieves the prompt and returns its answer through the two routes.
        const result=await page.executeJavaScript("window.writeSample("+JSON.stringify(id)+")");
        if (stopped || result!==route) throw Error("拟稿结果与测试通道不匹配");
        return tasks.take(id);
      } finally { tasks.cancel(id); }
    },
    cancel(){tasks.cancel();},
    close(){stopped=true;tasks.cancel();return slot.close();},
  };
}
