#!/usr/bin/env bash
set -euo pipefail

app="$1"
device=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; print(next(d["udid"] for os,devices in reversed(list(json.load(sys.stdin)["devices"].items())) if ".iOS-" in os for d in devices if "iPhone" in d["name"]))')
xcrun simctl boot "$device"
maestro_dir="$RUNNER_TEMP/gymtrack-maestro"
mkdir -p "$maestro_dir" screenshots
curl -fsSL --retry 3 https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.13.0/maestro.zip -o "$maestro_dir/maestro.zip"
echo "ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff  $maestro_dir/maestro.zip" | shasum -a 256 -c -
unzip -q "$maestro_dir/maestro.zip" -d "$maestro_dir"
xcrun simctl bootstatus "$device" -b
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" app.gymtrack.mobile -AppleLanguages '(fr)' -AppleLocale fr_FR
export MAESTRO_CLI_NO_ANALYTICS=1
if ! "$maestro_dir/maestro/bin/maestro" --device "$device" test .maestro/tabs.yaml --test-output-dir "$RUNNER_TEMP/gymtrack-ui"; then
  xcrun simctl io "$device" screenshot screenshots/verification.png
  # The diagnostic entry runs only inside this clean CI simulator and never enters a distributed bundle.
  xcrun simctl terminate "$device" app.gymtrack.mobile || true
  npx expo export:embed --platform ios --entry-file tests/native/startup-probe.tsx --bundle-output "$app/main.jsbundle" --assets-dest "$app" --dev false --minify true
  xcrun simctl install "$device" "$app"
  xcrun simctl launch "$device" app.gymtrack.mobile
  data=$(xcrun simctl get_app_container "$device" app.gymtrack.mobile data)
  for attempt in {1..30}; do
    if test -f "$data/Documents/gymtrack-startup-probe.txt"; then
      cat "$data/Documents/gymtrack-startup-probe.txt"
      break
    fi
    sleep 1
  done
  db="$data/Documents/SQLite/gymtrack.db"
  if test -f "$db"; then sqlite3 "$db" '.tables'; fi
  exit 1
fi
for screen in today diary train progress profile; do
  file=$(find "$RUNNER_TEMP/gymtrack-ui" -name "$screen.png" -print -quit)
  test -n "$file"
  cp "$file" "screenshots/$screen.png"
done
