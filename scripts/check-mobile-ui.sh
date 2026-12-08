#!/usr/bin/env bash
set -euo pipefail

maestro="$1"
device="$2"
platform="$3"
output="$RUNNER_TEMP/gymtrack-ui"
export MAESTRO_CLI_NO_ANALYTICS=1
mkdir -p screenshots

run_flow() {
  local flow="$1"
  if ! "$maestro" --device "$device" test ".maestro/$flow.yaml" --test-output-dir "$output/$flow"; then
    for screen in welcome login register recovery today diary train progress profile; do
      file=$(find "$output/$flow" -name "$screen.png" -print -quit)
      if [[ -n "$file" ]]; then cp "$file" "screenshots/$screen.png"; fi
    done
    find "$output/$flow" -name '*.log' -type f -exec tail -60 {} \;
    return 1
  fi
}

capture() {
  if [[ "$platform" == ios ]]; then
    xcrun simctl io "$device" screenshot "screenshots/$1.png"
  else
    adb -s "$device" exec-out screencap -p > "screenshots/$1.png"
  fi
  test -s "screenshots/$1.png"
}

copy_screens() {
  local flow="$1"
  shift
  for screen in "$@"; do
    file=$(find "$output/$flow" -name "$screen.png" -print -quit)
    test -n "$file"
    cp "$file" "screenshots/$screen.png"
  done
}

run_flow welcome
copy_screens welcome welcome login register recovery
run_flow tabs
copy_screens tabs today diary train progress profile
run_flow restart
capture today-slate
run_flow resume
capture active-workout
