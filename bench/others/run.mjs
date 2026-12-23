// Times the compiler ports in Rust next to this one, on the same components as ../run.mjs, one call per file.
// Each port follows another version of Svelte, so its code is compared with that version's.
// usage: npm ci --prefix bench --ignore-scripts && npm ci --prefix bench/others --ignore-scripts && tools/build-wasm.sh
//        node bench/others/run.mjs [--rounds 5]
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const bench = path.dirname(here);

/** How each compiler is loaded, and the Svelte whose results it should give. */
const compilers = {
	Svelte: { load: () => import('../node_modules/svelte/compiler/index.js').then((module) => module.default ?? module) },
	'Blood Runes': { load: () => import('../../npm/src/index.js'), like: '../node_modules/svelte/compiler/index.js' },
	// it takes the place of the installed Svelte compiler, which has to be 5.57.2
	rusvelte: { load: () => import('@rusveltejs/compiler/register').then(() => import('svelte/compiler')), like: './node_modules/svelte/compiler/index.js' },
	rsvelte: { load: () => createRequire(import.meta.url)('@rsvelte/vite-plugin-svelte-native'), like: './node_modules/svelte-5.57.3/compiler/index.js' }
};

const { dependencies } = JSON.parse(fs.readFileSync(path.join(bench, 'package.json'), 'utf8'));
const files = Object.keys(dependencies).filter((name) => name !== 'svelte').flatMap((library) => {
	const base = path.join(bench, 'node_modules', library);
	return fs.readdirSync(base, { recursive: true }).filter((name) => name.endsWith('.svelte')).sort().map((name) => path.join(base, name));
});
const options = (file) => ({ filename: path.basename(file), generate: 'client' });

const [task, name] = process.argv.slice(2);
if (task === 'once' || task === 'compare') {
	const { compile } = await compilers[name].load();
	const sources = files.map((file) => fs.readFileSync(file, 'utf8'));
	compile('<p>{1}</p>', options('a.svelte'));
	const start = performance.now();
	const codes = sources.map((source, i) => {
		const { js } = compile(source, options(files[i]));
		if (!js.map) throw new Error(`no source map for ${files[i]}`);
		return js.code;
	});
	const time = performance.now() - start;
	if (task === 'once') console.log(time);
	else {
		const module = await import(compilers[name].like);
		const svelte = module.default ?? module;
		console.log(sources.filter((source, i) => svelte.compile(source, options(files[i])).js.code === codes[i]).length);
	}
} else {
	const rounds = process.argv.includes('--rounds') ? +process.argv[process.argv.indexOf('--rounds') + 1] : 5;
	const child = (...args) => {
		const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...args], { encoding: 'utf8' });
		if (status) throw new Error(stderr);
		return +stdout.trim().split('\n').at(-1);
	};
	const times = Object.fromEntries(Object.keys(compilers).map((name) => [name, []]));
	for (let round = 0; round < rounds; round++) for (const name in times) times[name].push(child('once', name));
	const table = {};
	for (const name in times) table[name] = { 'median ms': Math.round(times[name].sort((a, b) => a - b)[rounds >> 1]), 'same code as its Svelte': compilers[name].like ? `${child('compare', name)} of ${files.length}` : '' };
	console.table(table);
}
