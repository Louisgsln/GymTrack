#!/usr/bin/env bash
set -euo pipefail

maestro="$1"
device="$2"
output="$RUNNER_TEMP/gymtrack-ui"
export MAESTRO_CLI_NO_ANALYTICS=1
mkdir -p screenshots "$output"

status=0
"$maestro" --device "$device" test .maestro/mobile.yaml --test-output-dir "$output" || status=$?
for screen in welcome login register onboarding onboarding-review today diary train progress profile today-slate active-workout; do
  file=$(find "$output" -name "$screen.png" -print -quit)
  if [[ -n "$file" ]]; then
    cp "$file" "screenshots/$screen.png"
  elif [[ "$status" == 0 ]]; then
    echo "Missing native screenshot: $screen" >&2
    exit 1
  fi
done
if [[ "$status" != 0 ]]; then
  find "$output" -name '*.log' -type f -exec tail -60 {} \;
fi
exit "$status"
