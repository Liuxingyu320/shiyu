// Interactive, disposable workspace for the isolated Android fixtures only.
// Launched by run.py. Never loads the user's installed app or its profile.
import { app } from "electron";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDesktop } from "../desktop/desktop.mjs";
import { createDevices } from "./device.mjs";

const dir=mkdtempSync(join(tmpdir(),"shiyu-android-desk-"));
app.setPath("userData",dir);
app.setPath("sessionData",dir);
app.setName("拾语 · 安卓演练");
app.enableSandbox();
app.on("window-all-closed",()=>app.quit());
app.on("quit",()=>rmSync(dir,{recursive:true,force:true}));
app.whenReady().then(async()=>{
  const desktop=createDesktop({makeInbox:createDevices()});
  await desktop.show("client");
  console.log("请点左栏「双开演练」。本轮仅使用虚构数据，退出工作台后自动清理。");
}).catch(()=>{
  console.error("未能打开双开演练，请检查临时测试环境。");
  app.exit(1);
});
