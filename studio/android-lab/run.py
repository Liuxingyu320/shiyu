"""Start two disposable Android inboxes and a local-only Electron rehearsal."""
from __future__ import annotations

import argparse
import contextlib
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import uuid
import zipfile

ROOT = Path(__file__).resolve().parents[2]
HERE = ROOT / "studio/android-lab"
APK = ROOT / "dist/拾语-安卓虚构信箱.apk"
PACKAGE = "local.shiyu.inboxlab"
APK_DIGEST = "41fb7c5f5ecb91a9ef8b3afd4648991317e9cb3a01055a1438074c82f441659e"


def check_apk():
    if not APK.is_file() or hashlib.sha256(APK.read_bytes()).hexdigest() != APK_DIGEST:
        raise RuntimeError("测试 APK 与这版实验不一致。")
    with zipfile.ZipFile(APK) as archive:
        if archive.read("assets/scenarios.json") != (HERE.parent / "desktop/dual/scenarios.json").read_bytes():
            raise RuntimeError("桌面和安卓测试样本不匹配。")


def port_at(number=0):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", number))
        return sock.getsockname()[1]


def available_pair(excluded):
    for number in range(5556, 5682, 2):
        if number in excluded or number+1 in excluded:
            continue
        try:
            port_at(number)
            port_at(number+1)
            return number
        except OSError:
            continue
    raise RuntimeError("未找到成对的空闲模拟器端口。")


def stop(proc):
    if proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=14)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=6)


def prepare_temporary_sdk(source, target, arch):
    # Keep installed components and license choices intact. sdkmanager gets
    # no affirmative input, so a license missing on this machine is a stop.
    for rel in ("cmdline-tools/latest", "platform-tools", "licenses"):
        if not (source / rel).is_dir():
            raise RuntimeError("未找到已有的开发组件 "+rel)
        shutil.copytree(source / rel, target / rel)
    print("正在临时下载 Android Emulator 和 API 36 镜像，退出后清理。",flush=True)
    env=dict(os.environ, ANDROID_HOME=str(target), ANDROID_SDK_ROOT=str(target))
    manager=target/"cmdline-tools/latest/bin/sdkmanager"
    packages=["emulator",f"system-images;android-36;google_apis;{arch}"]
    result=subprocess.run([manager,"--sdk_root="+str(target),"--channel=0",*packages],
                          stdin=subprocess.DEVNULL,env=env,timeout=1800)
    if result.returncode:
        raise RuntimeError("无法准备临时模拟器，请检查网络、SDK 及已有许可。")


def main():
    parser = argparse.ArgumentParser(description="拾语双开演练，仅操作两台新建的临时测试模拟器")
    parser.add_argument("--verify", action="store_true", help="使用虚构测试数据自动验收并退出")
    parser.add_argument("--sdk", default=os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT"))
    parser.add_argument("--temporary-sdk",action="store_true", help="缺少模拟器或系统镜像时，仅下载到临时目录")
    args = parser.parse_args()
    if not args.sdk:
        raise RuntimeError("请指定 --sdk 或 ANDROID_HOME。")
    sdk = Path(args.sdk).expanduser().resolve()
    if sys.platform not in ("darwin", "linux"):
        raise RuntimeError("这个双开验证脚本适用于 macOS 和 Linux。")
    if not (Path.home()/".android/adbkey").is_file() or not (Path.home()/".emulator_console_auth_token").is_file():
        raise RuntimeError("需要已有的安卓开发环境。本脚本不会新建 ADB 或模拟器认证资料。")
    check_apk()
    arch = "arm64-v8a" if platform.machine().lower() in {"arm64", "aarch64"} else "x86_64"
    # Launch the actual binary, so cleanup owns the renderer host even if
    # the console receives Ctrl+C. The npm wrapper is a separate process.
    binary = "Electron.app/Contents/MacOS/Electron" if sys.platform=="darwin" else "electron"
    electron = ROOT / "studio/desktop/node_modules/electron/dist" / binary
    if not electron.is_file():
        raise RuntimeError("缺少桌面端开发依赖，请先检查 studio/desktop。")
    image = Path("system-images/android-36/google_apis") / arch / "system.img"
    if not (sdk/"emulator/emulator").is_file() or not (sdk/image).is_file():
        if not args.temporary_sdk:
            raise RuntimeError("缺少模拟器或 API 36 镜像。可指定完整 --sdk 或使用 --temporary-sdk 临时下载。")
        with tempfile.TemporaryDirectory(prefix="shiyu-sdk-") as temp:
            target=Path(temp)
            prepare_temporary_sdk(sdk,target,arch)
            run(args,target,arch,electron)
    else:
        run(args,sdk,arch,electron)


def run(args,sdk,arch,electron):
    manager = sdk / "cmdline-tools/latest/bin/avdmanager"
    adb = sdk / "platform-tools/adb"
    emulator = sdk / "emulator/emulator"
    img = sdk / "system-images/android-36/google_apis" / arch / "system.img"
    missing = [str(f) for f in (manager, adb, emulator, img, electron) if not f.is_file()]
    if missing:
        raise RuntimeError("缺少运行组件，请先检查环境。\n" + "\n".join(missing))
    group=uuid.uuid4().hex[:8]
    port=port_at()
    names={r:f"ShiyuDual_{r}_{group}" for r in "AB"}
    with tempfile.TemporaryDirectory(prefix="shiyu-android-") as temp, contextlib.ExitStack() as stack:
        work = Path(temp)
        avds = work / "avds"
        avds.mkdir()
        env = dict(os.environ, ANDROID_HOME=str(sdk), ANDROID_SDK_ROOT=str(sdk), ANDROID_AVD_HOME=str(avds))
        for key in ["ANDROID_SERIAL","ADB_SERVER_SOCKET","ANDROID_ADB_SERVER_PORT","ADB_VENDOR_KEYS",
                    "SHIYU_VERIFY_PROOF","ELECTRON_RUN_AS_NODE","NODE_OPTIONS"]:
            env.pop(key,None)
        env["PATH"]=str(sdk/"platform-tools")+os.pathsep+env.get("PATH","")
        for name in names.values():
            avd = avds / (name+".avd")
            result=subprocess.run([manager,"create","avd","-n",name,"-p",avd,"-k",
                                  f"system-images;android-36;google_apis;{arch}","-d","pixel_5"],
                                  text=True,input="no\n",env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=90)
            if result.returncode!=0 or not (avd/"config.ini").is_file() or not (avds/(name+".ini")).is_file():
                raise RuntimeError("创建虚拟设备失败。"+result.stdout[-440:])
            # Set density before boot so Android does not recreate the
            # foreground activity during a late configuration change.
            config=avd/"config.ini"
            screen={"hw.lcd.density":"280","hw.lcd.width":"720","hw.lcd.height":"1440"}
            lines=[line for line in config.read_text().splitlines() if line.partition("=")[0].strip() not in screen]
            config.write_text("\n".join(lines+[k+"="+v for k,v in screen.items()])+"\n")
        # A foreground adb process gives us a handle to exactly our server.
        def spawn(cmd, label, custom):
            log=stack.enter_context((work/(label+".log")).open("wb"))
            p=subprocess.Popen(cmd,env=custom,stdout=log,stderr=subprocess.STDOUT,cwd=ROOT)
            stack.callback(stop,p)
            return p

        server=spawn([adb,"-P",str(port),"server","nodaemon"],"server",env)
        for _ in range(60):
            if server.poll() is not None:
                raise RuntimeError("本次独立 ADB 服务未能启动。")
            try:
                with socket.create_connection(("127.0.0.1",port),timeout=.25):
                    break
            except OSError:
                time.sleep(.1)
        else:
            raise RuntimeError("独立 ADB 服务未就绪。")
        device_env=dict(env,ANDROID_ADB_SERVER_PORT=str(port),ADB_SERVER_SOCKET=f"tcp:127.0.0.1:{port}")
        processes={}
        serials={}
        ports={port}
        for lane,name in names.items():
            num=available_pair(ports)
            ports.update([num,num+1])
            serials[lane]="emulator-"+str(num)
            processes[lane]=spawn([emulator,"-avd",name,"-port",str(num),"-no-window","-no-snapshot",
                "-no-audio","-no-boot-anim","-gpu","auto","-memory","2048","-cores","2",
                "-skin","720x1440","-no-sim",
                "-camera-front","none","-camera-back","none"],lane,device_env)
        print("已启动两台独立安卓模拟器",*serials.values(),flush=True)

        def device(lane,*command,allow_wait=False,timeout=10):
            if server.poll() is not None or processes[lane].poll() is not None:
                tail=(work/(lane+".log")).read_text(errors="replace")[-550:]
                raise RuntimeError("模拟器或私有服务提前退出。"+tail)
            result=subprocess.run([adb,"-P",str(port),"-s",serials[lane],*command],env=env,
                                  stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,errors="replace",timeout=timeout)
            if not allow_wait and result.returncode:
                raise RuntimeError("专用模拟器没有完成操作。"+result.stdout[-180:])
            return result.stdout.strip()
        def identity(lane):
            if device(lane,"shell","getprop","ro.boot.qemu.avd_name")!=names[lane]:
                raise RuntimeError("模拟器名称不匹配，已中止。")
        boot=time.monotonic()
        pending=set(names)
        while pending and time.monotonic()-boot<185:
            for lane in sorted(pending):
                if device(lane,"shell","getprop","sys.boot_completed",allow_wait=True)!="1":
                    continue
                identity(lane)
                pending.remove(lane)
                print("实例",lane,"已启动并核实身份，耗时",round(time.monotonic()-boot,1),"秒",flush=True)
            if pending:
                time.sleep(1)
        if pending:
            raise RuntimeError("本次测试设备未在规定时间内开机。")
        for lane in names:
            identity(lane)
            device(lane,"shell","cmd","connectivity","airplane-mode","enable")
            result=device(lane,"install",str(APK),timeout=45)
            if "Success" not in result:
                raise RuntimeError("测试 APK 未安装成功。")
            identity(lane)
            # Only the permission to POST our own fixture's notifications,
            # exclusively on these two disposable, identity-checked AVDs.
            device(lane,"shell","pm","grant",PACKAGE,"android.permission.POST_NOTIFICATIONS")
            started=device(lane,"shell","am","start","-W","-n",PACKAGE+"/.InboxActivity","--es","route",lane,timeout=30)
            if "Status: ok" not in started:
                raise RuntimeError("未能启动虚构信箱。")
        # am start -W only means the first frame was drawn. On cold boot the
        # system may still be replacing the foreground window or its surface.
        stable=0
        end=time.monotonic()+45
        while stable<3 and time.monotonic()<end:
            ready=True
            for lane in names:
                identity(lane)
                windows=device(lane,"shell","dumpsys","window","displays")
                focus=[s for s in windows.splitlines() if "mCurrentFocus=" in s]
                if len(focus)!=1 or (" "+PACKAGE+"/") not in focus[0] or ".InboxActivity" not in focus[0]:
                    ready=False
            stable=stable+1 if ready else 0
            if stable<3:
                time.sleep(.7)
        if stable<3:
            raise RuntimeError("两台演练设备未能稳定显示自建信箱，未开始处理。")
        print("两台安卓虚构信箱就绪，未登录任何平台。",flush=True)
        env["SHIYU_TEST_DEVICES"]=json.dumps(dict(sdk=str(sdk),port=port,group=group,serials=serials))
        proof=work/"verified.txt"
        if args.verify:
            env["SHIYU_VERIFY_PROOF"]=str(proof)
        task=[electron,ROOT/"studio/desktop/test/dual-window.mjs","--two-avds"] if args.verify else [electron,HERE/"open.mjs"]
        client=subprocess.Popen(task,env=env,cwd=ROOT)
        stack.callback(stop,client)
        while client.poll() is None:
            if server.poll() is not None or any(p.poll() is not None for p in processes.values()):
                raise RuntimeError("测试设备异常退出，演练已停止。")
            time.sleep(.5)
        if client.returncode:
            raise RuntimeError("双开演练退出异常。")
        if args.verify and (not proof.is_file() or proof.read_text()!=group):
            raise RuntimeError("本次没有完成所有双开检查。")
    print("本次私有 ADB 和两个模拟器均已退出，临时虚拟设备已清理。",flush=True)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
    except (OSError,RuntimeError,subprocess.SubprocessError) as exc:
        print("未完成",exc,file=sys.stderr)
        sys.exit(1)
