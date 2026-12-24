import { createServer } from "node:http";
import { once } from "node:events";
import { BrowserPair } from "./guests.mjs";

// The test site knows only the two non-authentication markers below. It has
// no link to the workbench, membership service, or actual platform sessions.
export async function withTestSite(work) {
  let requests=0;
  const server=createServer((req,res)=>{
    requests++;
    const path=req.url;
    if(req.headers.host!==`127.0.0.1:${server.address().port}` || req.method!=="GET" ||
      !["/","/A","/B","/read"].includes(path)){
      res.writeHead(404).end();return;
    }
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader("Content-Type","text/html; charset=utf-8");
    if(path==="/A"||path==="/B")res.setHeader("Set-Cookie",`probe=${path.slice(1)}; HttpOnly; SameSite=Strict; Path=/`);
    const marker=req.headers.cookie==="probe=A"?"A":req.headers.cookie==="probe=B"?"B":"empty";
    res.end(`<!doctype html><meta charset="utf-8"><title>拾语 · 本机隔离测试</title><main data-test="${marker}">本地测试页面 · 不连接任何真实平台</main>`);
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port;
  try{return await work({origin,url:origin+"/",host:"127.0.0.1",requests:()=>requests});}
  finally{
    const closing=new Promise(resolve=>server.close(resolve));
    server.closeAllConnections();
    await closing;
  }
}

// This function runs exclusively against newly created local test pages.
async function probe(page, origin, expected, write=false) {
  await page.loadURL(origin+(write?"/"+expected:"/read"));
  if (new URL(page.getURL()).origin !==origin) throw Error("自检页面发生变化。");
  const state=await page.executeJavaScript(`(async()=>{
    const marker=${JSON.stringify(expected)};
    const write=${JSON.stringify(write)};
    if(write) localStorage.setItem("test",marker);
    const idb=await new Promise((resolve,reject)=>{
      const opening=indexedDB.open("isolation-test",1);
      opening.onupgradeneeded=()=>opening.result.createObjectStore("markers");
      opening.onerror=()=>reject(Error("open"));
      opening.onsuccess=()=>{
        const db=opening.result;
        const tx=db.transaction("markers","readwrite");
        const store=tx.objectStore("markers");
        if(write)store.put(marker,"test");
        const get=store.get("test");
        tx.oncomplete=()=>{db.close(); resolve(get.result??"empty")};
        tx.onabort=()=>{db.close();reject(Error("read"))};
      };
    });
    return {
      cookie: write || document.querySelector("main").dataset.test===marker,
      storage:(localStorage.getItem("test")??"empty")===marker,
      indexedDB:idb===marker,
      restricted: typeof window.shiyuDesktop==="undefined" && typeof window.shiyuPanel==="undefined" && typeof window.shiyuDual==="undefined" &&
        typeof window.require==="undefined" && typeof window.process==="undefined"
    };
  })()`);
  return state;
}
export async function verifyIsolation(){
  return withTestSite(async entry=>{
    const targets={taqu:entry,muse:entry};
    const results=[];
    let pair=new BrowserPair(targets);
    const check=(slot,marker,write)=>probe(slot.view.webContents,entry.origin,marker,write);
    try{
      results.push(await check(pair.taqu,"A",true));
      results.push(await check(pair.muse,"empty"));
      results.push(await check(pair.muse,"B",true));
      results.push(await check(pair.taqu,"A"));
      results.push(await check(pair.muse,"B"));
      await pair.close();
      pair=new BrowserPair(targets);
      const fresh=[await check(pair.taqu,"empty"),await check(pair.muse,"empty")];
      const report=Object.fromEntries(["cookie","storage","indexedDB","restricted"].map(key=>[key,results.every(x=>x[key]===true)]));
      report.fresh=fresh.every(row=>Object.values(row).every(v=>v===true));
      report.hidden=!pair.muse.view.getVisible();
      return report;
    } finally {await pair.close();}
  });
}
