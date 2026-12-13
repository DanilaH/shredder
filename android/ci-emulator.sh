#!/usr/bin/env bash
# A clean, unprivileged guest on a hosted Linux KVM runner. No accounts or live ad IDs.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Missing SDK}"
: "${RUNNER_TEMP:?Use a disposable CI runner}"
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_OS:-}" == Linux ]] || exit 2
[[ -r /dev/kvm && -w /dev/kvm ]] || { echo 'KVM is required for this CI job'; exit 2; }
command -v adb sdkmanager avdmanager python3 timeout
python3 -B -m unittest -q test_check_minified.py
export ANDROID_SERIAL=emulator-5554
export ANDROID_AVD_HOME="$RUNNER_TEMP/shredder-avds"
mkdir -p "$ANDROID_AVD_HOME" build/smoke
emu="$ANDROID_HOME/emulator/emulator"
image='system-images;android-35;default;x86_64'
if [[ ! -x "$emu" || ! -f "$ANDROID_HOME/emulator/package.xml" ]]; then sdkmanager --sdk_root="$ANDROID_HOME" 'emulator'; fi
if [[ ! -f "$ANDROID_HOME/system-images/android-35/default/x86_64/system.img" ]]; then
    sdkmanager --sdk_root="$ANDROID_HOME" "$image"
fi
df -h "$ANDROID_HOME" "$RUNNER_TEMP"
"$emu" -version
"$emu" -accel-check
echo no | avdmanager create avd --name shredtest --package "$image"
"$emu" -list-avds | grep -Fx shredtest
python3 - <<'PY'
import os
from pathlib import Path
ini = Path(os.environ["ANDROID_AVD_HOME"]) / "shredtest.avd/config.ini"
values = dict(line.split("=", 1) for line in ini.read_text().splitlines()
              if "=" in line and not line.startswith("#"))
values = {key.strip(): value.strip() for key, value in values.items()}
values.update({"hw.lcd.width":"720", "hw.lcd.height":"1440", "hw.lcd.density":"320",
               "hw.cpu.ncore":"2", "hw.ramSize":"3072", "disk.dataPartition.size":"2048M",
               "hw.keyboard":"yes", "hw.gpu.enabled":"yes", "showDeviceFrame":"no",
               "hw.camera.front":"none", "hw.camera.back":"none", "hw.audioInput":"no"})
ini.write_text("".join(f"{key}={value}\n" for key, value in values.items()))
PY

log="$RUNNER_TEMP/shredder-emulator.log"
cleanup() {
    result=$?
    trap - EXIT
    set +e
    # Never archive raw guest property dumps, adb keys, SDK tokens or gRPC credentials.
    grep -Ei 'warning|error|failed|fatal|kvm|accelerat|boot completed|^panic' "$log" \
        | grep -Eiv 'token|password|adb.*key|secret|bearer' | tail -100 > build/smoke/emulator.log
    tail -35 build/smoke/emulator.log
    if (( result != 0 )); then
        timeout 10 adb logcat -d -b crash -t 100 > build/smoke/crash.log
        timeout 10 adb logcat -d -t 2000 AndroidRuntime:E chromium:E TestRunner:E ActivityTaskManager:W '*:S' \
            > build/smoke/runtime.log
        tail -45 build/smoke/crash.log
        tail -45 build/smoke/runtime.log
        timeout 10 adb exec-out screencap -p > build/smoke/failure.png
    fi
    timeout 10 adb emu kill || true
    exit "$result"
}
trap cleanup EXIT
args=(-avd shredtest -port 5554 -accel on -no-window -no-audio -no-snapshot -no-boot-anim)
help=$("$emu" -help 2>&1 || true)
gpu_help=$("$emu" -help-gpu 2>&1 || true)
if grep -q -- '-no-metrics' <<<"$help"; then args+=(-no-metrics); fi
if grep -Eq '^[[:space:]]+swiftshader[[:space:]]' <<<"$gpu_help"; then
    args+=(-gpu swiftshader)
elif grep -Eq '^[[:space:]]+software[[:space:]]' <<<"$gpu_help"; then
    args+=(-gpu software)
else
    args+=(-gpu auto)
fi
printf 'Emulator args: %s\n' "${args[*]}"
adb start-server
"$emu" "${args[@]}" > "$log" 2>&1 &
pid=$!
deadline=$((SECONDS+240))
while (( SECONDS < deadline )); do
    if ! kill -0 "$pid" 2>/dev/null; then
        echo 'Emulator exited before Android completed boot.'
        exit 1
    fi
    state=$(timeout 5 adb get-state 2>/dev/null || true)
    boot=$(timeout 5 adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)
    printf 'API 35: elapsed=%ss adb=%s boot=%s\n' "$SECONDS" "$state" "$boot"
    if [[ "$state" == device && "$boot" == 1 ]]; then break; fi
    sleep 4
done
[[ "${boot:-}" == 1 ]] || { echo 'Android failed to boot in 240s'; exit 1; }
[[ "$(adb shell getprop ro.product.cpu.abi | tr -d '\r')" == x86_64 ]]
[[ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" == 35 ]]
adb shell wm dismiss-keyguard
adb shell svc power stayon true
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
result=0
timeout 220 python3 check_minified.py || result=1
timeout 280 bash emulator-smoke.sh || result=1
exit "$result"
