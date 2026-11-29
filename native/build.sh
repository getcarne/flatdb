#!/bin/sh
# Builds the native addon (run from anywhere; output lands in
# native/flatdb.<os>-<arch>.addon).
set -e
cd "$(dirname "$0")/.."
# Workaround for carne 0.1.8: its cli.nim staticReads
# ../../carne.nimble, which misses in the clue store layout (src/ is
# stripped, so the file lands one level too high). Drop this once
# flatdb requires carne >= 0.1.9.
for n in "$HOME"/.clue/packages/carne/*/carne.nimble; do
  if [ -f "$n" ]; then
    dest=$(dirname "$(dirname "$n")")/carne.nimble
    if [ ! -f "$dest" ]; then
      cp "$n" "$dest"
    fi
  fi
done
carne build
