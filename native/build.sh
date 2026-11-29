#!/bin/sh
# Builds the flatdb native addon (carne resolves as a Nim package via
# nimble or clue; CARNE_SRC overrides with a checkout).
set -e
HERE="$(dirname "$0")"
carne build "$HERE/flatdb.nim" "$HERE/flatdb.addon"
