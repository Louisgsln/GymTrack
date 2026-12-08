#!/usr/bin/env bash
set -euo pipefail

destination="$1"
mkdir -p "$destination"
curl -fsSL --retry 3 https://github.com/mobile-dev-inc/Maestro/releases/download/cli-2.13.0/maestro.zip -o "$destination/maestro.zip"
echo "ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff  $destination/maestro.zip" | shasum -a 256 -c -
unzip -q "$destination/maestro.zip" -d "$destination"
