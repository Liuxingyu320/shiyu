// Local, ad-hoc Mac build. Operates only in a new staging directory until
// signature verification succeeds. The output must not already exist.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, realpathSync, rmSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { archiveMac } from "./archive-mac.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const studio = dirname(here);
const dest = resolve(process.argv[2] || join(studio, "../dist/拾语-mac-arm64.zip"));
if (process.platform !== "darwin" || process.arch !== "arm64") throw Error("请在 Apple 芯片 Mac 上构建。");
if (!/\.(app|zip)$/.test(dest) || lstatSync(dest,{throwIfNoEntry:false})) throw Error("输出必须是全新的 .app 或 .zip 路径。");
const command = (name, args = [], options = {}) => execFileSync(name, args, {stdio:"inherit", ...options});
const builder = process.env.ELECTRON_BUILDER || "electron-builder";
if (execFileSync(builder, ["--version"], {encoding:"utf8"}).trim() !== "26.15.3") throw Error("需要 electron-builder 26.15.3");
const root = mkdtempSync(join(tmpdir(), "shiyu-build-"));
// Only remove this command's private staging directory. User data and
// completed outputs never live under the randomly created project root.
process.once("exit", () => rmSync(root,{recursive:true,force:true}));
console.log("临时构建目录", root);
const project=join(root,"app");
const meta = JSON.parse(readFileSync(join(here,"package.json"),"utf8"));
const electronDist = join(here,"node_modules/electron/dist");
const electronVersion = meta.devDependencies.electron;
if (readFileSync(join(electronDist,"version"),"utf8").trim() !== electronVersion) throw Error("请核对 Electron 版本。");
const files = [
  "server.mjs","registry.mjs",
  ...["admin.html","client.html","admin.mjs","app.mjs","dialogs.mjs","domain.mjs","space.mjs",
    "style-engine.mjs","style.css","ui.mjs","views.mjs"].map(name=>"public/"+name),
  ...["main.mjs","desktop.mjs","preload.cjs","local.mjs","guests.mjs","policy.mjs","selfcheck.mjs",
    "panel.html","panel.css","panel.mjs","practice.mjs","rehearsal.mjs","sample.html","sample.css"].map(name=>"desktop/"+name),
  ...["index.html","screen.css","screen.mjs","scenarios.json","source.mjs","lane.mjs","controller.mjs",
    "draft-task.mjs","profile.mjs","writer.js"].map(name=>"desktop/dual/"+name),
];
for (const file of files) {
  const src=join(studio,file), target=join(project,file);
  if (realpathSync(src) !== join(realpathSync(studio),file)) throw Error("拒绝打包链接文件");
  mkdirSync(dirname(target),{recursive:true});
  copyFileSync(src,target);
}
const iconset = join(root,"shiyu.iconset");
mkdirSync(iconset);
for (const size of [16,32,128,256,512]) for (const scale of [1,2]) {
  const file="icon_"+size+"x"+size+(scale===2?"@2x":"")+".png";
  command("rsvg-convert", ["-w", String(size*scale), "-o", join(iconset,file), join(here,"icon.svg")]);
}
const icon = join(root,"shiyu.icns");
command("iconutil",["-c","icns",iconset,"-o",icon]);
const config = {
  name:meta.name,productName:meta.productName,version:meta.version,private:true,type:"module",
  main:"desktop/main.mjs",description:"拾语 · 本地联系人、记忆与草稿",author:"拾语",
  build: {
    appId:"local.shiyu.workspace",electronVersion,electronDist,
    directories:{output:join(root,"out")},npmRebuild:false,asar:true,
    extraResources: ["LICENSE","LICENSES.chromium.html"].map(name=>({from:join(electronDist,name),to:name})),
    mac:{icon,identity:"-",category:"public.app-category.productivity",notarize:false},
    electronFuses:{
      runAsNode:false,enableNodeOptionsEnvironmentVariable:false,enableNodeCliInspectArguments:false,
      enableEmbeddedAsarIntegrityValidation:true,onlyLoadAppFromAsar:true,grantFileProtocolExtraPrivileges:false,
    },
  },
};
writeFileSync(join(project,"package.json"), JSON.stringify(config,null,2));
const env = {PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:tmpdir(),CSC_IDENTITY_AUTO_DISCOVERY:"false"};
command(builder, ["--mac","dir","--arm64","--publish","never"], {cwd:project,env});
const built = join(root, "out/mac-arm64", meta.productName+".app");
if (dest.endsWith(".zip")) {
  archiveMac(built,dest);
} else {
  const verify = path => command("codesign",["--verify","--deep","--strict","--verbose=1",path]);
  verify(built);
  if (existsSync(dest)) throw Error("目标路径已存在。");
  mkdirSync(dirname(dest),{recursive:true});
  command("ditto",["--norsrc","--noextattr",built,dest]);
  verify(dest);
  console.log("本机应用",dest);
}
