#!/bin/sh
set -eu
fixture=$(cd "$1" && pwd -P)
cd "$(dirname "$0")"
root=$(cd "${PI_ROAM_ROOT:-../plugins/pi-doable/node_modules/@earendil-works/pi-roam}" && pwd -P)
chrome=${CHROME_BIN:-$(node -p "require('playwright').chromium.executablePath()")}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
env -i PATH="$PATH" HOME="$tmp" ROAM_ROOT="$root" CHROME_BIN="$chrome" node live.mjs "$fixture"
