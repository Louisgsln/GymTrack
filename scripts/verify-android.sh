#!/usr/bin/env bash
set -euo pipefail

apk=$(find apk -name '*.apk' -print -quit)
adb install -r "$apk"
adb shell cmd locale set-app-locales app.gymtrack.mobile --user 0 --locales fr-FR
adb shell am start -n app.gymtrack.mobile/.MainActivity
export MAESTRO_CLI_NO_ANALYTICS=1
mkdir -p screenshots
maestro="$RUNNER_TEMP/gymtrack-maestro/maestro/bin/maestro"
if ! "$maestro" test .maestro/tabs.yaml --test-output-dir "$RUNNER_TEMP/gymtrack-ui"; then
  "$maestro" hierarchy || true
  adb exec-out screencap -p > screenshots/verification.png
  adb logcat -d -s ReactNativeJS AndroidRuntime | tail -100
  exit 1
fi
for screen in today diary train progress profile today-slate active-workout; do
  file=$(find "$RUNNER_TEMP/gymtrack-ui" -name "$screen.png" -print -quit)
  test -n "$file"
  cp "$file" "screenshots/$screen.png"
done
