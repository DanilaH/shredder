#!/usr/bin/env bash
# Run from anywhere: bash android/verify.sh. No release secrets are required.
set -euo pipefail
cd "$(dirname "$0")"
command -v gradle >/dev/null || { echo 'Install Gradle 8.14.3 first' >&2; exit 1; }
node --test ../test/native.test.js
gradle --no-daemon --console=plain :app:testDebugUnitTest :app:lintDebug :app:assembleDebug \
    :app:assembleDebugAndroidTest :app:assembleReleaseCheck
python3 verify_apk.py debug releaseCheck
