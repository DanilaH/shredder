"""Verify an actual APK, not assumptions about its Gradle source configuration."""
import hashlib
import os
from pathlib import Path
import re
import struct
from subprocess import check_output
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
TOOLS = Path(os.environ["ANDROID_HOME"]) / "build-tools" / "36.0.0"
WEB = ROOT.parent / "web"
APP = "com.danilah.shredder"
VARIANTS = {
    "debug": (".debug", " · Тест"),
    "releaseCheck": (".check", " · Проверка"),
    "release": ("", ""),
}


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def output(tool, *args):
    return check_output([str(TOOLS / tool), *map(str, args)], text=True)


def check_elf(name, data):
    # For any future native runtime, don't confuse zip offsets with ELF LOAD alignment.
    require(data[:4] == b"\x7fELF" and data[5] == 1, f"Invalid native library: {name}")
    if data[4] == 2:
        start = struct.unpack_from("<Q", data, 32)[0]
        size, count = struct.unpack_from("<HH", data, 54)
        align_offset, value = 48, "<Q"
    else:
        start = struct.unpack_from("<I", data, 28)[0]
        size, count = struct.unpack_from("<HH", data, 42)
        align_offset, value = 28, "<I"
    for index in range(count):
        at = start + index * size
        if struct.unpack_from("<I", data, at)[0] == 1:
            require(struct.unpack_from(value, data, at + align_offset)[0] >= 16384,
                    f"Non-16KB PT_LOAD alignment: {name}")


def dex_literals(data):
    """Exact DEX string table, not a substring search in arbitrary code bytes."""
    require(data.startswith(b"dex\n") and len(data) >= 0x70, "Invalid DEX header")
    size, off = struct.unpack_from("<II", data, 0x38)
    require(off + size * 4 <= len(data), "Invalid DEX string IDs")
    for i in range(size):
        cursor = struct.unpack_from("<I", data, off + i * 4)[0]
        # Skip the unsigned LEB128 UTF-16 length, then the exact MUTF-8 bytes.
        for _ in range(5):
            require(cursor < len(data), "Invalid DEX string offset")
            high = data[cursor] & 0x80
            cursor += 1
            if not high:
                break
        else:
            require(False, "Invalid DEX string length")
        end = data.find(b"\x00", cursor)
        require(end != -1, "Unterminated DEX string")
        yield bytes(data[cursor:end])


KINDS = ("banner", "rewarded", "interstitial")
REAL_UNIT = re.compile(rb"R-M-[1-9][0-9]*-[1-9][0-9]*")


def verify_ad_units(variant, literals, env):
    if variant != "release":
        require(all(f"demo-{kind}-yandex".encode() in literals for kind in KINDS),
                "Missing a demo ad unit")
        require(not any(REAL_UNIT.fullmatch(s) for s in literals), "Real-looking ad unit in test APK")
        return
    units = {kind: env.get(f"YANDEX_{kind.upper()}_ID", "").encode() for kind in KINDS}
    require(units["banner"] and units["rewarded"], "Missing required production ad unit")
    enabled = {kind: unit for kind, unit in units.items() if unit}
    require(all(REAL_UNIT.fullmatch(unit) for unit in enabled.values()) and
            len(set(enabled.values())) == len(enabled), "Invalid or duplicate production ad unit")
    for kind, unit in enabled.items():
        require(unit in literals, f"Missing exact production {kind} placement")
    unconfigured = {s for s in literals if REAL_UNIT.fullmatch(s)} - set(enabled.values())
    require(not unconfigured, "Unexpected configured-looking ad unit in release APK")


def verify(variant):
    suffix, label = VARIANTS[variant]
    apk = ROOT / "app/build/outputs/apk" / variant / f"app-{variant}.apk"
    require(apk.is_file(), f"Missing {apk.name}")
    badge = output("aapt", "dump", "badging", apk)
    require(f"package: name='{APP}{suffix}'" in badge, "Wrong application ID")
    require(f"application-label:'Рубли в шредер{label}'" in badge, "Wrong launcher label")
    require(f"launchable-activity: name='{APP}.MainActivity'" in badge, "Missing launcher")
    require("sdkVersion:'24'" in badge and "targetSdkVersion:'36'" in badge, "Unexpected SDKs")
    require(("application-debuggable" in badge) == (variant == "debug"), "Debug flag mismatch")
    require("versionCode='" + os.getenv("SHREDDER_VERSION_CODE", "10001") + "'" in badge,
            "Version code mismatch")
    permissions = set(re.findall(r"uses-permission\S*:\s+name='([^']+)'", badge))
    allowed = {"android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE",
               APP + suffix + ".DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
               "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE"}
    require(not (permissions - allowed), f"Review new permissions: {permissions - allowed}")
    manifest = output("aapt", "dump", "xmltree", apk, "AndroidManifest.xml")
    for provider in ["YandexAdsInitializeProvider", "PreloadInfoContentProvider"]:
        require(provider not in manifest, f"Unexpected provider: {provider}")
    cert = output("apksigner", "verify", "--verbose", "--print-certs", apk)
    fingerprint = re.search(r"Signer #1 certificate SHA-256 digest: (\w+)", cert)
    require(fingerprint and "Number of signers: 1" in cert, "Single signing certificate required")
    fingerprint = fingerprint[1].lower()
    if variant == "release":
        require(fingerprint == os.environ["ANDROID_RELEASE_CERT_SHA256"].replace(":", "").lower(),
                "Unexpected production signer")
        require("CN=Android Debug" not in cert, "Debug certificate in production")
    else:
        require("CN=Android Debug" in cert, "Non-test certificate used for test APK")
    output("zipalign", "-c", "-P", 16, "4", apk)
    with ZipFile(apk) as z:
        libs = [name for name in z.namelist() if name.endswith(".so")]
        for name in libs:
            check_elf(name, z.read(name))
        files = sorted(p for p in WEB.rglob("*") if p.is_file() and not p.name.startswith("."))
        package_files = set(z.namelist())
        for path in files:
            asset = "assets/" + path.relative_to(WEB).as_posix()
            require(asset in package_files and z.read(asset) == path.read_bytes(),
                    f"Web asset absent or stale: {asset}")
        html = z.read("assets/index.html").decode()
        sources = re.findall(r'<(?:script|link)[^>]+(?:src|href)="([^"]+)"', html)
        require("native.js" in sources and "game.js" in sources, "Missing bridge or game entry")
        for src in sources:
            require("assets/" + src in package_files, f"Unresolved entry asset: {src}")
        literals = {value for name in z.namelist() if name.endswith(".dex")
                    for value in dex_literals(z.read(name))}
        verify_ad_units(variant, literals, os.environ)
    print(f"{variant}: {APP}{suffix}, {len(files)} web files, {len(libs)} native libraries")
    print(f"APK SHA-256: {hashlib.sha256(apk.read_bytes()).hexdigest()}")
    print(f"certificate SHA-256: {fingerprint}")
    return fingerprint


if __name__ == "__main__":
    variants = sys.argv[1:] or ["debug", "releaseCheck"]
    signers = {v: verify(v) for v in variants}
    if "debug" in signers and "releaseCheck" in signers:
        require(signers["debug"] == signers["releaseCheck"], "Mismatched debug/check signer")
