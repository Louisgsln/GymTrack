#!/usr/bin/env bash
set -euo pipefail

apk=$(find apk -name '*.apk' -print -quit)
adb install -r "$apk"
adb shell cmd locale set-app-locales app.gymtrack.mobile --user 0 --locales fr-FR
adb shell am start -n app.gymtrack.mobile/.MainActivity
export MAESTRO_CLI_NO_ANALYTICS=1
mkdir -p screenshots
maestro="$RUNNER_TEMP/gymtrack-maestro/maestro/bin/maestro"
if ! bash scripts/check-mobile-ui.sh "$maestro" "$(adb get-serialno)" android; then
  "$maestro" hierarchy || true
  adb exec-out screencap -p > screenshots/verification.png
  adb logcat -d -s ReactNativeJS AndroidRuntime | tail -100
  exit 1
fi
