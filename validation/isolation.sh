#!/bin/sh
set -eu
cd "$(dirname "$0")"
root=$(cd "${PI_ROAM_ROOT:-../plugins/pi-doable/node_modules/@earendil-works/pi-roam}" && pwd -P)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/node_modules/@earendil-works"
ln -s "$root" "$tmp/node_modules/@earendil-works/pi-roam"
cp isolation.mjs "$tmp/"
cd "$tmp"
env -i PATH="$PATH" HOME="$tmp" node --import @earendil-works/pi-roam/v1/testing/register isolation.mjs "$@"
