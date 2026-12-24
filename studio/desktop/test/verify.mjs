// Real Electron, fresh local partitions and fictional data only.
import { app, BrowserWindow, webContents } from "electron";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { createDesktop } from "../desktop.mjs";

const dir = mkdtempSync(join(tmpdir(), "shiyu-ui-"));
const out = process.env.STUDIO_TEST_OUTPUT;
if (out) mkdirSync(out, {recursive:true});
app.setPath("userData", dir);
app.setPath("sessionData", dir);
app.enableSandbox();
app.on("window-all-closed", () => {});
app.on("quit", () => rmSync(dir, {recursive:true,force:true}));
const issues = [];
app.on("browser-window-created", (_, win) => {
  win.webContents.setBackgroundThrottling(false);
  win.show=()=>win.showInactive();
  win.focus=()=>{};
});
app.on("web-contents-created", (_, page) => {
  page.on("console-message", (_event, details) => {
    if (details.level === "error") issues.push(details.message.slice(0, 150));
  });
  page.on("did-fail-load", (_event, code, detail) => issues.push(code + " " + detail));
});
const js = (win, code) => win.webContents.executeJavaScript(code);
async function until(fn, label) {
  const end = Date.now() + 5500;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value;
    await wait(45);
  }
  throw Error("Timed out: " + label);
}
const visible = (win, selector) => until(
  () => js(win, 'Boolean(document.querySelector(' + JSON.stringify(selector) + ')?.getClientRects().length)'), selector
);
const click = (win, selector) => js(win, 'document.querySelector(' + JSON.stringify(selector) + ').click()');
const switchSeat = (win, index) => js(win, `{
  const select=document.querySelector("#space");
  select.selectedIndex=${index};
  select.dispatchEvent(new Event("change",{bubbles:true}));
}`);
const save = async (win, name) => {
  if (!out) return;
  await js(win,"document.fonts.ready.then(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))");
  // capturePage can still have the centered loading message even after the
  // DOM is ready. All desktop pages paint a navy sidebar or header at (8,8).
  const image = name.startsWith("failure-") ? await win.capturePage() : await until(async () => {
    const frame = await win.capturePage();
    if (frame.isEmpty()) return null;
    const pixel = frame.crop({ x: 8, y: 8, width: 1, height: 1 }).toBitmap();
    return pixel.length >= 4 && Math.max(...pixel.subarray(0,3)) < 160 ? frame : null;
  }, "painted " + name);
  writeFileSync(join(out, name + ".png"), image.toPNG());
};
const dimensions = async (win, w, h) => {
  win.setContentSize(w, h);
  await until(() => js(win, "innerWidth===" + w + " && innerHeight===" + h), "resize " + w);
  const overflow = await js(win, `[...document.querySelectorAll("body,.sidebar,.main,.shell,main,aside,#slot,.item,.surface,header,.compose,.thread,.directory")].filter(el=>el.clientWidth&&(el.scrollWidth>el.clientWidth+1||(!el.classList.contains("scroll")&&el.scrollHeight>el.clientHeight+2))).map(el=>[el.tagName,el.className,el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight])`);
  assert.deepEqual(overflow, [], "unexpected overflow "+ w + " " + JSON.stringify(overflow));
};
const panel = () => BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()==="shiyu://desk/panel");
const liveGuests = () => webContents.getAllWebContents().filter(p=>p.getURL().startsWith("https://practice.invalid/"));
async function openPanel(win) {
  await click(win,'[data-act="desktop"]');
  const view = await until(panel,"open panel");
  await visible(view,"#start:enabled");
  return view;
}
async function practice(view) {
  await click(view, "#start");
  await visible(view,"#reply");
  assert.equal(liveGuests().length, 2);
  const children=view.contentView.children.filter(v=>v.webContents && liveGuests().includes(v.webContents));
  assert.equal(children.length,1);
  const only=children[0];
  assert(only.getVisible());
  assert.equal(await only.webContents.executeJavaScript('document.querySelector(".line p").textContent'),"今天去公园拍了晚霞，你喜欢拍照吗？");
  for (const page of liveGuests()) {
    assert(!page.session.isPersistent());
    assert(await page.executeJavaScript('!window.shiyuDual && !window.shiyuPanel && !window.shiyuDesktop && !window.require && !window.process'));
  }
  return only;
}
async function run() {
  const desktop = createDesktop();
  const client = await desktop.show("client");
  await visible(client,"#editor");
  assert(await js(client,"Boolean(window.shiyuDesktop && !window.shiyuPanel && !window.shiyuDual && !window.require)"));
  assert.equal(await js(client,'fetch("/api/registry",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).then(r=>r.status)'),404);
  await dimensions(client,1280,800);
  await save(client,"workbench");
  await dimensions(client,1060,700);
  await js(client,`{
    const el=document.querySelector("#editor");
    el.value="桌面草稿重开测试 · 虚构";
    el.dispatchEvent(new Event("input",{bubbles:true}));
  }`);
  await click(client,'[data-act="saveDraft"]');
  await until(()=>js(client,'document.querySelector("#composeState").innerText.includes("已保存")'),"local save");
  console.log("PASS workspace, client boundaries and target sizes");
  const view = await openPanel(client);
  await dimensions(view,1280,800);
  await save(view,"panel");
  await click(view,"#check");
  await visible(view,"#status.green");
  assert.equal(await js(view,'document.querySelectorAll("#results li").length'),6);
  await dimensions(view,1060,700);
  await save(view,"check-small");
  const native = await practice(view);
  for (const [width,height] of [[1060,700],[1280,800]]) {
    await dimensions(view,width,height);
    const slot=await js(view,'JSON.parse(JSON.stringify(document.querySelector("#slot").getBoundingClientRect()))');
    const {x,y,width:w,height:h}=slot;
    assert.deepEqual(native.getBounds(),{x,y,width:w,height:h});
    // The native child uses a separate compositor surface and isn't part of
    // BrowserWindow.capturePage(). Capture it directly for visual checks.
    if (out) {
      const sample=await native.webContents.capturePage();
      assert(!sample.isEmpty());
      writeFileSync(join(out,"sample-"+width+".png"),sample.toPNG());
    }
  }
  await click(view,"#example");
  await click(view,"#ack");
  await visible(view,"#confirm:enabled");
  await js(view,'const t=document.querySelector("#reply");t.value+="修改";t.dispatchEvent(new Event("input"));');
  assert(await js(view,'document.querySelector("#confirm").disabled && !document.querySelector("#ack").checked'));
  await click(view,"#example");
  assert(await js(view,'document.querySelector("#reply").value.endsWith("修改")'), "example must not overwrite edits");
  assert(await js(view,'document.querySelector("#manual").disabled'));
  await click(view,"#ack");
  await click(view,"#confirm");
  await visible(view,"#decision.done");
  assert(await js(view,'document.querySelector("#reply").readOnly'));
  await click(view,"#stop");
  await visible(view,"#start");
  await until(()=>liveGuests().length===0,"end both sessions");
  assert.equal(await js(view,'document.querySelector("#reply").value'),"");
  assert(await js(view,'!document.querySelector("#example").disabled'));
  console.log("PASS isolation check, two temporary guests, one visible, edit/review/reset, native bounds");
  await practice(view);
  await dimensions(view,1060,700);
  await click(view,"#manual");
  await visible(view,"#instruction");
  const readTag = () => js(view,'document.querySelector("#instruction").value.match(/SY-[0-9A-F]{8}/)?.[0]');
  const tag = await readTag();
  assert(tag);
  assert(await js(view,`!/(小雨|TQ|夏日来信|林夏|桌面草稿)/.test(document.querySelector("#instruction").value)`));
  await click(view,"#selectPrompt");
  assert(await js(view,'const promptEl=document.querySelector("#instruction");promptEl.readOnly && promptEl.selectionEnd===promptEl.value.length && !promptEl.selectionStart'));
  await click(view,"#returned");
  await dimensions(view,1060,700);
  await click(view,"#stop");
  await visible(view,"#start");
  assert(await js(view,'!document.querySelector("#instruction").value'));
  await practice(view);
  await click(view,"#manual");
  const current=await readTag();
  assert(current && tag!==current);
  const paste = async text => {
    await js(view,`{
      const field = document.querySelector("#returned");
      field.value=${JSON.stringify(text)};
      field.dispatchEvent(new Event("input",{bubbles:true}));
    }`);
    await click(view,"#useManual");
  };
  await paste(tag+"｜此句来自上轮");
  await visible(view,"#invalid");
  assert(await js(view,'!document.querySelector("#reply").value && document.querySelector("#invalid").innerText.includes("编号")'));
  await dimensions(view,1060,700);
  await dimensions(view,1000,680);
  assert(await js(view,'promptEl.scrollHeight <= promptEl.clientHeight+1'));
  await paste(current+"｜喜欢，落日的颜色每次都不同。");
  await visible(view,"#reply");
  assert(await js(view,`document.querySelector("#reply").value==="喜欢，落日的颜色每次都不同。" &&
    document.querySelector("#prompt").innerText.includes("来源未验证") &&
    !document.querySelector("#returned").value && !document.querySelector("#instruction").value &&
    document.querySelector("#confirm").disabled && !document.querySelector("#ack").checked`));
  await click(view,"#stop");
  await visible(view,"#start");
  assert(await js(view,'!document.querySelector("#reply").value'));
  console.log("PASS synthetic manual trial, matching round only, no recipient export, clear on end");
  const first = await js(view,"window.shiyuPanel.practice()");
  assert(first);
  assert.equal(await js(view,'window.shiyuPanel.confirm("previous")'),false);
  assert.equal(await js(view,`window.shiyuPanel.confirm(${JSON.stringify(first)})`),true);
  assert.equal(await js(view,`window.shiyuPanel.confirm(${JSON.stringify(first)})`),false);
  await js(view,"window.shiyuPanel.stop()");
  assert.equal(await js(view,`window.shiyuPanel.confirm(${JSON.stringify(first)})`),false);
  await practice(view);
  await switchSeat(client,1);
  await until(()=>view.isDestroyed() && !liveGuests().length,"seat change cleanup");
  await until(()=>js(client,'document.querySelector(".thread-name")?.innerText.includes("江禾")'),"second workspace");
  const another = await openPanel(client);
  await practice(another);
  await click(client,'[data-act="pause"]');
  await until(()=>another.isDestroyed() && !liveGuests().length,"pause cleanup");
  await visible(client,'[data-act="pause"]');
  await until(()=>js(client,'document.querySelector("[data-act=pause]").innerText.includes("恢复")'),"paused");
  await switchSeat(client,0);
  await until(()=>js(client,'document.querySelector("#editor")?.value==="桌面草稿重开测试 · 虚构"'),"first seat");
  await click(client,'[data-act="dual"]');
  await until(()=>js(client,'document.querySelector("#toast").innerText.includes("助手已暂停")'),"second seat pause blocks dual");
  assert(!BrowserWindow.getAllWindows().some(w=>w.webContents.getURL()==="shiyu://desk/dual"));
  await switchSeat(client,1);
  await until(()=>js(client,'document.querySelector("[data-act=pause]")?.innerText.includes("恢复")'),"paused seat again");
  console.log("PASS paused secondary workspace blocks the dual rehearsal without changing it");
  await click(client,'[data-act="pause"]');
  await until(()=>js(client,'document.querySelector("[data-act=pause]").innerText.includes("暂停")'),"resumed");
  const last = await openPanel(client);
  await practice(last);
  const admin = await desktop.show("admin");
  await visible(admin,"table");
  assert(await js(admin,"!window.shiyuDual && !window.shiyuPanel && !window.shiyuDesktop && !window.require"));
  assert.notEqual(client.webContents.session,admin.webContents.session);
  await save(admin,"admin");
  await js(admin,`(async()=>{
    const {post}=await import("/ui.mjs");
    const {seats,revision}=await post("registry");
    await post("change",{op:"swap",seat:seats[1].id,resource:"M004",revision});
  })()`);
  await until(()=>last.isDestroyed() && !liveGuests().length,"admin swap cleanup");
  await switchSeat(client,0);
  await until(()=>js(client,'document.querySelector("#editor")?.value==="桌面草稿重开测试 · 虚构"'),"original draft");
  const manualClose=await openPanel(client);
  await practice(manualClose);
  manualClose.close();
  await until(()=>manualClose.isDestroyed() && !liveGuests().length,"manual close cleanup");
  const signOut=await openPanel(client);
  await practice(signOut);
  await click(client,'[data-act="logout"]');
  await visible(client,"#login");
  await until(()=>signOut.isDestroyed() && !liveGuests().length,"logout cleanup");
  console.log("PASS switch, pause/resume, separate admin, immediate swap revocation, logout");
  client.close();
  await until(()=>client.isDestroyed(),"client closed");
  const reopened=await desktop.show("client");
  await visible(reopened,"#editor");
  assert.equal(await js(reopened,'document.querySelector("#editor").value'),"桌面草稿重开测试 · 虚构");
  const closing=await openPanel(reopened);
  await practice(closing);
  reopened.close();
  await until(()=>reopened.isDestroyed() && closing.isDestroyed() && !liveGuests().length,"client close cleanup");
  console.log("PASS one-time confirmation, window closure and saved draft on reopen");
  assert.deepEqual(issues,[]);
}
app.whenReady().then(async()=>{
  setTimeout(()=>{ console.error("Timed out waiting for desktop verification"); app.exit(1); },90000).unref();
  try { await run(); app.quit(); }
  catch(e) {
    console.error(e,issues);
    for (const [i,win] of BrowserWindow.getAllWindows().entries()) {
      console.error("UI",i, await js(win,"document.body.innerText.slice(0,190)").catch(()=>"unavailable"));
      await save(win,"failure-" + i).catch(()=>{});
    }
    app.exit(1);
  }
});
