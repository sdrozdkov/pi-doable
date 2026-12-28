#!/bin/sh
set -eu
fixture=$(cd "$1" && pwd -P)
cd "$(dirname "$0")"
root=$(cd "${PI_ROAM_ROOT:-../plugins/pi-doable/node_modules/@earendil-works/pi-roam}" && pwd -P)
chrome=${CHROME_BIN:-$(node -p "require('playwright').chromium.executablePath()")}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if [ "${CATALOG:-}" = 1 ]; then
  mkdir -p "$tmp/.docker/cli-plugins"
  for tool in docker-compose docker-buildx; do
    if [ -x "$HOME/.docker/cli-plugins/$tool" ]; then
      ln -s "$HOME/.docker/cli-plugins/$tool" "$tmp/.docker/cli-plugins/$tool"
    fi
  done
fi
env -i APPLY_ORDER_MATRIX="${APPLY_ORDER_MATRIX:-}" REDESIGN_EVIDENCE="${REDESIGN_EVIDENCE:-}" CAPTURE="${CAPTURE:-}" DISPOSABLE_GENERATION_HOME="$tmp" GENERATION="${GENERATION:-}" WEBSITE_SESSIONS="${WEBSITE_SESSIONS:-}" EDIT_BASELINE="${EDIT_BASELINE:-}" UPGRADE_SMOKE="${UPGRADE_SMOKE:-}" RESTORE_SMOKE="${RESTORE_SMOKE:-}" PUBLISH_FLOW="${PUBLISH_FLOW:-}" INTEGRATIONS="${INTEGRATIONS:-}" REVIEW_FLOW="${REVIEW_FLOW:-}" DRAFTS="${DRAFTS:-}" DESIGN_FLOW="${DESIGN_FLOW:-}" CATALOG="${CATALOG:-}" EVIDENCE="${EVIDENCE:-}" PATH="$PATH" HOME="$tmp" ROAM_ROOT="$root" CHROME_BIN="$chrome" node live.mjs "$fixture"
