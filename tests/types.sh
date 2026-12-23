#!/bin/sh
# Checks the package's types against those that Svelte publishes.
# usage: tests/types.sh SVELTE_CHECKOUT (with its dependencies installed)
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
modules=$(cd "$1" && pwd)/node_modules/.pnpm
version=$(sed -n "s/.*VERSION = '\(.*\)'.*/\1/p" "$root/npm/src/index.js")
work=$root/out/types
mkdir -p "$work/node_modules/@types"
cd "$work"
[ "$(node -p 'require("./node_modules/svelte/package.json").version' 2>/dev/null)" = "$version" ] || {
	npm pack "svelte@$version" --silent >/dev/null
	rm -rf node_modules/svelte
	mkdir node_modules/svelte
	tar xzf "svelte-$version.tgz" -C node_modules/svelte --strip-components 1
}
for name in @types/estree magic-string locate-character @jridgewell/sourcemap-codec @jridgewell/trace-mapping esrap; do
	mkdir -p "node_modules/$(dirname "$name")"
	ln -sfn "$(ls -d "$modules"/*/node_modules/"$name" | head -n 1)" "node_modules/$name"
done
ln -sfn "$root/npm" node_modules/blood-runes
cp "$root/npm/test/types.ts" .
echo '{"type":"module"}' >package.json
echo '{"compilerOptions":{"strict":true,"noEmit":true,"module":"nodenext","target":"esnext","preserveSymlinks":true,"types":[]},"files":["types.ts"]}' >tsconfig.json
node "$(ls -d "$modules"/typescript@*/node_modules/typescript | head -n 1)/bin/tsc" -p .
echo "types: ok"
