#!/bin/sh
# Build the extensions.gnome.org upload: build/boot-to-windows@masonflint.com.shell-extension.zip
set -eu
cd "$(dirname "$0")/.."
mkdir -p build
gnome-extensions pack extension \
    --extra-source=lib \
    --out-dir=build --force
zip=build/boot-to-windows@masonflint.com.shell-extension.zip
# Fail if anything else ended up in the zip.
extra=$(unzip -Z1 "$zip" | grep -Ev '^(metadata\.json|extension\.js|prefs\.js|lib/([a-zA-Z]+\.js)?)$' || true)
[ -z "$extra" ] || { echo "unexpected files in the zip:" >&2; echo "$extra" >&2; exit 1; }
echo "built: $zip"
