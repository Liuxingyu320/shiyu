import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";

const exec = promisify(execFile);
const pkg = "local.muse.draftlab";
const ticketPattern = /^[a-f0-9-]{36}\.(lin|zhou)\.\d+$/;

export class Device {
  constructor(serial, port) {
    if (!/^emulator-\d+$/.test(serial || "")) throw new Error("请用 ANDROID_SERIAL 指定测试模拟器。");
    this.serial = serial;
    this.args = ["-P", String(port || 5037), "-s", serial];
  }
  async adb(args, binary = false) {
    const result = await exec(process.env.ADB_PATH || "adb", [...this.args, ...args], {
      encoding: binary ? "buffer" : "utf8", maxBuffer: 12 * 1024 * 1024, timeout: 9000
    });
    return result.stdout;
  }
  async check() {
    if ((await this.adb(["shell", "getprop", "ro.kernel.qemu"])).trim() !== "1"
        && (await this.adb(["shell", "getprop", "ro.boot.qemu"])).trim() !== "1") {
      throw new Error("此原型需要独立的 Android 模拟器。");
    }
    await this.fixture();
  }
  async fixture(method = "state", arg = null) {
    const cmd = ["shell", "content", "call", "--uri", "content://" + pkg + ".fixture", "--method", method];
    if (arg !== null) {
      if (!(ticketPattern.test(arg) || ["lin", "zhou"].includes(arg))) throw new Error("无效的会话标识。");
      cmd.push("--arg", arg);
    }
    const output = await this.adb(cmd);
    const match = output.match(/\bvalue=([A-Za-z0-9_=-]+)/);
    if (!match) throw new Error("安卓模拟会话未就绪，或当前来信已变化。");
    return JSON.parse(Buffer.from(match[1], "base64url").toString("utf8"));
  }
  async screenshot() {
    const windows = await this.adb(["shell", "dumpsys", "window"]);
    if (!/mCurrentFocus=[^\n]*\blocal\.muse\.draftlab\//.test(windows)) {
      throw new Error("仅在模拟聊天应用位于前台时提供投屏。");
    }
    return this.adb(["exec-out", "screencap", "-p"], true);
  }
  async fill(target, text) {
    if (!ticketPattern.test(target) || typeof text !== "string" || !text.length || text.length > 500)
      throw new Error("草稿或会话标识无效。");
    const encoded = Buffer.from(text, "utf8").toString("base64url");
    const cmd = ["shell","am","broadcast","-a",pkg+".FILL","-n",pkg+"/.FillReceiver",
      "--es","target",target,"--es","utf8",encoded];
    let outcome;
    for (let attempt=0; attempt<5; attempt++) {
      const response = await this.adb(cmd);
      outcome = response.match(/\bdata="([^"]+)"/)?.[1];
      if (outcome !== "input-not-ready") break;
      await delay(120);
    }
    if (outcome !== "accepted") {
      throw new Error(outcome === "stale" ? "原会话已切换，草稿未写入。" : "安卓输入法未接受回填：" + (outcome || "未知状态"));
    }
    for (let attempt=0; attempt<8; attempt++) {
      const actual = await this.fixture();
      if (actual.target !== target) throw new Error("回读期间会话已切换，请检查原会话草稿。");
      if (actual.drafts[actual.active] === text) return actual;
      await delay(75);
    }
    throw new Error("回填已执行，安卓编辑框回读未匹配。");
  }
}
