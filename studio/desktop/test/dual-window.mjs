import { app, BrowserWindow, webContents } from "electron";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { createDesktop } from "../desktop.mjs";
import { LocalInbox } from "../dual/source.mjs";

const dir=mkdtempSync(join(tmpdir(),"shiyu-dual-ui-"));
const out=process.env.STUDIO_TEST_OUTPUT;
const android=process.argv.includes("--two-avds");
if (out) mkdirSync(out,{recursive:true});
app.setPath("userData",dir);
app.setPath("sessionData",dir);
app.enableSandbox();
app.on("window-all-closed",()=>{});
app.on("quit",()=>rmSync(dir,{recursive:true,force:true}));
const issues=[];
// The user may be working in a different Space while the tests run.
// Paint the test windows even when another app covers them.
app.on("browser-window-created",(_,win)=>{
  win.webContents.setBackgroundThrottling(false);
  win.show=()=>win.showInactive();
  win.focus=()=>{};
});
app.on("web-contents-created",(_,page)=>{
  page.on("console-message",(_event,d)=>{if(d.level==="error") issues.push(d.message.slice(0,140));});
  page.on("did-fail-load",(_event,code,detail)=>issues.push(code+" "+detail));
});
const js=(win,code)=>win.webContents.executeJavaScript(code);
async function until(fn,label,ms=14000) {
  const end=Date.now()+ms;
  while(Date.now()<end) {
    const value=await fn();
    if(value) return value;
    await wait(60);
  }
  throw Error("Timeout "+label);
}
const click=(win,selector)=>js(win,'document.querySelector('+JSON.stringify(selector)+').click()');
const check=(win,code)=>until(()=>js(win,code),code);
const profilePages=()=>webContents.getAllWebContents().filter(w=>w.getURL()==="https://draft-lab.invalid/");
async function save(win,name) {
  if(!out) return;
  await js(win,"document.fonts.ready.then(()=>1)");
  await wait(90);
  const img=await win.capturePage();
  assert(!img.isEmpty());
  writeFileSync(join(out,name+".png"),img.toPNG());
}
async function size(win,width,height) {
  win.setContentSize(width,height);
  await check(win,"innerWidth==="+width+" && innerHeight==="+height);
  const errors=await js(win,`[...document.querySelectorAll("body,main,.lane,.sidebar,.laneHead,.actions,.status,.composer,.buttons,#top,.summary,#bottom,dialog[open]")].filter(x=>x.clientWidth && (x.scrollWidth>x.clientWidth+1 || x.scrollHeight>x.clientHeight+2)).map(x=>[x.tagName,x.className,x.scrollWidth-x.clientWidth,x.scrollHeight-x.clientHeight])`);
  assert.deepEqual(errors,[],"overflow "+width+" "+JSON.stringify(errors));
}
async function run() {
  const factory=android ? (await import("../../android-lab/device.mjs")).createDevices() : route=>new LocalInbox(route);
  const devices={};
  const desktop=createDesktop({makeInbox:route=>devices[route]=factory(route)});
  const c=await desktop.show("client");
  await check(c,'!!document.querySelector("#editor")');
  await size(c,1060,700);
  await click(c,'[data-act="dual"]');
  const p=await until(()=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()==="shiyu://desk/dual"),"dual window");
  await check(p,'document.querySelectorAll(".lane").length===2');
  const A='[data-route="A"] ',B='[data-route="B"] ';
  const state=(route,s)=>check(p,`document.querySelector('[data-route="${route}"]').dataset.state==="${s}"`);
  await Promise.all([state("A","ready"),state("B","ready")]);
  assert.equal(await js(p,'document.querySelector("#count").textContent'),"2");
  assert(await js(p,'document.querySelectorAll("textarea")[0].value.includes("日落") && document.querySelectorAll("textarea")[1].value.includes("书店")'));
  assert(await js(p,'!!window.shiyuDual && !window.shiyuPanel && !window.shiyuDesktop && !window.require'));
  const pages=profilePages();
  assert.equal(pages.length,2);
  assert.equal(p.contentView.children.filter(v=>pages.includes(v.webContents)).length,0);
  assert.notEqual(pages[0].session,pages[1].session);
  const profiles=[];
  for(const page of pages) {
    assert(!page.session.isPersistent());
    assert(await page.executeJavaScript("!window.shiyuDual && !window.shiyuDesktop && !window.require && !window.process"));
    profiles.push(await page.executeJavaScript('localStorage.getItem("trial")'));
  }
  assert.deepEqual(profiles.sort(),["A","B"]);
  for (const [w,h] of [[1280,800],[1060,700],[1000,680]]) {
    await size(p,w,h); await save(p,"dual-"+w);
  }
  console.log("PASS",android?"two Android devices":"two local inboxes","two hidden and isolated profiles, automatic drafts, three layouts");
  if(android) {
    for(const box of [devices.A,devices.B]) {
      const {notice,rows,peer}=await box.read();
      assert.equal(notice.text,rows[0].text);
      assert.equal(notice.route,box.route);
      assert.equal(notice.peer,peer);
      assert.equal(notice.reply,true);
    }
    console.log("PASS both OS notifications carry distinct verified identities, original text and reply actions");
  }
  const body="我喜欢拍日落。\n你今天等了多久？ 📷";
  await js(p,`const field=document.querySelector('textarea');field.value=${JSON.stringify(body)};field.dispatchEvent(new Event("input"));`);
  await click(p,B+".pause");await state("B","paused");
  assert.equal(await js(p,"field.value"),body);
  await click(p,B+".pause");await state("B","idle");
  await click(p,B+".more");await state("B","waiting");
  await size(p,1280,800);
  await click(p,A+".preview");await check(p,'document.querySelector("dialog").open');
  assert.equal(await js(p,'document.getElementById("final").textContent'),body);
  assert(await js(p,'document.querySelector("#approve").disabled'));
  await click(p,"#ack");await save(p,"dual-confirm");
  assert.equal((await devices.A.read()).rows.length,1);
  await click(p,"#cancel");
  await state("A","ready");
  assert.equal(await js(p,"field.value"),body);
  await click(p,A+".preview");await state("A","review");
  await click(p,"#ack");
  await devices.A.arrive("again");
  await check(p,'!document.querySelector("dialog").open');
  assert(await js(p,'document.querySelector(".lane .prior p").textContent==='+JSON.stringify(body)));
  assert(await js(p,'!document.querySelectorAll(".lane")[1].querySelector(".prior") && !document.querySelector("#ack").checked'));
  assert.equal((await devices.A.read()).rows.length,2);
  assert.equal(await js(p,'document.querySelector(".lane .feed .out")===null'),true);
  console.log("PASS manual edits survive the other slot changing, preview is local, a new inbound invalidates the review");
  await state("A","ready");await state("B","ready");
  assert.notEqual(await js(p,'field.value'),body);
  await js(p,`field.value=${JSON.stringify(body)};field.dispatchEvent(new Event("input"))`);
  await click(p,A+".preview");await state("A","review");
  await click(p,"#ack");
  await js(p,'const button=document.getElementById("approve");button.click();button.click()');
  await state("A","sent");await state("B","ready");
  assert(await js(p,'!document.querySelector(".prior") && !document.querySelector("#final").textContent'));
  await save(p,"dual-receipt");
  const a=await devices.A.read(), b=await devices.B.read();
  assert.deepEqual(a.rows.filter(row=>row.kind==="out").map(row=>row.text),[body]);
  assert.equal(b.rows.filter(row=>row.kind==="out").length,0);
  assert.equal(await js(p,'document.querySelector("#count").textContent'),"1");
  console.log("PASS exact Unicode and line break readback, double click produced one local mock receipt on A, none on B");
  if(android) {
    assert.equal(a.rows.at(-1).via,"RemoteInput");
    if(out) await Promise.all([devices.A.capture(out),devices.B.capture(out)]);
    await devices.B.withdraw();
    await state("B","offline");
    assert(await js(p,'!document.querySelectorAll("textarea")[1].value && document.querySelectorAll(".preview")[1].disabled'));
    await state("A","sent");
    // A new local message allows recovery. The old one must not be replayed.
    await devices.B.arrive("again");
    await click(p,B+".pause");
    await state("B","idle");
    console.log("PASS Android RemoteInput, withdrawal invalidates B, A unaffected, reconnect skips old messages");
  }
  await js(p,'const sel=document.querySelectorAll(".lane select")[1];sel.value="paid";sel.dispatchEvent(new Event("change"))');
  await state("B","held");
  await click(p,B+".take");await state("B","idle");
  await click(p,B+".more");await state("B","waiting");
  const admin=await desktop.show("admin");
  await check(admin,'!!document.querySelector("table")');
  await js(admin,`(async()=>{
    const {post}=await import("/ui.mjs");
    const {seats,revision}=await post("registry");
    await post("change",{op:"swap",seat:seats[1].id,resource:"M004",revision});
  })()`);
  await state("B","closed"); await state("A","sent");
  await until(()=>profilePages().length===1,"only unaffected profile live");
  await click(p,"#back");
  await until(()=>p.isDestroyed() && !profilePages().length,"close");
  console.log("PASS fee hold, admin reassignment closes only affected lane, return closes both profiles");
  assert.deepEqual(issues,[]);
}
app.whenReady().then(async()=>{
  setTimeout(()=>{ console.error("Timed out waiting for the dual rehearsal"); app.exit(1); },android?150000:50000).unref();
  try {
    await run();
    if (android && process.env.SHIYU_VERIFY_PROOF)
      writeFileSync(process.env.SHIYU_VERIFY_PROOF,JSON.parse(process.env.SHIYU_TEST_DEVICES).group,{flag:"wx"});
    app.quit();
  }
  catch(err) {
    console.error(err,issues);
    for (const [i,win] of BrowserWindow.getAllWindows().entries()) {
      console.error("Window",i,await js(win,"document.body.innerText.slice(0,390)").catch(()=>"unavailable"));
      await save(win,"failed-"+i).catch(()=>{});
    }
    app.exit(1);
  }
});
