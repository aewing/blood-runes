#!/bin/sh
# Installs what the checks need: Blood into ~/.blood, and the Svelte version we port, with its
# dependencies, into DIR. Used on CI and in cloud sessions, and handy on a new machine.
# usage: tools/setup.sh [DIR] [VERSION]
# DIR must be new or made by this script: installing replaces its node_modules. If it has another version of
# Svelte, it gets the right one. VERSION is for trying one that we don't port yet.
set -eu

BLOOD=0.0.19
dir=${1:-"$HOME/.cache/blood-runes/svelte"}
SVELTE=svelte@${2:-$(node -p 'require(process.argv[1]).peerDependencies.svelte' "$(cd "$(dirname "$0")/.." && pwd)/npm/package.json")}

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) host=linux-x86_64 sum=1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8 ;;
  Linux-aarch64) host=linux-arm64 sum=248d179c4d42c238a05ab8508b5de2c9ee32782290532274e8056393e46d1e90 ;;
  Darwin-arm64) host=macos-arm64 sum=7cbb55dae59d7224e2d1fb1c6a204a4d360105c258f7a8a0e463637ced922128 ;;
  *) echo "Blood has no build for this machine" >&2; exit 1 ;;
esac

if [ "$("$HOME/.blood/bin/blood" -V 2>/dev/null | grep -c "$BLOOD")" = 0 ]; then
  archive=$(mktemp)
  curl -fsSL --retry 3 -o "$archive" "https://github.com/anomalyco/blood/releases/download/v$BLOOD/blood-$BLOOD-$host.tar.gz"
  if command -v sha256sum >/dev/null; then echo "$sum  $archive" | sha256sum -c -; else echo "$sum  $archive" | shasum -a 256 -c -; fi
  target="$HOME/.blood/toolchains/v$BLOOD"
  mkdir -p "$target" "$HOME/.blood/bin"
  tar -xzf "$archive" -C "$target"
  # Some archives hold one folder with everything in it.
  if [ ! -e "$target/blood" ]; then mv "$target"/*/* "$target/"; fi
  ln -sfn "toolchains/v$BLOOD" "$HOME/.blood/default"
  ln -sf ../default/blood "$HOME/.blood/bin/blood"
  ln -sf ../default/blood-dev "$HOME/.blood/bin/blood-dev"
  rm "$archive"
fi
"$HOME/.blood/bin/blood" -V

if [ ! -d "$dir" ]; then git clone -q --depth 1 --branch "$SVELTE" https://github.com/sveltejs/svelte "$dir"; fi
cd "$dir"
if [ "svelte@$(node -p 'require("./packages/svelte/package.json").version')" != "$SVELTE" ]; then
  git fetch -q --depth 1 origin "refs/tags/$SVELTE:refs/tags/$SVELTE"
  git checkout -q --detach "$SVELTE"
fi
npx --yes pnpm@10 install --frozen-lockfile --ignore-scripts --filter svelte --silent
echo "$SVELTE is in $dir/packages/svelte"
