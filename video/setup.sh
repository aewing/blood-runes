#!/usr/bin/env bash
# Gets a pinned Bloodshot and all that it needs on Ubuntu 24.04 (x86-64), without a GPU or a screen, and puts the film into it.
# usage: video/setup.sh DIR
# It changes nothing outside of DIR but the packages that apt installs. Blood 0.0.23 goes into DIR too, so ~/.blood stays as it is.
set -euo pipefail

BLOODSHOT=9baff3328ba92f0c2449f9b65b8c84e264279226
FFMPEG=https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n8.1.3-1018-g945159fc5b-linux64-gpl-shared-8.1.tar.xz
FFMPEG_SHA=e74164b65c9ea1487ace76af2c1ff7b3b1476bd4d62bd584b0fd986e0a8f3222
WGPU=https://github.com/gfx-rs/wgpu-native/releases/download/v29.0.1.1/wgpu-linux-x86_64-release.zip
WGPU_SHA=95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a

here=$(cd "$(dirname "$0")" && pwd)
root=$(dirname "$here")
mkdir -p "$1"
dir=$(cd "$1" && pwd)
sudo=$([ "$(id -u)" = 0 ] || echo sudo)

$sudo apt-get update -q
$sudo apt-get install -yq --no-install-recommends git curl unzip xz-utils pkg-config woff2 clang-20 lld-20 llvm-20 glslc \
	mesa-vulkan-drivers libvulkan-dev libwayland-dev wayland-protocols libxkbcommon-dev libxkbcommon-x11-dev libxcb1-dev 'libxcb-*-dev' \
	libx11-xcb-dev libfontconfig-dev libharfbuzz-dev libfreetype-dev libfribidi-dev libicu-dev libglu1-mesa-dev libcairo2-dev libpng-dev \
	libexif-dev zlib1g-dev fonts-noto-core fonts-dejavu fonts-liberation

fetch() { # URL SHA FILE
	[ -f "$3" ] || curl -fsSL --retry 3 -o "$3" "$1"
	echo "$2  $3" | sha256sum -c -
}
fetch "$FFMPEG" "$FFMPEG_SHA" "$dir/ffmpeg.tar.xz"
fetch "$WGPU" "$WGPU_SHA" "$dir/wgpu.zip"

# One folder with both. Without the static wgpu-native, Bloodshot's launcher gives this folder to the linker, so FFmpeg is found as well.
mkdir -p "$dir/deps"
tar -xJf "$dir/ffmpeg.tar.xz" -C "$dir/deps" --strip-components=1
unzip -qo "$dir/wgpu.zip" 'include/*' 'lib/*' -d "$dir/deps"
rm -f "$dir/deps/lib/libwgpu_native.a"

cat > "$dir/env.sh" <<EOF
export WGPU_HOME="$dir/deps" BLOODSHOT_CC=clang-20 BLOODSHOT_TRACE=cpu
export PATH="$dir/deps/bin:\$PATH" LD_LIBRARY_PATH="$dir/deps/lib"
EOF
. "$dir/env.sh"

[ -d "$dir/bloodshot" ] || git clone -q https://github.com/anomalyco/bloodshot "$dir/bloodshot"
git -C "$dir/bloodshot" checkout -q "$BLOODSHOT"
(cd "$dir/bloodshot" && ./scripts/bloodshot setup)

fonts=$dir/bloodshot/target/runes_data/fonts
mkdir -p "$fonts"
cp "$root"/site/src/lib/fonts/*.woff2 "$fonts"
for font in "$fonts"/*.woff2; do woff2_decompress "$font"; rm "$font"; done
echo "ready: video/render.sh $dir"
