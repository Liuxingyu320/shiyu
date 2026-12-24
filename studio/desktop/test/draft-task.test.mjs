import assert from "node:assert/strict";
import test from "node:test";
import { draftTasks,origin } from "../dual/draft-task.mjs";
import { fixtures } from "../dual/source.mjs";

const lines=[fixtures.A.lines.first,fixtures.A.lines.more];
const ask=(tasks,path="/v1/draft-task")=>tasks.handle(new Request(origin+path));
const post=(tasks,obj,opts={})=>tasks.handle(new Request(origin+(opts.path??"/v1/draft"),{
  method:"POST",headers:{"content-type":opts.type??"application/json",origin:opts.origin??origin},
  body:typeof obj==="string"?obj:JSON.stringify(obj)
}));

test("isolated drafting receives only expiring task id, scoped lines and deadline",async()=>{
  const box=draftTasks("A",()=>1000);
  assert.equal((await ask(box)).status,204);
  assert.throws(()=>box.open([fixtures.B.lines.first]));
  assert.throws(()=>box.open([fixtures.A.lines.risk]));
  assert.throws(()=>box.open(["未经授权的文本"]));
  const taskId=box.open(lines),response=await ask(box);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.deepEqual(await response.json(),{taskId,lines,expiresAt:11000});
  const body={taskId,text:"你喜欢拍水边的晚霞吗？"};
  assert.equal((await post(box,body)).status,201);
  assert.equal((await ask(box)).status,204);
  assert.equal((await post(box,body)).status,409);
  assert.equal(box.take(taskId),body.text);
  assert.throws(()=>box.take(taskId));
});

test("different profile, old id, cancelled, expired and unread results cannot be returned",async()=>{
  let now=100000;
  const a=draftTasks("A",()=>now),b=draftTasks("B",()=>now);
  const one={taskId:a.open(lines),text:"同一轮回复"};
  b.open([fixtures.B.lines.first]);
  assert.equal((await post(a,one)).status,409);
  await Promise.all([ask(a),ask(b)]);
  assert.equal((await post(b,one)).status,409);
  const two={...one,taskId:a.open(lines)};
  await ask(a);
  a.cancel(one.taskId);
  assert.equal((await post(a,one)).status,409);
  assert.equal((await post(a,two)).status,201);
  now+=10000;
  assert.throws(()=>a.take(two.taskId));
  const id=a.open(lines);
  await ask(a);a.cancel();
  assert.equal((await post(a,{...one,taskId:id})).status,409);
  const older=a.open(lines);
  await ask(a);now-=1;
  assert.equal((await post(a,{taskId:older,text:"时间回拨"})).status,409);
});

test("draft-only connector has no send, account, memory or acknowledgment operation",async()=>{
  const tasks=draftTasks("A");
  const ticket={taskId:tasks.open(lines),text:"简短回复"};
  await ask(tasks);
  for (const path of ["/v1/send","/v1/approve","/v1/account","/v1/history","/v1/draft-task?route=B","/v1/contacts"]) {
    assert.equal((await ask(tasks,path)).status,404);
    assert.equal((await post(tasks,ticket,{path})).status,404);
  }
  for(const bad of [null,"bad json",{...ticket,peer:"A-107"},{...ticket,approved:true},
    {...ticket,send:true},{...ticket,text:" "},{...ticket,text:"字".repeat(501)}, {...ticket,text:"回复\u202e倒序"}])
    assert.equal((await post(tasks,bad)).status,400);
  assert.equal((await post(tasks,ticket,{type:"text/plain"})).status,415);
  assert.equal((await post(tasks,ticket,{origin:"https://external.invalid"})).status,403);
  assert.equal((await post(tasks,ticket)).status,201);
  assert.equal(tasks.take(ticket.taskId),ticket.text);
});
