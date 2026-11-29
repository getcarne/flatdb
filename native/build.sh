#!/bin/sh
# Builds the native addon (run from anywhere; output lands in
# native/flatdb.<os>-<arch>.addon).
set -e
cd "$(dirname "$0")/.." && carne build
