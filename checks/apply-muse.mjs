import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { Device } from "../device.mjs";
import { readNativeChat } from "./device-ui.mjs";

// Accept the exact transcribed Muse output from stdin. Never generate or normalize replies here.
let input="";
for await (const part of process.stdin) input+=part;
const batch=JSON.parse(input);
const file=process.argv[2];
if (!file || !Array.isArray(batch.turns) || !batch.turns.length) throw new Error("需要记录文件及逐条的 Muse 原文。");
const device=new Device(process.env.ANDROID_SERIAL,process.env.LAB_ADB_PORT);
const browser=await chromium.launch({channel:"chrome",headless:true});
const base="http://127.0.0.1:"+(process.env.PORT||18467);
const page=await browser.newPage({viewport:{width:1280,height:980}});
const report={source:batch.source,operation:"本地原型通过 Muse Mirror 和安卓输入法回填；独立从 Android UI 层级读回",turns:[]};
async function clickAndRead(selector,method){
  const [res]=await Promise.all([page.waitForResponse(r=>r.url()===base+"/api/"+method&&r.request().method()==="POST"),
    page.locator(selector).click()]);
  assert.equal(res.status(),200,await res.text());
  return res.json();
}
try{
  await page.goto(base);
  await page.waitForFunction(()=>document.querySelector("#screen").naturalWidth>0);
  let state=await device.fixture();
  for(const {round,contact,reply,readMessage,image} of batch.turns){
    if(state.step+1===round)state=await clickAndRead("#next","next");
    assert.equal(state.step,round);assert.equal(state.name,contact);assert.equal(typeof reply,"string");
    if(readMessage!==undefined) assert.equal(state.history.at(-1).text,readMessage);
    await page.waitForFunction(n=>document.querySelector("#step").textContent.includes("第 "+n+" /"),round);
    const others=Object.entries(state.drafts).filter(([id])=>id!==state.active);
    await page.locator("#reply").fill(reply);
    state=await clickAndRead("#fill","draft");
    const ui=await readNativeChat(device,page);
    assert.equal(ui.name,contact);assert.equal(ui.draft,reply);assert.equal(ui.send,"false");
    assert.equal(state.history.filter(m=>m.direction==="outgoing").length,0);
    for(const [id,original] of others)assert.equal(state.drafts[id],original);
    if(readMessage!==undefined) assert.equal(ui.incoming.at(-1),readMessage);
    report.turns.push({round,contact,incoming:ui.incoming.at(-1),image,museRead:readMessage,museOriginal:reply,nativeEditText:ui.draft,
      exact:true,otherDraftUnchanged:true,sendEnabled:false,outgoing:0});
  }
  report.completedAt=new Date().toISOString();
  await writeFile(file,JSON.stringify(report,null,2)+"\n");
  if(process.argv[3]){
    await page.waitForResponse(r=>r.url()===base+"/api/frame" && r.ok());
    await page.waitForFunction(()=>document.querySelector("#screen").complete&&document.querySelector("#screen").naturalWidth>0);
    await page.screenshot({path:process.argv[3],fullPage:true});
  }
  console.log(JSON.stringify(report.turns.map(r=>({round:r.round,contact:r.contact,exact:r.exact,outgoing:r.outgoing}))));
}finally{await browser.close();}
