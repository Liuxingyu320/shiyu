import { app, dialog } from "electron";
import { createDesktop } from "./desktop.mjs";

app.setName("拾语");
app.enableSandbox();
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let desktop;
  app.on("second-instance", (_event, args) => desktop?.show(args.includes("--admin") ? "admin" : "client"));
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(async () => {
    desktop = createDesktop();
    await desktop.show("client");
    if (process.argv.includes("--admin")) await desktop.show("admin");
  }).catch(() => {
    dialog.showErrorBox("拾语未能打开", "请检查本地桌面文件和数据目录是否可读写。已有记录不会被重置。");
    app.quit();
  });
}
