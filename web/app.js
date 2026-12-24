const el = id => document.getElementById(id);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let state, scenario, ticket = null, busy = false, replay = false, stop = false;
let epoch = 0, frameBusy = false, lastFrame, polling = false;

async function api(path, body) {
  const options = body === undefined ? {} : {
    method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(body)
  };
  const response = await fetch("/api/"+path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "设备连接失败");
  return data;
}
function status(value, error=false) {
  el("status").textContent = value; el("status").dataset.error = String(error);
}
function log(value) {
  const line = document.createElement("li"); line.textContent = value;
  el("log").prepend(line);
}
function render() {
  if (!state || !scenario) return;
  const contact = scenario.contacts.find(c=>c.id===state.active);
  const stale = ticket !== null && ticket !== state.target;
  el("connection").lastChild.textContent = "Android 已连接"; el("connection").dataset.error = "false";
  el("step").textContent = "第 " + state.step + " / " + state.total + " 轮";
  el("recipient").textContent = stale ? "草稿对应先前来信" : "回填给 " + contact.name;
  el("draftOwner").textContent = contact.name;
  el("actual").textContent = state.drafts[state.active] || "暂无草稿";
  el("incoming").textContent = state.history.filter(m=>m.contact===state.active).at(-1)?.text || "这位联系人还未发来消息。";
  el("sent").textContent="已发送 " + state.history.filter(m=>m.direction==="outgoing").length + " 条";
  el("next").disabled=busy || replay || state.step>=state.total;
  el("example").disabled=busy || replay || state.latest===0;
  el("fill").disabled=busy || replay || stale || !el("reply").value.length || !state.latest;
  el("reset").disabled=busy || replay;
  el("reply").readOnly=busy || replay;
  el("demo").disabled=busy && !replay;
  el("demo").textContent=replay ? "停止样例回放" : "▷  运行六轮样例";
  el("contacts").querySelectorAll("button").forEach(b=>{
    b.setAttribute("aria-pressed",String(b.dataset.id===state.active)); b.disabled=busy||replay;
  });
  el("progress").replaceChildren(...scenario.turns.map((_,i)=>{
    const n=document.createElement("i"); if(i<state.step)n.className="on"; return n;
  }));
  if (stale) status("联系人或来信已变化。请清空旧草稿或载入当前样例后再回填。",true);
}
async function frame() {
  if (frameBusy || document.hidden) return;
  frameBusy=true;
  try {
    const r=await fetch("/api/frame");
    if (!r.ok) throw new Error("投屏暂不可用");
    const url=URL.createObjectURL(await r.blob());
    el("screen").src=url;
    if(lastFrame) URL.revokeObjectURL(lastFrame);
    lastFrame=url; el("frameState").textContent="实时画面";
  } catch { el("frameState").textContent="画面未更新"; }
  finally { frameBusy=false; }
}
async function action(work) {
  if (busy || replay) return;
  busy=true; epoch++; render();
  try { await work(); }
  catch (e) { status(e.message,true); }
  finally { busy=false; render(); void frame(); }
}
function clearInput() { el("reply").value=""; ticket=null; }
function applyReply(text) {
  el("reply").value=text; ticket=state.target; render();
}
el("reply").addEventListener("paste",event=>{
  if (!state || !scenario || busy || replay) return;
  const raw=event.clipboardData?.getData("text/plain") || "";
  const fields=raw.split("｜");
  const offset=/\.(?:png|jpe?g|webp)$/i.test(fields[0]) ? 1 : 0;
  if (fields.length<3 || (offset===0 && !scenario.contacts.some(c=>c.name===fields[0]))) return;
  event.preventDefault();
  const reply=fields.slice(offset+2).join("｜");
  if (scenario.contacts.some(c=>reply.includes(c.name+"｜"))) {
    status("请每次只粘贴一位联系人的一行回稿。",true); return;
  }
  const lastMessage=state.history.filter(m=>m.contact===state.active).at(-1);
  if (fields[offset]!==state.name || fields[offset+1]!==lastMessage?.text) {
    status("这份回稿的联系人或来信不匹配，未载入。",true); return;
  }
  if (!reply.length || reply.length>500) { status("这份回稿为空或太长。",true);return; }
  applyReply(reply);status("已核对"+state.name+"及最新来信，可以回填。");
});
async function write(target,text) {
  const result=await api("draft",{target,text});
  if (result.target!==target || result.drafts[result.active]!==text || result.sendEnabled ||
      result.history.some(m=>m.direction==="outgoing")) throw new Error("回读校验失败。");
  state=result;
  log("第 "+state.latest+" 轮 · "+state.name+" · 逐字一致");
  status("已写入"+state.name+"的聊天框，回读逐字一致。");
  return result;
}
el("reply").addEventListener("input",()=>{
  if (!el("reply").value.length) ticket=null;
  else if (ticket===null && state) ticket=state.target;
  render();
});
el("example").onclick=()=>applyReply(scenario.turns[state.latest-1].reply);
el("fill").onclick=()=>action(async()=>{
  const text=el("reply").value;
  if (ticket!==state.target || !text) return;
  await write(ticket,text); clearInput();
});
el("next").onclick=()=>action(async()=>{
  state=await api("next",{target:state.target});
  if(!ticket) status("新来信已到达。");
});
function confirmReset() {
  return !(state.step>1 || Object.values(state.drafts).some(Boolean) || el("reply").value)
    || window.confirm("重新开始这两位模拟联系人的本轮会话和草稿？");
}
el("reset").onclick=()=>{ if(confirmReset()) void action(async()=>{
  state=await api("reset",{}); clearInput(); el("log").replaceChildren(); status("已开始新一轮模拟。");
}); };
el("demo").onclick=async()=>{
  if(replay){stop=true;return;}
  if(busy || !confirmReset())return;
  replay=true; stop=false; epoch++; render();
  try{
    clearInput(); state=await api("reset",{}); el("log").replaceChildren();
    for(let i=0;i<scenario.turns.length&&!stop;i++){
      if(i)state=await api("next",{target:state.target});
      if(stop)break;
      const sample=scenario.turns[i];
      if(state.active!==sample.contact)throw new Error("样例的收件人与安卓当前会话不一致。");
      applyReply(sample.reply); await write(state.target,sample.reply); clearInput(); render(); void frame();
      if(i+1<scenario.turns.length)await wait(420);
    }
    status(stop?"样例回放已停止。":"六轮样例均已逐字回读，发送记录为零。");
  }catch(e){status(e.message,true);}
  finally{replay=false;render();void frame();}
};
el("prompt").onclick=async()=>{
  const text="请用本机 Chrome 打开 "+location.origin+"。这是我授权的虚构聊天实验。读取当前来信与联系人，在“要回填的中文回复”框拟一句自然的中文，含中文标点和表情，不使用样例按钮。点击“回填至安卓草稿”并对比“安卓输入框回读”。点击“下一条来信”，对另一位联系人重复一次。若目标联系人不符就停止。完成两次后停下，不发送消息。只操作这个本地页面。如果你只有云端浏览器，请根据我附的模拟投屏，按“联系人｜最新来信｜回复原文”返回草稿，由我在本地回填。";
  try{await navigator.clipboard.writeText(text);status("测试指令已复制，可粘贴到官方 Muse 扩展。");}
  catch{status(text);}
};
async function init(){
  scenario=await api("scenario");
  for(const c of scenario.contacts){
    const b=document.createElement("button"); b.className="contact"; b.dataset.id=c.id;
    const a=document.createElement("span"); a.className="avatar"; a.setAttribute("aria-hidden","true"); a.textContent=c.mark;
    b.append(a,document.createTextNode(c.name)); b.onclick=()=>action(async()=>{
      state=await api("open",{contact:c.id}); if(!ticket)status("正在查看"+state.name+"的草稿。");
    }); el("contacts").append(b);
  }
  state=await api("state"); render(); void frame();
  setInterval(async()=>{
    if(busy||replay||polling||document.hidden)return;
    polling=true;const stamp=epoch;
    try{const update=await api("state");if(stamp===epoch&&!busy&&!replay){state=update;render();void frame();}}
    catch{el("connection").lastChild.textContent="设备未连接";el("connection").dataset.error="true";}
    finally{polling=false;}
  },2400);
}
init().catch(e=>status(e.message,true));
