// Times a whole production build with Vite, with this compiler and with Svelte's, over everything that four
// published libraries export. It stops if the two bundles are not the same, byte for byte.
// usage: npm ci --prefix bench --ignore-scripts && tools/build-wasm.sh
//        node bench/build.mjs [--rounds N] [--json]
// --json puts the numbers into results.json, next to those of run.mjs.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const libraries = ['bits-ui', 'flowbite-svelte', 'layerchart', 'svelte-sonner'];

if (process.argv[2] === 'once') {
	const { build } = await import('vite');
	const { svelte } = await import('@sveltejs/vite-plugin-svelte');
	const compiler = await import(process.argv[3] === 'runes' ? '../npm/src/index.js' : 'svelte/compiler');
	let compiling = 0;
	const calls = { compile: 0, compileModule: 0 };
	const timed = (name) => (...input) => {
		const start = performance.now();
		const result = compiler[name](...input);
		compiling += performance.now() - start;
		calls[name]++;
		return result;
	};
	const both = { ...compiler, compile: timed('compile'), compileModule: timed('compileModule') };
	const entry = {
		name: 'entry',
		resolveId: (id) => (id === 'entry' ? path.join(here, 'entry.js') : undefined),
		load: (id) => (id === path.join(here, 'entry.js') ? libraries.map((name, i) => `import * as l${i} from '${name}';`).join('\n') + `\nglobalThis.all = [${libraries.map((_, i) => `l${i}`)}];` : undefined)
	};
	const start = performance.now();
	const { output } = await build({
		root: here,
		configFile: false,
		logLevel: 'error',
		plugins: [entry, svelte({ configFile: false, compiler: both })],
		build: { write: false, target: 'es2022', rolldownOptions: { input: 'entry' } }
	});
	const whole = performance.now() - start;
	const hash = createHash('sha256');
	let bytes = 0;
	for (const file of output.sort((a, b) => (a.fileName < b.fileName ? -1 : 1))) {
		const text = file.type === 'chunk' ? file.code : file.source;
		hash.update(file.fileName).update(text);
		bytes += text.length;
	}
	console.log(JSON.stringify({ whole, compiling, files: calls.compile, modules: calls.compileModule, bytes, bundle: hash.digest('hex') }));
} else {
	const at = process.argv.indexOf('--rounds');
	const rounds = at < 0 ? 5 : +process.argv[at + 1];
	const samples = { svelte: [], runes: [] };
	for (let round = 0; round < rounds; round++) {
		for (const name of round % 2 ? ['runes', 'svelte'] : ['svelte', 'runes']) {
			const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'once', name], { encoding: 'utf8' });
			if (status) throw new Error(stderr);
			samples[name].push(JSON.parse(stdout.trim().split('\n').at(-1)));
		}
	}
	const all = Object.values(samples).flat();
	if (new Set(all.map(({ bundle }) => bundle)).size !== 1) throw new Error('the bundles are not the same');
	const summary = (name, key) => {
		const sorted = samples[name].map((sample) => sample[key]).sort((a, b) => a - b);
		return { median: +sorted[sorted.length >> 1].toFixed(1), low: +sorted[0].toFixed(1), high: +sorted.at(-1).toFixed(1) };
	};
	const both = (key) => ({ svelte: summary('svelte', key), runes: summary('runes', key) });
	const result = { rounds, files: all[0].files, modules: all[0].modules, bytes: all[0].bytes, whole: both('whole'), compiling: both('compiling') };
	console.log(JSON.stringify(result, null, '\t'));
	if (process.argv.includes('--json')) {
		const file = path.join(here, 'results.json');
		fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), build: result }, null, '\t') + '\n');
	}
}
