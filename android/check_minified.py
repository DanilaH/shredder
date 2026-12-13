"""Launch the actual minified test artifact on a fresh AOSP emulator.

No package data is cleared. The only permitted tap is Android's negative
button in this package's first-run privacy dialog, after inspecting the
current foreground package, resource ID, exact label and bounds.
"""
from hashlib import sha256
from pathlib import Path
import json
import os
import re
import subprocess
import time
from xml.etree import ElementTree as ET

PACKAGE = "com.danilah.shredder.check"
BASE = Path(__file__).resolve().parent
APK = BASE / "app/build/outputs/apk/releaseCheck/app-releaseCheck.apk"
OUT = BASE / "build/smoke"
SERIAL = os.getenv("ANDROID_SERIAL", "")
GUEST_XML = "/data/local/tmp/shredder-check.xml"


def adb(*args, timeout=30, text=True):
    return subprocess.check_output(["adb", "-s", SERIAL, *map(str, args)],
                                   timeout=timeout, text=text)


def refusal(nodes):
    matches = [node for node in nodes
               if node.get("package") == PACKAGE
               and node.get("resource-id") == "android:id/button2"
               and node.get("text", "").strip().casefold() == "без сервисов"
               and node.get("clickable") == "true" and node.get("enabled") == "true"]
    if len(matches) != 1:
        return None
    bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", matches[0].get("bounds", ""))
    if not bounds:
        return None
    l, t, r, b = map(int, bounds.groups())
    return ((l+r)//2, (t+b)//2) if l < r and t < b else None


def focused():
    windows = adb("shell", "dumpsys", "window")
    if any("mCurrentFocus=" in line and PACKAGE + "/" in line for line in windows.splitlines()):
        return True
    # Some system dialog windows use the dialog title in place of the Activity.
    # Also require an exact node from the active window, as enforced in wait_for.
    top = adb("shell", "dumpsys", "activity", "activities")
    return any(("topResumedActivity" in line or "mResumedActivity" in line) and PACKAGE + "/" in line
               for line in top.splitlines())


def tree():
    report = adb("shell", "uiautomator", "dump", GUEST_XML, timeout=15)
    if "dumped to" not in report:
        return []
    raw = adb("exec-out", "cat", GUEST_XML, text=False)
    return [n for n in ET.fromstring(raw).iter("node") if n.get("package") == PACKAGE]


def wait_for(check, description):
    deadline = time.monotonic() + 55
    while time.monotonic() < deadline:
        try:
            value = check(tree())
            if value and focused():
                return value
        except (ET.ParseError, subprocess.TimeoutExpired, subprocess.CalledProcessError):
            pass
        time.sleep(1)
    raise RuntimeError("No verified " + description + " in " + PACKAGE)


def capture(name):
    png = adb("exec-out", "screencap", "-p", text=False)
    if not png.startswith(b"\x89PNG") or len(png) < 5000:
        raise RuntimeError("Missing or invalid " + name)
    (OUT / name).write_bytes(png)


def game(nodes):
    dialog = any(n.get("resource-id") in ("android:id/button1", "android:id/button2")
                 for n in nodes)
    return not dialog and any(n.get("class") == "android.webkit.WebView" or
                              n.get("content-desc") in ("Настройки", "Лоток находок") or
                              n.get("text") in ("Улучшения", "Альбом") for n in nodes)


def main():
    if not re.fullmatch(r"emulator-\d+", SERIAL) or not any(
            adb("shell", "getprop", key).strip() == "1" for key in ("ro.boot.qemu", "ro.kernel.qemu")):
        raise SystemExit("A disposable emulator is required")
    if f"package:{PACKAGE}" in adb("shell", "pm", "list", "packages", PACKAGE).splitlines():
        raise SystemExit("Use a fresh disposable emulator; refusing to overwrite a test installation")
    OUT.mkdir(parents=True, exist_ok=True)
    print("Testing releaseCheck", sha256(APK.read_bytes()).hexdigest(), flush=True)
    print(adb("install", "-t", str(APK), timeout=120), flush=True)
    try:
        print(adb("shell", "am", "start", "-W", "-n",
                  PACKAGE + "/com.danilah.shredder.MainActivity", timeout=60), flush=True)
        # The native choice appears only after the local game reports ready().
        wait_for(refusal, "first-run offline choice")
        capture("android-35-check-privacy.png")
        x, y = wait_for(refusal, "offline choice")
        adb("shell", "input", "tap", x, y)
        wait_for(game, "game WebView after refusal")
        capture("android-35-check.png")
        result = {"package": PACKAGE, "apk_sha256": sha256(APK.read_bytes()).hexdigest(),
                  "sdk": adb("shell", "getprop", "ro.build.version.sdk").strip(),
                  "choice": "Без сервисов", "foreground_game": True}
        (OUT / "releaseCheck.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
        print(result, flush=True)
    finally:
        adb("shell", "am", "force-stop", PACKAGE)


if __name__ == "__main__":
    main()
