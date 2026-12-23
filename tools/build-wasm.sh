#!/bin/sh
# Builds the compiler for the npm package.
set -eu
cd "$(dirname "$0")/.."
mkdir -p npm/dist
BLOOD_WASM_LD="$PWD/npm/tools/wasm-ld" exec blood build runes.wasm --release --target wasm32-unknown-unknown --emit cdylib -o npm/dist/runes.wasm
