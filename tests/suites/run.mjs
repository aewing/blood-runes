// Runs Svelte's own tests with our compiler in place of `svelte/compiler`.
// usage: node tests/suites/run.mjs SVELTE_CHECKOUT [--official] [VITEST_ARGUMENT]...
// --official runs them with Svelte's compiler, to see which tests fail without us.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [checkout, ...rest] = process.argv.slice(2);
const official = rest[0] === '--official' && !!rest.shift();
const root = path.resolve(fileURLToPath(import.meta.url), '../../..');
const counts = path.join(os.tmpdir(), `runes-counts-${process.pid}`);
const config = path.join(path.resolve(checkout), 'vitest.runes.config.js');
fs.copyFileSync(path.join(root, 'tests/suites/config.js'), config);

// Svelte's own compiler fails this one too: the simulated browser gives `viewBox` in small letters
const broken = process.env.FRAGMENTS === 'tree' && !rest.includes('-t') ? ['-t', '^(?!.*attribute-casing \\(dom\\))'] : [];

const { status } = spawnSync(
	path.resolve(checkout, 'node_modules/.bin/vitest'),
	['run', ...(official ? [] : ['--config', config]), ...broken, ...rest],
	{
		cwd: checkout,
		stdio: 'inherit',
		// without NO_COMPILE_CACHE, the output of an earlier run is used again
		env: { ...process.env, NO_COMPILE_CACHE: 'true', RUNES_ROOT: root, RUNES_COUNTS: counts }
	}
);
fs.rmSync(config);

const total = {};
if (fs.existsSync(counts)) {
	for (const what of fs.readFileSync(counts, 'utf8').split('\n').filter(Boolean)) total[what] = (total[what] ?? 0) + 1;
	fs.rmSync(counts);
}
if (!official) console.log('compiled:', total);
process.exitCode = status ?? 1;
