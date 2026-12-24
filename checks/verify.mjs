import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { Device } from "../device.mjs";
import { readNativeChat } from "./device-ui.mjs";

const base = "http://127.0.0.1:" + (process.env.PORT || 18467);
const device = new Device(process.env.ANDROID_SERIAL, process.env.LAB_ADB_PORT);
const out = new URL("../results/", import.meta.url);
const scenario = JSON.parse(await readFile(new URL("../android/src/main/assets/scenario.json", import.meta.url)));
await mkdir(out, {recursive:true});
const browser = await chromium.launch({channel:"chrome",headless:true});
const page = await browser.newPage({viewport:{width:1280,height:980},deviceScaleFactor:1});
const errors=[]; page.on("pageerror",e=>errors.push(e.message)); page.on("dialog",d=>d.accept());
const report={environment:{host:process.platform,chrome:browser.version(),
  androidApi:(await device.adb(["shell","getprop","ro.build.version.sdk"])).trim(),
  mirrorCommit:"1670246169b7fe902f64c2a3d091e954180ad77d"},
  replySource:"预设样例，独立于 Muse 模型",turns:[],checks:{}};

async function clickPost(selector,method){
  const [response]=await Promise.all([page.waitForResponse(r=>r.url()===base+"/api/"+method && r.request().method()==="POST"),
    page.locator(selector).click()]);
  assert.equal(response.status(),200);
  return response.json();
}
async function fill(text){
  await page.locator("#reply").fill(text);
  return clickPost("#fill","draft");
}
const sampleName=id=>scenario.contacts.find(c=>c.id===id).name;
try{
  await page.goto(base);
  await page.locator(".contact").first().waitFor();
  await page.waitForFunction(()=>document.querySelector("#screen").naturalWidth>0);
  let state=await clickPost("#reset","reset");
  const drafts={lin:"",zhou:""};
  for(const [i,t] of scenario.turns.entries()){
    if(i>0)state=await clickPost("#next","next");
    await page.waitForFunction(n=>document.querySelector("#step").textContent.includes("第 "+n+" /"),i+1);
    assert.equal(state.active,t.contact);
    assert.equal(state.history.at(-1).text,t.message);
    state=await fill(t.reply); drafts[t.contact]=t.reply;
    const native=await readNativeChat(device,page);
    assert.equal(native.name,sampleName(t.contact));assert.equal(native.draft,t.reply);
    assert.equal(native.send,"false");assert.equal(state.sendEnabled,false);
    assert.deepEqual(native.incoming,scenario.turns.slice(0,i+1).filter(m=>m.contact===t.contact).map(m=>m.message));
    assert.deepEqual(state.drafts,drafts);assert(!state.history.some(m=>m.direction==="outgoing"));
    report.turns.push({round:i+1,name:native.name,message:t.message,expected:t.reply,
      nativeEditText:native.draft,utf8Hex:Buffer.from(native.draft).toString("hex"),exact:true,
      peerDraftUnchanged:true,nativeSendEnabled:false,outgoing:0});
    if(i===0){
      const duplicate=await fill(t.reply);assert.deepEqual(duplicate.drafts,drafts);
      report.checks.duplicateReplacesWithoutAppending=true;
    }
  }
  await page.locator("#reply").fill("这条旧回复不能写入另一位联系人。");
  const oldTarget=state.target, oldRun=state.run;
  state=await clickPost('.contact[data-id="lin"]',"open");
  await page.waitForFunction(()=>document.querySelector("#fill").disabled);
  const rejected=await fetch(base+"/api/draft",{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({target:oldTarget,text:"迟到的旧草稿"})});
  assert.equal(rejected.status,409);assert.match((await rejected.json()).error,/会话已切换/);
  assert.deepEqual((await device.fixture()).drafts,drafts);
  assert.equal((await readNativeChat(device,page)).draft,drafts.lin);
  await page.locator("#reply").fill("");
  state=await clickPost('.contact[data-id="zhou"]',"open");
  const final=await readNativeChat(device,page);assert.equal(final.draft,drafts.zhou);assert.equal(final.send,"false");
  report.checks.lateWrongRecipientBlocked=true;report.checks.bothDraftsSurviveReopen=true;
  assert.equal(state.run,oldRun);
  await page.waitForFunction(()=>document.querySelector("#frameState").textContent==="实时画面");
  await delay(250);
  await page.locator("#reply").blur();
  await page.screenshot({path:fileURLToPath(new URL("原型预览.png",out)),fullPage:true});
  assert.deepEqual(errors,[]);
  report.checks.browserErrors=errors;
  report.exactCount=report.turns.length;report.outgoing=state.history.filter(m=>m.direction==="outgoing").length;
  report.completedAt=new Date().toISOString();
  await writeFile(new URL("安卓回填验证.json",out),JSON.stringify(report,null,2)+"\n");
  console.log("通过：6 轮网页 → Muse Mirror → 安卓 IME，逐轮 UI 层级原文比对；旧会话阻断；已发送 0 条。");
}finally{ await browser.close(); }
