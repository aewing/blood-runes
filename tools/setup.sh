#!/bin/sh
# Installs what the checks need: Blood into ~/.blood, and the Svelte version we port, with its
# dependencies, into DIR. On Windows it needs the Bash of Git. Used on CI and in cloud sessions, and handy on a new machine.
# usage: tools/setup.sh [DIR] [VERSION]
# DIR must be new or made by this script: installing replaces its node_modules. If it has another version of
# Svelte, it gets the right one. VERSION is for trying one that we don't port yet.
set -eu

BLOOD=0.0.23
dir=${1:-"$HOME/.cache/blood-runes/svelte"}
SVELTE=svelte@${2:-$(node -p 'require(process.argv[1]).peerDependencies.svelte' "$(cd "$(dirname "$0")/.." && pwd)/npm/package.json")}

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) host=linux-x86_64 sum=22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a ;;
  Linux-aarch64) host=linux-arm64 sum=d91624e00ac7560d213b17b6e0e44bd147710971a15a4fbd6985bf6efb506d7e ;;
  Darwin-arm64) host=macos-arm64 sum=f211878a859e2c230a952092a10b07979783afc18d68ab321f4ea927c3e34355 ;;
  MINGW*-x86_64) host=windows-x86_64 sum=5db3eb5c56217271f373b0000e5e6f8943a2eb22bf043af9d9da8aa95a2869dc ;;
  *) echo "Blood has no build for this machine" >&2; exit 1 ;;
esac

if [ "$("$HOME/.blood/bin/blood" -V 2>/dev/null | grep -c "$BLOOD")" = 0 ]; then
  archive=$(mktemp)
  case $host in windows-*) kind=zip ;; *) kind=tar.gz ;; esac
  curl -fsSL --retry 3 -o "$archive" "https://github.com/anomalyco/blood/releases/download/v$BLOOD/blood-$BLOOD-$host.$kind"
  if command -v sha256sum >/dev/null; then echo "$sum  $archive" | sha256sum -c -; else echo "$sum  $archive" | shasum -a 256 -c -; fi
  mkdir -p "$HOME/.blood/bin"
  if [ $kind = zip ]; then
    # It has folders `bin` and `share`, which have to stay next to each other. Only the `tar` of Windows reads it.
    rm -rf "$HOME/.blood/share"
    "$SYSTEMROOT/System32/tar.exe" -xf "$(cygpath -w "$archive")" -C "$(cygpath -w "$HOME/.blood")"
  else
    target="$HOME/.blood/toolchains/v$BLOOD"
    mkdir -p "$target"
    tar -xzf "$archive" -C "$target"
    # Some archives hold one folder with everything in it.
    if [ ! -e "$target/blood" ]; then mv "$target"/*/* "$target/"; fi
    ln -sfn "toolchains/v$BLOOD" "$HOME/.blood/default"
    ln -sf ../default/blood "$HOME/.blood/bin/blood"
    ln -sf ../default/blood-dev "$HOME/.blood/bin/blood-dev"
  fi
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
