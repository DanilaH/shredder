#!/usr/bin/env bash
# Run only on a disposable API 35 emulator. Never on an attached personal phone.
set -euo pipefail
cd "$(dirname "$0")"
export ANDROID_SERIAL="${ANDROID_SERIAL:-emulator-5554}"
[[ "$ANDROID_SERIAL" =~ ^emulator-[0-9]+$ ]] || { echo "Emulator only" >&2; exit 2; }
[[ "$(adb shell getprop ro.boot.qemu | tr -d '\r')" == '1' ||
   "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == '1' ]] || exit 2
mkdir -p build/smoke
adb install -r -t app/build/outputs/apk/debug/app-debug.apk
adb install -r -t app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w com.danilah.shredder.debug.test/androidx.test.runner.AndroidJUnitRunner \
    | tee build/smoke/instrumentation.log
grep -Eq '^OK \([1-9][0-9]* tests?\)' build/smoke/instrumentation.log
adb shell am start -W -n com.danilah.shredder.debug/com.danilah.shredder.MainActivity
sleep 3
adb exec-out screencap -p > build/smoke/android-35.png
