#!/bin/sh
# Builds the compiler for the npm package. The same source gives the same bytes on every machine, so
# anybody can check a release: see "Releasing" in CONTRIBUTING.md.
set -eu
cd "$(dirname "$0")/.."

# Clang and the linker decide what the module looks like, so they are always these, and never the ones
# of the machine. A new version has to be a change here, with new checksums.
SDK=35
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) host=x86_64-linux sum=92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72 ;;
  Linux-aarch64) host=arm64-linux sum=9f80f1cf1a9fcbcd205a9ac1f0a73b3e979b1f21a91838969429a4fd6401c76d ;;
  Darwin-arm64) host=arm64-macos sum=257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109 ;;
  *) echo "Blood has no build for this machine" >&2; exit 1 ;;
esac
cache="$HOME/.cache/blood-runes"
sdk="$cache/wasi-sdk-$SDK"
mkdir -p "$cache"
work=$(mktemp -d "$cache/new.XXXXXX")
trap 'rm -rf "$work"' EXIT
if [ ! -d "$sdk" ]; then
  echo "getting wasi-sdk $SDK, which has the Clang and the linker for this" >&2
  curl -fsSL --retry 3 -o "$work/sdk.tar.gz" "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-$SDK/wasi-sdk-$SDK.0-$host.tar.gz"
  if command -v sha256sum >/dev/null; then echo "$sum  $work/sdk.tar.gz" | sha256sum -c - >&2; else echo "$sum  $work/sdk.tar.gz" | shasum -a 256 -c - >&2; fi
  mkdir "$work/sdk"
  # The rest is a C library, which the compiler doesn't use.
  tar -xzf "$work/sdk.tar.gz" -C "$work/sdk" --strip-components 1 --exclude '*/share/*'
  mv "$work/sdk" "$sdk"
fi

mkdir -p npm/dist
tools/copy-bridge.sh
unset BLOOD_CPU # it can be set for native builds, and would change this one
# What Blood keeps from earlier builds in `.blood` can change the result, so this starts without it. That
# takes hardly longer, because most of the time goes into linking.
BLOOD_CC="$sdk/bin/clang" BLOOD_WASM_LD="$PWD/tools/wasm-ld" blood --db "$work/store" build runes.wasm --release --target wasm32-unknown-unknown --emit cdylib -o npm/dist/runes.wasm
