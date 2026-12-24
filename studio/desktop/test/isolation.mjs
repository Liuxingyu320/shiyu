import { app } from "electron";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { verifyIsolation, withTestSite } from "../selfcheck.mjs";
import { BrowserPair } from "../guests.mjs";

const root=mkdtempSync(join(tmpdir(),"shiyu-desktop-check-"));
app.setPath("userData",root);
app.setPath("sessionData",root);
app.enableSandbox();
app.on("window-all-closed",()=>{});
app.on("quit",()=>rmSync(root,{force:true,recursive:true}));
app.whenReady().then(async()=>{
  try{
    const report=await verifyIsolation();
    assert.deepEqual(report,{cookie:true,storage:true,indexedDB:true,restricted:true,fresh:true,hidden:true});
    console.log("PASS",JSON.stringify(report));
    await withTestSite(async site=>{
      await withTestSite(async other=>{
        const pair=new BrowserPair({taqu:site,muse:site});
        try {
          assert.equal(await pair.taqu.load(),true);
          assert.equal(await pair.muse.load(),true);
          assert.equal(pair.muse.view.getVisible(),false);
          const guest=pair.taqu.view.webContents;
          // Chromium's error page can retain the attempted URL. Check the
          // failure code and the receiving server, then prove it was reachable.
          await assert.rejects(guest.loadURL(other.url), {code:"ERR_BLOCKED_BY_CLIENT"});
          assert.equal(other.requests(),0);
          const control=await fetch(other.url);
          await control.text();
          assert.equal(control.status,200);
          assert.equal(other.requests(),1);
          assert.equal(await pair.taqu.load(),true);
          console.log("PASS hidden guest, blocked cross-origin navigation (0 hits), control and recovery");
        } finally { await pair.close(); }
      });
    });
    app.quit();
  }catch(error){console.error(error);app.exit(1);}
});
