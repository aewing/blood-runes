import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The compiled module. It is only read when something needs it. */
export function load() {
	// not with `new URL`, which is another class in tests that simulate a browser
	return new WebAssembly.Module(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../dist/runes.wasm')));
}
