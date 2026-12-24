import { startStudio } from "./server.mjs";
import { spawn } from "node:child_process";
const clientPort = Number(process.env.STUDIO_PORT || 18468);
const adminPort = Number(process.env.STUDIO_ADMIN_PORT || 18469);
const address = (port) => "http://127.0.0.1:" + port + "/";
async function known(port, marker) {
  try {
    const r = await fetch(address(port), { redirect: "error", signal: AbortSignal.timeout(1250) });
    if (r.status !== 200 || !r.headers.get("content-type")?.startsWith("text/html")) return false;
    const { value } = await r.body.getReader().read();
    return new TextDecoder().decode(value).includes("<title>拾语 · " + marker + "</title>");
  } catch {
    return false;
  }
}
async function main() {
  if (
    ![clientPort, adminPort].every((p) => Number.isInteger(p) && p > 0 && p <= 65535) ||
    clientPort === adminPort
  )
    throw Error("需要两个不相同的本机端口。");
  let running;
  try {
    running = await startStudio({ clientPort, adminPort });
  } catch (e) {
    if (e.code !== "EADDRINUSE") throw e;
    if (!(await known(clientPort, "联系人与记忆")) || !(await known(adminPort, "资源管理")))
      throw Error(
        "本机端口被其他应用使用，未停止任何服务。可设置 STUDIO_PORT 与 STUDIO_ADMIN_PORT 另选端口。",
      );
    console.log("正在复用已启动的拾语本地工作区。");
  }
  console.log("使用端", address(clientPort), "\n管理端", address(adminPort));
  console.log("仅限本机试用。请勿使用第三方真实凭据。");
  if (running) {
    console.log("保留当前窗口，按 Ctrl+C 可停止本次服务。");
    process.once("SIGTERM", running.close);
    process.once("SIGINT", running.close);
  }
  if (!process.argv.includes("--no-open")) {
    const [program, ...params] =
      process.platform === "darwin"
        ? ["open"]
        : process.platform === "win32"
          ? ["rundll32.exe", "url.dll,FileProtocolHandler"]
          : ["xdg-open"];
    const child = spawn(
      program,
      [...params, address(process.argv.includes("--admin") ? adminPort : clientPort)],
      { stdio: "ignore" },
    );
    child.on("error", () => console.log("请用浏览器访问上方本机地址。"));
    child.unref();
  }
}
main().catch((e) => {
  console.error("启动未完成。" + e.message);
  process.exitCode = 1;
});
