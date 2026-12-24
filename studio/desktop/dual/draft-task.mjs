import { randomUUID } from "node:crypto";
import { studioHeaders, readBody } from "../../server.mjs";
import { fixtures, routes, validText } from "./source.mjs";

export const origin="https://draft-lab.invalid";
const taskUrl=origin+"/v1/draft-task", resultUrl=origin+"/v1/draft";
const reply=(status,body)=>new Response(body===undefined?null:JSON.stringify(body),
  {status,headers:studioHeaders("application/json")});

// Private, in-process example of a connector that can retrieve one task
// and return one suggestion. Every isolated profile owns a new instance.
// It cannot see a Lane, any device, a recipient, history or approval state.
export function draftTasks(route,clock=Date.now) {
  if(!routes.includes(route)) throw Error("未知测试账号");
  const safe=new Set(["first","more","again"].map(k=>fixtures[route].lines[k]));
  let pending;
  function current() {
    const now=clock();
    if (pending && (now<pending.created || now>=pending.expiresAt)) pending=null;
    return pending;
  }
  return {
    open(lines) {
      if(!Array.isArray(lines) || !lines.length || lines.length>98 || !lines.every(line=>safe.has(line)))
        throw Error("任务只允许本路的虚构来信");
      const created=clock();
      pending={taskId:randomUUID(),created,expiresAt:created+10000,lines:[...lines],read:false};
      return pending.taskId;
    },
    cancel(id) { if(id===undefined || id===pending?.taskId) pending=null; },
    take(id) {
      const task=current();
      if(!task || task.taskId!==id || task.text===undefined) throw Error("本轮未取得有效草稿");
      pending=null;
      return task.text;
    },
    async handle(req) {
      if(req.headers.has("origin") && req.headers.get("origin")!==origin) return reply(403);
      if(req.url===taskUrl && req.method==="GET") {
        const task=current();
        if(!task || task.text!==undefined) return reply(204);
        task.read=true;
        const {taskId,lines,expiresAt}=task;
        return reply(200,{taskId,lines,expiresAt});
      }
      if(req.url!==resultUrl || req.method!=="POST") return reply(404);
      if(!/^application\/json(?:;|$)/i.test(req.headers.get("content-type") || "")) return reply(415);
      let body;
      try { body=await readBody(req.body); }
      catch { return reply(400); }
      if (!body || typeof body!=="object" || Array.isArray(body) || Object.keys(body).sort().join(",")!=="taskId,text" ||
          typeof body.taskId!=="string" || !validText(body.text)) return reply(400);
      const task=current();
      if(!task || !task.read || task.taskId!==body.taskId || task.text!==undefined) return reply(409);
      task.text=body.text;
      return reply(201,{status:"drafted"});
    },
  };
}
