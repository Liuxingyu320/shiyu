import { app, BrowserWindow, ipcMain, Menu, powerMonitor } from "electron";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { createStudioService } from "../server.mjs";
import { activeBinding, desktopOrigin, trustedSender } from "./policy.mjs";
import { lockedPreferences } from "./guests.mjs";
import { localSession } from "./local.mjs";
import { practicePair } from "./practice.mjs";
import { verifyIsolation } from "./selfcheck.mjs";
import { dualSession } from "./dual/controller.mjs";

const preload = fileURLToPath(new URL("./preload.cjs", import.meta.url));
const paths = { client: "/", admin: "/", panel: "/panel", dual: "/dual" };

function makeWindow(role, store) {
  const win = new BrowserWindow({
    show: false, useContentSize: true, width: 1280, height: 800,
    minWidth: 1000, minHeight: 680, backgroundColor: "#f3f6fc",
    webPreferences: { ...lockedPreferences, session: store, ...(role !== "admin" ? { preload } : {}) },
  });
  const page = win.webContents;
  page.setWindowOpenHandler(() => ({ action: "deny" }));
  for (const name of ["will-navigate", "will-frame-navigate", "will-redirect", "will-attach-webview"])
    page.on(name, (e) => e.preventDefault());
  page.on("render-process-gone", () => { if (!win.isDestroyed()) win.destroy(); });
  return win;
}

export function createDesktop({ makeInbox } = {}) {
  const service = createStudioService(join(app.getPath("userData"), "studio"));
  service.initialize();
  const windows = {};
  const closing = new Set();
  let token = null, panel = null, checking = null, dual = null;

  function access(id) {
    if (!token) return null;
    try {
      return activeBinding(service.request("client", "/api/status", {}, token), id);
    } catch { return null; }
  }

  function stop(p) {
    const pair = p.pair;
    p.pair = null;
    p.round = null;
    p.confirmed = false;
    clearTimeout(p.timer);
    if (!pair) return;
    const task = pair.close();
    closing.add(task);
    task.finally(() => closing.delete(task));
    return task;
  }

  function end() {
    if (dual) {
      const current=dual;
      dual=null;
      const task=current.session.close();
      closing.add(task);
      task.finally(()=>closing.delete(task));
      if (!current.win.isDestroyed()) current.win.destroy();
    }
    if (!panel) return;
    const current = panel;
    panel = null;
    clearInterval(current.guard);
    stop(current);
    if (!current.win.isDestroyed()) current.win.destroy();
  }

  function valid(p) {
    if (!p || p !== panel) return false;
    const binding = access(p.binding.seat);
    if (!binding || binding.key !== p.binding.key || p.win.isDestroyed()) {
      end();
      return false;
    }
    p.binding = binding;
    return true;
  }

  function request(role, path, data, session) {
    const result = service.request(role, path, data, session);
    if (role === "client" && path === "/api/login") {
      end();
      token = result.session;
    } else if (role === "client" && path === "/api/logout" && session === token) {
      token = null;
      end();
    } else if (role === "admin" && path === "/api/change") {
      valid(panel);
      dual?.session.validate();
    }
    return result;
  }
  const stores = Object.fromEntries(Object.keys(paths).map(role => [role, localSession(role, request)]));

  async function show(role) {
    if (!["client", "admin"].includes(role)) throw Error("未知窗口");
    let win = windows[role];
    if (!win || win.isDestroyed()) {
      win = makeWindow(role, stores[role]);
      windows[role] = win;
      win.once("closed", () => {
        if (windows[role] !== win) return;
        delete windows[role];
        if (role === "client") {
          end();
          if (token) service.request("client", "/api/logout", {}, token);
          token = null;
        }
      });
      if (role === "client") win.webContents.on("did-start-navigation", end);
      try {
        await win.loadURL(desktopOrigin + paths[role]);
      } catch (e) {
        if (!win.isDestroyed()) win.destroy();
        throw e;
      }
    }
    if (win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return win;
  }

  const client = (e) => trustedSender(e, windows.client, "/");
  ipcMain.on("desk:end", (event) => { if (client(event)) end(); });
  ipcMain.handle("desk:dual", async (event, seat, space, revision, pair) => {
    if (!client(event) || !token) return false;
    const selected=access(seat);
    if (!selected || selected.space!==space || selected.revision!==revision) return false;
    const status=service.request("client","/api/status",{},token);
    if (status.customer.id!=="sample") return false;
    const bindings=[0,1].map(i=>activeBinding(status,status.seats.find(s=>s.fixture===i)?.id));
    if (!Array.isArray(pair) || pair.length!==2 || bindings.some((item,i)=>!item ||
        item.seat!==pair[i]?.id || item.space!==pair[i]?.space || item.revision!==pair[i]?.accessRevision)) return false;
    if (dual) {
      dual.session.validate();
      if (dual.win.isMinimized()) dual.win.restore();
      dual.win.show();
      dual.win.focus();
      return true;
    }
    end();
    const win=makeWindow("dual",stores.dual);
    try {
      const session=dualSession(win,bindings,b=>access(b.seat)?.key===b.key,makeInbox);
      const current={win,session};
      dual=current;
      win.once("closed",()=>{ if (dual===current) end(); });
      await win.loadURL(desktopOrigin+paths.dual);
      if (dual!==current || win.isDestroyed()) return false;
      win.webContents.on("did-start-navigation",()=>{ if (dual===current) end(); });
      win.show();
      session.start();
      return true;
    } catch {
      if (dual?.win===win) end();
      if (!win.isDestroyed()) win.destroy();
      return false;
    }
  });
  ipcMain.handle("dual:action", (event,route,op,arg) => {
    if (!dual || !trustedSender(event,dual.win,paths.dual)) return false;
    return dual.session.handle(route,op,arg);
  });
  ipcMain.on("dual:back",event=>{
    if (!dual || !trustedSender(event,dual.win,paths.dual)) return;
    end();
    windows.client?.focus();
  });
  ipcMain.handle("desk:open", async (event, id, space, revision) => {
    if (!client(event)) return false;
    const binding = access(id);
    if (!binding || binding.space !== space || binding.revision !== revision) return false;
    if (panel?.binding.key === binding.key) {
      panel.win.show();
      panel.win.focus();
      return true;
    }
    end();
    const win = makeWindow("panel", stores.panel);
    const p = { binding, win };
    panel = p;
    p.guard = setInterval(() => valid(p), 1000);
    win.on("closed", () => { if (p === panel) end(); });
    win.webContents.on("did-start-navigation", () => stop(p));
    try {
      await win.loadURL(desktopOrigin + paths.panel);
      if (!valid(p)) return false;
      win.show();
      return true;
    } catch {
      if (p === panel) end();
      return false;
    }
  });
  function forPanel(name, work) {
    ipcMain.handle("panel:" + name, async (event, ...args) => {
      const p = panel;
      if (!p || !trustedSender(event, p.win, paths.panel) || !valid(p)) return null;
      const value = await work(p, ...args);
      return valid(p) ? value : null;
    });
  }
  ipcMain.on("panel:back", (event) => {
    if (!panel || !trustedSender(event, panel.win, paths.panel)) return;
    end();
    windows.client?.focus();
  });
  forPanel("info", ({ binding }) => ({ label: binding.label, binding: binding.binding }));
  forPanel("check", async () => {
    // Self-check uses its own short-lived empty partitions and local test sites.
    if (!checking) checking = verifyIsolation().finally(() => { checking = null; });
    return checking;
  });
  forPanel("practice", async (p) => {
    if (p.pair) return null;
    const pair = practicePair();
    p.pair = pair;
    try {
      const loaded = await Promise.all([pair.taqu.load(), pair.muse.load()]);
      if (!valid(p) || p.pair !== pair) return null;
      if (!loaded.every(Boolean)) throw Error("本地演练页未加载");
      pair.attach(p.win);
      p.round = randomUUID();
      p.until = Date.now() + 5 * 60_000;
      p.timer = setTimeout(() => { if (p === panel && p.pair === pair) end(); }, 5 * 60_000);
      return p.round;
    } catch {
      if (p.pair === pair) await stop(p);
      return null;
    }
  });
  forPanel("stop", async (p) => { await stop(p); return true; });
  // Confirmation is a local state transition. No text, recipient or transport
  // crosses this bridge. A round may be confirmed at most once.
  forPanel("confirm", (p, round) => {
    if (!p.pair || !round || round !== p.round || p.confirmed || Date.now() >= p.until ||
        p.pair.state.taqu !== "loaded" || p.pair.state.muse !== "loaded") return false;
    p.confirmed = true;
    return true;
  });
  powerMonitor.on("suspend", end);
  powerMonitor.on("lock-screen", end);
  let quitting = false;
  app.on("before-quit", (event) => {
    end();
    if (!quitting && (closing.size || checking)) {
      event.preventDefault();
      quitting = true;
      Promise.allSettled([...closing, checking]).then(() => app.quit());
    }
  });

  const open = (role) => show(role).catch(() => {
    console.error("拾语本地窗口打开失败，请检查程序文件。");
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
    { label: "工作区", submenu: [
      { label: "拾语工作台", accelerator:"CmdOrCtrl+1", click: () => open("client") },
      { label: "本地管理台", accelerator:"CmdOrCtrl+2", click: () => open("admin") },
      { type: "separator" }, { role: "close", label:"关闭窗口" },
      ...(process.platform === "darwin" ? [] : [{ role:"quit", label:"退出拾语" }]),
    ] },
    { role: "editMenu", label:"编辑" }, { role: "windowMenu", label:"窗口" },
  ]));
  return { show };
}
