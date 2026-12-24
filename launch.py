from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RUNTIME = ROOT / ".runtime"
NAME = "MuseDraftLab"
PKG = "local.muse.draftlab"
SCENARIO = ROOT / "android/src/main/assets/scenario.json"
WINDOWS = os.name == "nt"


def is_our_preview(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/scenario", timeout=1) as response:
            return json.load(response) == json.loads(SCENARIO.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False


def free_port(port=0):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", port))
        return sock.getsockname()[1]


def sdk_path():
    locations = [os.getenv("ANDROID_HOME"), os.getenv("ANDROID_SDK_ROOT"),
                 Path.home() / "Library/Android/sdk", "/opt/homebrew/share/android-commandlinetools",
                 Path.home() / "AppData/Local/Android/Sdk", Path.home() / "Android/Sdk"]
    for value in locations:
        if value and (Path(value) / "platform-tools").is_dir():
            return Path(value)
    raise RuntimeError("找不到 Android SDK，请设置 ANDROID_HOME。")


def create_avd(sdk, env):
    avds = RUNTIME / "avds"
    avds.mkdir(parents=True, exist_ok=True)
    env["ANDROID_AVD_HOME"] = str(avds)
    if (avds / (NAME + ".ini")).is_file():
        return
    arch = "arm64-v8a" if platform.machine().lower() in {"arm64", "aarch64"} else "x86_64"
    images = sorted((sdk / "system-images").glob("android-*/google_apis/" + arch + "/system.img"),
                    key=lambda p: int(p.parents[2].name.split("-")[-1]) if p.parents[2].name[8:].isdigit() else 0)
    images = [p for p in images if p.parents[2].name[8:].isdigit() and int(p.parents[2].name[8:]) >= 26]
    if not images:
        raise RuntimeError(f"请在 Android SDK Manager 安装 Google APIs {arch} 系统镜像（API 26 或更高）。")
    image = "system-images;" + ";".join(images[-1].relative_to(sdk / "system-images").parts[:-1])
    tool = "avdmanager.bat" if WINDOWS else "avdmanager"
    manager = shutil.which(tool) or next(iter(sorted((sdk / "cmdline-tools").glob("*/bin/" + tool))), None)
    if not manager:
        raise RuntimeError("请在 SDK Manager 安装 Android SDK Command-line Tools。")
    subprocess.run([manager, "create", "avd", "-n", NAME, "-p", avds / NAME, "-k", image,
                    "-d", "pixel_5"], input="no\n", text=True, env=env, check=True)


def emulator_port():
    for port in range(5556, 5682, 2):
        try:
            free_port(port)
            free_port(port + 1)
            return port
        except OSError:
            continue
    raise RuntimeError("没有空闲的模拟器端口。")


def main():
    parser = argparse.ArgumentParser(description="启动 Muse 双人草稿实验室")
    parser.add_argument("--port", type=int, default=18467)
    parser.add_argument("--serial", help="复用已启动的 MuseDraftLab 专用模拟器")
    parser.add_argument("--adb-port", type=int, default=5037)
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()
    port = args.port
    if is_our_preview(port):
        url = f"http://127.0.0.1:{port}/"
        print("现有原型", url)
        if not args.no_open:
            webbrowser.open(url)
        return
    try:
        port = free_port(port)
    except OSError:
        port = free_port()
    sdk = sdk_path()
    node = shutil.which("node")
    if not node:
        raise RuntimeError("请先安装 Node.js 22 或更新版本。")
    if not (ROOT / "node_modules/ws/package.json").is_file():
        npm = shutil.which("npm.cmd" if WINDOWS else "npm")
        if not npm:
            raise RuntimeError("找不到 npm。")
        subprocess.run([npm, "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], cwd=ROOT, check=True)
    RUNTIME.mkdir(exist_ok=True)
    adb = str(sdk / "platform-tools" / ("adb.exe" if WINDOWS else "adb"))
    env = dict(os.environ, ANDROID_HOME=str(sdk), ADB_PATH=adb)
    serial = args.serial
    adb_port = args.adb_port if serial else free_port()
    private_server = False
    emulator = server = None
    try:
        if not serial:
            create_avd(sdk, env)
            env.update(ANDROID_ADB_SERVER_PORT=str(adb_port), ADB_SERVER_SOCKET=f"tcp:127.0.0.1:{adb_port}")
            subprocess.run([adb, "-P", str(adb_port), "start-server"], check=True, env=env)
            private_server = True
            emu_port = emulator_port()
            serial = f"emulator-{emu_port}"
            binary = sdk / "emulator" / ("emulator.exe" if WINDOWS else "emulator")
            with (RUNTIME / "emulator.log").open("ab") as log:
                emulator = subprocess.Popen([binary, "-avd", NAME, "-port", str(emu_port), "-no-window",
                    "-no-audio", "-no-snapshot", "-no-boot-anim", "-gpu", "software", "-memory", "2048",
                    "-cores", "2", "-camera-back", "none", "-camera-front", "none"], env=env, stdout=log, stderr=log)
        if not serial.startswith("emulator-") or not serial[9:].isdigit():
            raise RuntimeError("只支持指定的实验模拟器。")
        def run_adb(*cmd, check=True):
            return subprocess.run([adb, "-P", str(adb_port), "-s", serial, *cmd], env=env,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8",
                                  errors="replace", timeout=15, check=check).stdout.strip()
        for _ in range(150):
            if emulator and emulator.poll() is not None:
                raise RuntimeError("模拟器启动失败，请查看 .runtime/emulator.log。")
            if run_adb("shell", "getprop", "sys.boot_completed", check=False) == "1":
                break
            time.sleep(1)
        else:
            raise RuntimeError("模拟器尚未启动完成。")
        if run_adb("shell", "getprop", "ro.boot.qemu.avd_name") != NAME:
            raise RuntimeError("该设备不是 MuseDraftLab 专用模拟器。")
        if emulator:
            run_adb("shell", "wm", "size", "720x1440")
            run_adb("shell", "wm", "density", "280")
        run_adb("install", "-r", str(ROOT / "dist/MuseDraftLab.apk"))
        ime = PKG + "/.DraftIme"
        for _ in range(12):
            if ime in run_adb("shell", "ime", "list", "-a", "-s"):
                break
            time.sleep(.25)
        run_adb("shell", "ime", "enable", "--user", "0", ime)
        run_adb("shell", "ime", "set", "--user", "0", ime)
        run_adb("shell", "am", "start", "-W", "-n", PKG + "/.ChatActivity")
        env.update(ANDROID_SERIAL=serial, LAB_ADB_PORT=str(adb_port), PORT=str(port))
        server = subprocess.Popen([node, "server.mjs"], env=env, cwd=ROOT)
        for _ in range(40):
            if server.poll() is not None:
                raise RuntimeError("本地服务启动失败。")
            if is_our_preview(port):
                break
            time.sleep(.25)
        else:
            raise RuntimeError("本地预览尚未就绪。")
        if not args.no_open:
            webbrowser.open(f"http://127.0.0.1:{port}/")
        print(f"验证命令所用环境 ANDROID_SERIAL={serial} LAB_ADB_PORT={adb_port} PORT={port}", flush=True)
        server.wait()
    finally:
        if server and server.poll() is None:
            server.terminate()
        if emulator and emulator.poll() is None:
            emulator.terminate()
            try:
                emulator.wait(timeout=10)
            except subprocess.TimeoutExpired:
                emulator.kill()
        if private_server:
            subprocess.run([adb, "-P", str(adb_port), "kill-server"], env=env, capture_output=True, timeout=8)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        print("启动失败：", error, file=sys.stderr)
        sys.exit(1)
