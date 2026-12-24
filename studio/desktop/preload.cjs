const { contextBridge, ipcRenderer } = require("electron");

// No raw IPC, platform URLs or session material in the page API.
if (process.isMainFrame && location.href.split("#")[0] === "shiyu://desk/") {
  contextBridge.exposeInMainWorld("shiyuDesktop", {
    open: (seat, space, revision) => ipcRenderer.invoke("desk:open", seat, space, revision),
    dual: (seat, space, revision, pair) => ipcRenderer.invoke("desk:dual", seat, space, revision, pair),
    end: () => ipcRenderer.send("desk:end"),
  });
} else if (process.isMainFrame && location.href === "shiyu://desk/dual") {
  contextBridge.exposeInMainWorld("shiyuDual", {
    action: (route, op, arg = {}) => ipcRenderer.invoke("dual:action", route, op, arg),
    observe: (handler) => { ipcRenderer.on("dual:state", (_event, snapshot) => handler(snapshot)); },
    back: () => ipcRenderer.send("dual:back"),
  });
} else if (process.isMainFrame && location.href === "shiyu://desk/panel") {
  contextBridge.exposeInMainWorld("shiyuPanel", {
    info: () => ipcRenderer.invoke("panel:info"),
    check: () => ipcRenderer.invoke("panel:check"),
    practice: () => ipcRenderer.invoke("panel:practice"),
    stop: () => ipcRenderer.invoke("panel:stop"),
    confirm: (round) => ipcRenderer.invoke("panel:confirm", round),
    back: () => ipcRenderer.send("panel:back"),
  });
}
