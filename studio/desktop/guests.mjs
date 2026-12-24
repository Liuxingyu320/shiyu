import { session, WebContentsView } from "electron";
import { randomUUID } from "node:crypto";
import { allowedRequest, viewport } from "./policy.mjs";

export const lockedPreferences = Object.freeze({
  nodeIntegration:false, nodeIntegrationInWorker:false, nodeIntegrationInSubFrames:false,
  sandbox:true, contextIsolation:true, webSecurity:true, allowRunningInsecureContent:false,
  devTools:false, plugins:false, webviewTag:false, spellcheck:false, navigateOnDragDrop:false,
  disableDialogs:true, safeDialogs:true, autoplayPolicy:"document-user-activation-required",
});

export function denyDevices(store) {
  store.setPermissionRequestHandler((_wc,_permission,answer)=>answer(false));
  store.setPermissionCheckHandler(()=>false);
  store.setDevicePermissionHandler(()=>false);
  store.setDisplayMediaRequestHandler((_r,answer)=>answer({}));
  store.on("will-download",event=>event.preventDefault());
}

// One unprivileged guest per platform, without a preload or desktop bridge.
// There is deliberately no API for reading a session's cookies or exporting it.
export function guest(entry, onStatus = () => {}) {
  const store=session.fromPartition("guest-"+randomUUID(),{cache:false});
  if(store.isPersistent()) throw Error("无法创建临时环境。");
  denyDevices(store);
  let closed=false;
  store.webRequest.onBeforeRequest((request,done)=>{
    const allow = !closed && allowedRequest(entry,request.url,request.resourceType);
    done({cancel:!allow});
  });
  const view = new WebContentsView({ webPreferences:{...lockedPreferences,session:store} });
  const page = view.webContents;
  page.setWindowOpenHandler(()=>({action:"deny"}));
  page.setAudioMuted(true);
  page.on("will-attach-webview",e=>e.preventDefault());
  for (const name of ["will-navigate","will-frame-navigate","will-redirect"]) {
    page.on(name,(event,url)=>{
      if (!allowedRequest(entry, event.url || url, "mainFrame")) event.preventDefault();
    });
  }
  const note = state=>{if(!closed) onStatus(state);};
  page.on("did-start-loading",()=>note("loading"));
  page.on("did-finish-load",()=>{
    note(allowedRequest(entry, page.getURL(),"mainFrame") ? "loaded" : "blocked");
  });
  page.on("did-fail-load",(_evt,code,_detail,_url,main)=>{
    if(main && code!==-3) note("failed");
  });
  page.on("render-process-gone",()=>note("failed"));
  return {
    view,store,
    async load(){
      if(closed || !entry) return false;
      try {
        await page.loadURL(entry.url);
        return !closed && allowedRequest(entry,page.getURL(),"mainFrame");
      }catch{note("failed"); return false;}
    },
    async close(){
      if(closed)return;
      closed=true;
      if(!page.isDestroyed()) {
        page.stop();
        page.close({waitForBeforeUnload:false});
      }
      await Promise.allSettled([store.closeAllConnections(),store.clearData(),store.clearCache()]);
    }
  };
}

export class BrowserPair {
  #host;
  #ended=false;
  #resize=()=>{
    if(!this.#host || this.#host.isDestroyed())return;
    const [width,height]=this.#host.getContentSize();
    this.taqu.view.setBounds(viewport(width,height));
  };
  constructor({taqu=null,muse=null}={}, onChange=()=>{}) {
    this.state={taqu:taqu?"configured":"missing",muse:muse?"configured":"missing"};
    const update = role => value => {
      if(this.#ended)return;
      this.state[role]=value;
      onChange();
    };
    this.taqu=guest(taqu,update("taqu"));
    this.muse=guest(muse,update("muse"));
    this.muse.view.setVisible(false);
    this.taqu.view.setVisible(false);
    if(this.taqu.store===this.muse.store) throw Error("浏览器环境未隔离。");
  }
  attach(window){
    if(this.#ended)throw Error("这组会话已经结束。");
    this.detach();
    this.#host=window;
    // Only this page may be placed in the customer window.
    window.contentView.addChildView(this.taqu.view);
    this.#resize();
    this.taqu.view.setVisible(true);
    window.on("resize",this.#resize);
  }
  detach(){
    this.taqu.view.setVisible(false);
    if(this.#host&&!this.#host.isDestroyed()){
      this.#host.removeListener("resize",this.#resize);
      this.#host.contentView.removeChildView(this.taqu.view);
    }
    this.#host=null;
  }
  async close(){
    if(this.#ended)return;
    this.#ended=true;
    this.detach();
    await Promise.all([this.taqu.close(),this.muse.close()]);
  }
}
