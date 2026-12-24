import { $, avatar, brand, icon, esc } from "./ui.mjs";

const api=window.shiyuDual;
const cards=new Map();
const labels={
  starting:"启动中",idle:"收信中",waiting:"合并来信",writing:"拟稿中",ready:"待核对",review:"核对中",
  sending:"核实中",sent:"已模拟发送",held:"本人处理",paused:"已暂停",unknown:"待查回执",
  offline:"已断开",stopped:"停止联系",closed:"已关闭",
};
const box=$("review");
let version=-1, review=null, submitting=false, helpTimer;
$("logo").innerHTML=brand;
for (const [key,glyph] of [["local","lock"],["back","left"],["help","info"],["provider","spark"]])
  $(key).insertAdjacentHTML("afterbegin",icon(glyph,16));
$("back").onclick=()=>api.back();
const defaultHelp=$("help").innerHTML;
function message(text) {
  $("help").textContent=text;
  clearTimeout(helpTimer);
  helpTimer=setTimeout(()=>{$("help").innerHTML=defaultHelp;},5500);
}
async function action(route,op,data={}) {
  try {
    const ok=await api.action(route,op,data);
    if (!ok && !["approve","cancel"].includes(op)) message("操作未完成，请检查当前账号和最新消息。");
    return ok;
  } catch { message("本轮连接已结束，请返回工作台。"); return false; }
}
function makeCard(route) {
  const el=document.createElement("article");
  el.className="lane";
  el.dataset.route=route;
  el.innerHTML=
    '<div class="laneHead"><div class="badge">'+route+'</div><div><h3></h3><div class="actor"></div></div>'+
    '<div class="actions"><select aria-label="账号 '+route+' 模拟场景">'+
    '<option value="">模拟场景</option><option value="self">本人已回</option><option value="risk">联系方式</option>'+
    '<option value="paid">付费提示</option><option value="stop">停止联系</option></select>'+
    '<button class="btn outlined pause"></button></div></div>'+
    '<div class="who">'+avatar({avatar:3},39)+'<div><div class="nameLine"></div><div class="small"></div></div>'+
    '<button class="btn textbtn more">'+icon("plus",15)+'再来一条</button></div>'+
    '<div class="feed" role="log" aria-label="账号 '+route+' 的虚构会话"></div>'+
    '<div class="status" role="status"><b></b><span></span><div class="countdown"></div></div>'+
    '<div class="composer"><textarea aria-label="账号 '+route+' 的回复草稿" rows="3" maxlength="500" autocomplete="off"></textarea>'+
    '<div class="buttons"><small></small><div class="grow"></div><button class="btn outlined take">本人接管</button>'+
    '<button class="btn primary preview">核对回复'+icon("right",15)+'</button></div></div>';
  $("lanes").append(el);
  const q=s=>el.querySelector(s);
  const editor=q("textarea"), preview=q(".preview"), pause=q(".pause"), take=q(".take"), scenarios=q("select");
  const card={el,q,editor,preview,pause,take,scenarios};
  cards.set(route,card);
  editor.oninput=()=>updateButtons(card);
  preview.onclick=async()=>{
    if (preview.disabled || !card.data.candidate || review) return;
    preview.disabled=true;
    editor.readOnly=true;
    const ok=await action(route,"preview",{id:card.data.candidate.id,text:editor.value});
    if (!ok) { editor.readOnly=card.data.state!=="ready";updateButtons(card); }
  };
  pause.onclick=()=>action(route,["paused","offline"].includes(card.data.state) ? "resume" : "pause");
  take.onclick=()=>action(route,card.data.state==="unknown"?"recheck":card.data.state==="held"?"resume":"take");
  q(".more").onclick=()=>{
    const previous=card.data.rows.at(-1);
    return action(route,"arrive",{kind:previous?.kind==="more"?"again":"more"});
  };
  scenarios.onchange=()=>{
    const kind=scenarios.value;
    scenarios.selectedIndex=0;
    if (kind) action(route,"arrive",{kind});
  };
  return card;
}
function updateButtons({q,editor,preview,data}) {
  preview.disabled=data.state!=="ready" || !editor.value.trim() || editor.value.length>500;
  q(".buttons small").textContent=data.candidate ? "本地草稿 · "+editor.value.length+"/500" :
    data.pendingText ? "待核对回执 · 只读" : "仅本轮演练";
}
function renderLane(d) {
  const c=cards.get(d.route) || makeCard(d.route);
  const {q,editor,pause,take,scenarios}=c;
  const old=c.data;
  c.data=d;
  c.el.dataset.state=d.state;
  q("h3").textContent=d.label;
  q(".actor").innerHTML=esc(d.identity)+" "+icon("arrow",13)+" 拟稿空间 "+d.route;
  q(".nameLine").innerHTML=esc(d.name)+' <span>'+esc(d.peer)+'</span>';
  q(".small").textContent=d.source+" · 虚构联系人 · "+d.topic;
  const block=["paused","offline","unknown","sending","stopped","closed","starting"];
  const paused=["paused","offline"].includes(d.state);
  scenarios.disabled=q(".more").disabled=block.includes(d.state);
  pause.disabled=["unknown","sending","stopped","closed","starting"].includes(d.state);
  pause.innerHTML=icon(paused?"play":"pause",13)+(paused?(d.state==="offline"?"重连":"恢复"):"暂停");
  take.textContent=d.state==="unknown"?"核对回执":d.state==="held"?"恢复收信":"本人接管";
  take.disabled=block.includes(d.state) && d.state!=="unknown";
  if (d.rows.at(-1)?.seq!==old?.rows.at(-1)?.seq || !old) {
    const feed=q(".feed");
    feed.innerHTML=d.rows.map(r=>{
      const title=r.kind==="out"?"模拟回执 · 已核对":r.kind==="self"?"本人已回复":r.kind==="paid"?"模拟费用提示":"";
      return '<div class="bubbleRow '+esc(r.kind)+'"><p>'+esc(r.text)+'</p>'+(title?'<small>'+title+'</small>':"")+'</div>';
    }).join("");
    feed.scrollTop=feed.scrollHeight;
  }
  // Retain a hand edit as a read-only reference for the same contact only.
  // Never merge it into a new draft or let it carry over an approval.
  if(d.state==="waiting" && old?.candidate && old.peer===d.peer &&
      editor.value.trim() && editor.value!==old.candidate.text) {
    c.stale={text:editor.value,until:Date.now()+300000};
    message("账号 "+d.route+" 有新来信。上次手改已转为只读。");
  }
  if(!["waiting","writing","ready","review"].includes(d.state)) c.stale=null;
  if(!c.stale) q(".prior")?.remove();
  else if(!q(".prior")) {
    const details=document.createElement("details");
    details.className="prior";
    details.innerHTML="<summary>查看上次手改 · 已失效</summary><p></p>";
    details.querySelector("p").textContent=c.stale.text;
    q(".feed").append(details);
    q(".feed").scrollTop=q(".feed").scrollHeight;
  }
  q(".status b").innerHTML=icon(d.state==="sent"?"check":d.state==="ready"?"writing":d.state==="held"?"user":"clock",14)+esc(labels[d.state]);
  q(".status span").textContent=d.hint;
  if (!d.candidate || d.candidate.id!==old?.candidate?.id) {
    editor.value=d.candidate?.text || d.pendingText || "";
  }
  editor.readOnly=d.state!=="ready";
  editor.placeholder=d.state==="sent" ? "本次模拟回复已记录。等待下一条来信…" :
    ["held","stopped","unknown","offline","closed","paused"].includes(d.state) ? d.hint : "收到新来信后，会在这里自动拟稿…";
  updateButtons(c);
}
function timer() {
  const now=Date.now();
  for(const card of cards.values()) {
    const {data,q}=card;
    if (card.stale && now>=card.stale.until) {card.stale=null;q(".prior")?.remove();}
    q(".countdown").textContent=data.state==="waiting" ? Math.max(0,Math.ceil((data.due-now)/1000))+"s" : "";
  }
  if(!review) return;
  const seconds=Math.max(0,Math.ceil((review.until-now)/1000));
  $("left").textContent=seconds>0 ? seconds+" 秒内有效" : "核对已过期";
  $("approve").disabled=!seconds || !$("ack").checked || submitting;
}
function update(s) {
  if (!s || s.version<=version) return;
  version=s.version;
  s.lanes.forEach(renderLane);
  $("count").textContent=s.lanes.filter(d=>d.candidate).length;
  $("total").textContent="已模拟发送 "+s.lanes.reduce((n,d)=>n+d.sent,0)+" 条";
  const d=s.lanes.find(lane=>lane.review);
  if (review && review.id!==d?.review.id) {
    const row=s.lanes.find(x=>x.route===review.route);
    if(!submitting && row?.state!=="ready") message("本轮核对已失效，请查看最新来信。");
    if (box.open) box.close();
    review=null;
    $("ack").checked=false;
    $("original").textContent=$("final").textContent=$("route").textContent="";
  }
  if (d && !review) {
    review={...d.review,route:d.route};
    $("route").textContent=d.route+"　"+d.label+" · "+d.identity+"　→　"+d.name+" · "+d.peer;
    $("originalLabel").textContent=review.originals.length>1 ? "对方连续 "+review.originals.length+" 条来信" : "对方最新来信";
    $("original").textContent=review.originals.join("\n");
    $("original").scrollTop=$("final").scrollTop=0;
    $("final").textContent=review.text;
    $("ack").checked=false;
    box.showModal();
    $("cancel").focus();
  }
  timer();
}
$("ack").onchange=timer;
$("cancel").onclick=()=>review && action(review.route,"cancel",{id:review.id});
box.oncancel=e=>{e.preventDefault();$("cancel").click();};
$("approve").onclick=async()=>{
  if (!review || !$("ack").checked || submitting || Date.now()>=review.until) return;
  submitting=true;
  timer();
  const {route,id,text}=review;
  const ok=await action(route,"approve",{id,text});
  if (!ok && review?.id===id) await action(route,"cancel",{id});
  if (!ok) message("未取得有效回执，请核查对应通道，不会自动重试。");
  submitting=false;
  timer();
};
api.observe(update);
update(await api.action("","list"));
setInterval(timer,250);
