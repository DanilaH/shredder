#!/usr/bin/env bash
# Private, manual build only. Never executed by pull-request CI or store automation.
set -euo pipefail
set +x
umask 077
cd "$(dirname "$0")"
if [ -z "${ANDROID_RELEASE_KEYSTORE_PATH:-}" ]; then
    : "${ANDROID_RELEASE_KEYSTORE_BASE64:?Signing key missing}"
    dir="$(mktemp -d)"
    trap 'rm -f "$dir/release.keystore"; rmdir "$dir"' EXIT
    export ANDROID_RELEASE_KEYSTORE_PATH="$dir/release.keystore"
    printf '%s' "$ANDROID_RELEASE_KEYSTORE_BASE64" | base64 --decode > "$ANDROID_RELEASE_KEYSTORE_PATH"
fi
unset ANDROID_RELEASE_KEYSTORE_BASE64
gradle --no-daemon --console=plain :app:verifyProduction :app:testDebugUnitTest :app:assembleRelease
python3 verify_apk.py release
