// Source-only adapter for two emulators created by run.py. Not packaged in
// the desktop app. Does not enumerate devices or interact with other apps.
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fixtures, kinds } from "../desktop/dual/source.mjs";

const exec=promisify(execFile);
const pkg="local.shiyu.inboxlab";

export function createDevices() {
  const {sdk,port,group,serials}=JSON.parse(process.env.SHIYU_TEST_DEVICES || "{}");
  if (typeof sdk!=="string" || !Number.isInteger(port) || port<1024 || port>65535 || port===5037 ||
      !/^[0-9a-f]{8}$/.test(group) || !serials || serials.A===serials.B ||
      ![serials.A,serials.B].every(s=>/^emulator-5[56]\d[02468]$/.test(s)))
    throw Error("请从双开演练脚本创建两台独立的虚构测试设备");
  const adb=join(sdk,"platform-tools",process.platform==="win32" ? "adb.exe":"adb");
  return route=>{
    if(!["A","B"].includes(route)) throw Error("仅支持双开测试");
    const serial=serials[route], run=randomUUID(), peer=fixtures[route].peer;
    let closed=false;
    function problem(label) {
      // Report a category only. A raw child-process error would contain
      // command arguments and the draft.
      if(process.env.SHIYU_VERIFY_PROOF && !closed) console.log("安卓实例",route,label);
      return Error(label);
    }
    const command=async(args,binary=false)=>{
      if(closed) throw Error("测试设备已关闭");
      try {
        const {stdout}=await exec(adb,["-P",String(port),"-s",serial,...args],{
          timeout:9000,maxBuffer:4*1024*1024, encoding:binary?"buffer":"utf8",
        });
        return stdout;
      } catch (error) {
        throw problem(error.killed?"设备命令超时":"设备命令未完成");
      }
    };
    async function verify() {
      const actual=await command(["shell","getprop","ro.boot.qemu.avd_name"]);
      if (actual.trim()!=="ShiyuDual_"+route+"_"+group) throw problem("虚拟设备身份不匹配");
    }
    async function operation(method,body={}) {
      await verify();
      const packet=Buffer.from(JSON.stringify({...body,route,run,peer})).toString("base64url");
      const result=await command(["shell","content","call","--uri","content://"+pkg+".fixture",
        "--method",method,"--arg",packet]);
      const data=result.match(/\btrial=([A-Za-z0-9_=-]+)/);
      if (!data) {
        const failure=result.match(/\bfailure=(BUSY|MISSING|INACTIVE|STALE|PERMISSION|FORMAT|INVALID|INTERRUPTED)\b/);
        throw problem(method+" "+(failure?.[1] || "未获得测试应用的结构化结果"));
      }
      return JSON.parse(Buffer.from(data[1],"base64url").toString("utf8"));
    }
    async function read() {
      // Only read after a notification update. Never repeat an action.
      for(let attempt=0;attempt<4;attempt++){
        const snapshot=await operation("read");
        if(snapshot.route!==route || snapshot.run!==run || snapshot.peer!==peer)
          throw problem("虚构信箱身份发生变化");
        const last=snapshot.rows.at(-1);
        if (!last || !["first","more","again"].includes(last.kind)) return snapshot;
        const n=snapshot.notice;
        if (!n) { if(attempt<3) await delay(120); continue; }
        if(n.run!==run || n.peer!==peer || n.route!==route || n.seq!==last.seq ||
            n.reply!==true || last.text!==undefined || n.text!==fixtures[route].lines[last.kind])
          throw problem("没有可安全核验的演练通知");
        last.text=n.text;
        return snapshot;
      }
      throw problem("系统没有返回本轮演练通知");
    }
    return {
      route,run,label:"安卓通知 "+route,
      start:()=>operation("start"),
      read,
      withdraw:()=>operation("withdraw"),
      arrive:kind=>{
        if (!kinds.includes(kind)) throw Error("未知场景");
        return operation("arrive",{kind});
      },
      commit:async job=>{
        if (!job || job.run!==run || job.route!==route || job.peer!==peer) return null;
        await operation("commit",job);
        // The broadcast receiver is asynchronous. Only query the result.
        for(let i=0;i<4;i++) {
          await delay(90);
          const snapshot=await read();
          if (snapshot.rows.length>job.seq) return snapshot;
        }
        return null;
      },
      async capture(out){
        await verify();
        // On Android 16 mCurrentFocus belongs to DisplayContent. A window
        // list alone need not report it. Only capture our own visible activity.
        async function focused() {
          const display=await command(["shell","dumpsys","window","displays"]);
          const focus=display.match(/mCurrentFocus=[^\n]*/g) || [];
          return focus.length===1 && / local\.shiyu\.inboxlab\/(?:local\.shiyu\.inboxlab)?\.InboxActivity\b/.test(focus[0]);
        }
        for(let tries=0;!await focused();tries++) {
          if(tries>=7) throw Error("未能确认测试信箱 "+route+" 位于前台");
          await delay(400);
        }
        const image=await command(["exec-out","screencap","-p"],true);
        if (!await focused()) throw Error("截图时测试信箱失去焦点，丢弃截图");
        if (image.subarray(1,4).toString()!=="PNG") throw Error("没有获得本地画面");
        writeFileSync(join(out,"android-"+route+".png"),image,{flag:"wx"});
      },
      close(){closed=true;},
    };
  };
}
