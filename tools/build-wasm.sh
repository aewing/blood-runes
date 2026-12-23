#!/bin/sh
# Builds the compiler for the npm package.
set -eu
cd "$(dirname "$0")/.."
# Older ones can't read what Blood makes, and fail with messages that don't say so.
clang=$("${BLOOD_CC:-clang}" --version | sed -n 's/.*clang version \([0-9]*\)\..*/\1/p' | head -n 1)
if [ "${clang:-0}" -lt 21 ]; then echo "this needs Clang 21 or newer, and found ${clang:-none}. BLOOD_CC can name another one" >&2; exit 1; fi
mkdir -p npm/dist
tools/copy-bridge.sh
BLOOD_WASM_LD="$PWD/npm/tools/wasm-ld" exec blood build runes.wasm --release --target wasm32-unknown-unknown --emit cdylib -o npm/dist/runes.wasm
