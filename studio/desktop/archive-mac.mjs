import { execFileSync } from "node:child_process";
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

// Store a regular ZIP in synced folders. Some file providers add FinderInfo
// to nested .app helpers, which can invalidate strict checks after a build.
export function archiveMac(input, output) {
  const app = realpathSync(input), target = resolve(output);
  if (process.platform !== "darwin" || basename(app) !== "拾语.app" || !target.endsWith(".zip") || existsSync(target))
    throw Error("请提供已签名的拾语.app 和全新的 .zip 路径。");
  const run = (name, args) => execFileSync(name, args, {stdio:"inherit"});
  const verify = path => run("codesign", ["--verify","--deep","--strict","--verbose=1",path]);
  verify(app);
  const work = mkdtempSync(join(tmpdir(),"shiyu-archive-"));
  try {
    const archive = join(work, "app.zip");
    const unpack = join(work, "unpacked");
    // ditto may leave the ZIP UTF-8 flag unset for non-ASCII filenames.
    run("python3", [fileURLToPath(new URL("./zip-mac.py",import.meta.url)),app,archive]);
    run("ditto", ["-x","-k",archive,unpack]);
    const restored = join(unpack,basename(app));
    verify(restored);
    const payload = path => readFileSync(join(path,"Contents/Resources/app.asar"));
    if (!payload(app).equals(payload(restored))) throw Error("解压后的应用代码不一致。");
    mkdirSync(dirname(target),{recursive:true});
    copyFileSync(archive,target,constants.COPYFILE_EXCL);
    run("cmp",[archive,target]);
    console.log("已解压核验",target);
  } finally {
    rmSync(work,{recursive:true,force:true});
  }
}
