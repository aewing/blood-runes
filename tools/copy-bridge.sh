#!/bin/sh
# Puts the Blood source that programs of components need into the npm package.
set -eu
cd "$(dirname "$0")/.."
rm -rf npm/blood
mkdir -p npm/blood/bridge/src
cp pkg/bridge/package.blood npm/blood/bridge/
cp pkg/bridge/src/out.blood pkg/bridge/src/take.blood npm/blood/bridge/src/
