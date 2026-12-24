import { Lane } from "./lane.mjs";
import { routes, LocalInbox } from "./source.mjs";
import { trialProfile } from "./profile.mjs";

// The optional Android sources are injected by the dedicated fixture runner.
// No URL, emulator serial, profile path or executable comes from the UI.
export function dualSession(win, bindings, authorized, makeInbox = route => new LocalInbox(route)) {
  const lanes = new Map();
  let ended=false, timer, version=0, cleanup, openingReview=false;
  const snapshot=()=>({version, lanes:routes.map(r=>lanes.get(r)?.view()).filter(Boolean)});
  const notify=()=>{
    version++;
    if (!ended && !win.isDestroyed()) win.webContents.send("dual:state",snapshot());
  };
  function close(){
    if (ended) return cleanup;
    ended=true;
    clearInterval(timer);
    cleanup=Promise.allSettled([...lanes.values()].map(lane=>lane.close()));
    return cleanup;
  }
  try {
    for (const [i,route] of routes.entries()) {
      const box=makeInbox(route);
      if (box.route!==route) throw Error("测试设备不匹配");
      const profile=trialProfile(route);
      const lane=new Lane({box,profile,binding:bindings[i],authorized,notify});
      lanes.set(route,lane);
    }
    if (lanes.get("A").profile.store===lanes.get("B").profile.store ||
        lanes.get("A").box.run===lanes.get("B").box.run) throw Error("测试环境未隔离");
  } catch(error) {
    close();
    throw error;
  }
  const validate=()=>{
    if (ended) return;
    for (const lane of lanes.values()) lane.valid();
  };
  return {
    start(){
      if (ended || timer) return;
      for (const lane of lanes.values()) void lane.start();
      timer=setInterval(()=>{
        for(const lane of lanes.values()) if(!lane.closed) void lane.tick();
      },700);
    },
    validate,close,snapshot,
    async handle(route,op,arg){
      if (ended) return false;
      validate();
      if (op==="list") return snapshot();
      const lane=lanes.get(route);
      if (!lane || !arg || typeof arg!=="object" || Array.isArray(arg)) return false;
      if (!["pause","resume","take","preview","approve","cancel","recheck","arrive"].includes(op)) return false;
      if (op==="preview") {
        if (openingReview || [...lanes.values()].some(x=>x.review)) return false;
        openingReview=true;
        try { return await lane.action(op,arg); }
        finally { openingReview=false; }
      }
      return lane.action(op,arg);
    },
  };
}
