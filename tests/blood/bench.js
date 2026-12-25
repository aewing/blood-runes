// Compares components with Blood to the same ones in plain Svelte: the size of what a page loads, and the
// time from an event until the page has changed, before the browser draws it.
// usage: npm ci && node bench.js [--rounds 5] [--optimize s] [--apart] [--sizes | --only NAME,NAME] [--write]
// With --apart, components share nothing. With --sizes, it stops before the times. --only measures
// just these matches.
// With --write, the matches of bench/matches.svelte.js go to ../../bench/blood.json, which the documentation shows.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import * as compiler from 'blood-runes';
import { blood } from 'blood-runes/vite';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

const option = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const rounds = Number(option('--rounds', 5));
const optimize = option('--optimize', 's');
const root = import.meta.dirname;
const examples = join(root, '../../docs/examples');
const share = !process.argv.includes('--apart');
const plugins = (is_shared = share) => [blood({ optimize, share: is_shared }), svelte({ compiler, configFile: false })];

/** What is compared, as [name, plain Svelte, Blood]. The later ones are only for their size. */
const pairs = [
	['Counter', `${root}/bench/plain/Counter.svelte`, `${examples}/Counter.svelte`],
	['Groceries', `${root}/bench/plain/Groceries.svelte`, `${examples}/Groceries.svelte`],
	['Rows', `${root}/bench/plain/Rows.svelte`, `${root}/bench/blood/Rows.svelte`],
	['Numbers', `${root}/bench/plain/Numbers.svelte`, `${examples}/Numbers.svelte`],
	...['Search', 'Route', 'Switch', 'Orders'].map((name) => [name, `${root}/bench/plain/${name}.svelte`, `${root}/bench/blood/${name}.svelte`])
];

// size: everything but Svelte's own runtime, which an app has anyway
const kb = (bytes) => (bytes / 1000).toFixed(1);
async function size(input, is_shared) {
	const { output } = await build({ root, configFile: false, logLevel: 'error', plugins: plugins(is_shared), build: { write: false, target: 'esnext', rolldownOptions: { input, preserveEntrySignatures: 'strict', external: /^svelte(\/|$)/ } } });
	const sizes = { js: 0, wasm: 0 };
	for (const file of output) if (!file.fileName.endsWith('.css')) sizes[file.type === 'chunk' ? 'js' : 'wasm'] += gzipSync(file.code ?? file.source, { level: 9 }).length;
	return sizes;
}
const only = option('--only', '').split(',').filter(Boolean);
const sizes = {};
if (only.length === 0) {
	for (const [name, plain, other] of pairs) {
		const a = await size(plain);
		const b = await size(other);
		sizes[name] = { 'Svelte, kB': kb(a.js), 'Blood, JavaScript': kb(b.js), 'Blood, WebAssembly': kb(b.wasm), 'Blood, both': kb(b.js + b.wasm) };
	}
	console.log('Size with gzip, without the runtime of Svelte');
	console.table(sizes);

	console.log('Download of an app with the first ones, in kB with gzip');
	const together = {};
	for (let count = 1; count <= pairs.length; count++) {
		const input = pairs.slice(0, count).map(([, , other]) => other);
		const [shared, apart] = [await size(input, true), await size(input, false)];
		together[count] = { shared: kb(shared.js + shared.wasm), apart: kb(apart.js + apart.wasm) };
	}
	console.table(together);
	if (process.argv.includes('--sizes')) process.exit();
}

// time
const entry = `
	import { flushSync, mount, unmount } from 'svelte';
	import { duel, matches } from '${root}/bench/matches.svelte.js';
	const all = { ${[...pairs, ['RowsRaw', `${root}/bench/plain/RowsRaw.svelte`]].flatMap(([name, plain, other]) => [`${name}: () => import('${plain}')`, ...(other ? [`${name}Blood: () => import('${other}')`] : [])]).join(', ')} };
	const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
	window.time = async (name, kind) => {
		const target = document.body.appendChild(document.createElement('main'));
		const component = (await all[name]()).default;
		const results = {};
		const $ = (selector, i = 0) => target.querySelectorAll(selector)[i];
		const click = (node) => { node.click(); flushSync(); };
		const time = (label, count, before, job, inner = 1) => {
			const taken = [];
			for (let i = 0; i < count; i++) {
				before?.();
				const nodes = job.length ? job(i) : undefined;
				const start = performance.now();
				for (let k = 0; k < inner; k++) click(nodes);
				taken.push((performance.now() - start) / inner);
			}
			results[label] = median(taken);
		};
		const start = performance.now();
		let app;
		for (let i = 0; i < 50; i++) { if (app) unmount(app); app = mount(component, { target }); flushSync(); }
		results.create = (performance.now() - start) / 50;
		if (kind === 'Counter') time('one click', 100, null, (i) => $('button'), 50);
		if (kind === 'Rows') {
			for (let i = 0; i < 3; i++) click($('.create'));
			time('create 1,000 rows', 15, () => click($('.clear')), (i) => $('.create'));
			time('replace 1,000 rows', 15, null, (i) => $('.create'));
			time('add 1,000 rows', 11, () => click($('.create')), (i) => $('.append'));
			click($('.create'));
			time('change every 10th', 15, null, (i) => $('.update'));
			time('swap two', 25, null, (i) => $('.swap'));
			time('select one', 25, null, (i) => $('.select', i * 3 + 5));
			time('remove one', 25, null, (i) => $('.remove', i * 3 + 5));
			time('clear', 11, () => click($('.create')), (i) => $('.clear'));
		}
		if (kind === 'Numbers') {
			const [size, rolls] = target.querySelectorAll('input');
			const set = (node, value) => { node.value = value; node.dispatchEvent(new Event('input', { bubbles: true })); flushSync(); };
			set(size, 1000000);
			const taken = [];
			for (let i = 0; i < 6; i++) { const start = performance.now(); set(rolls, 4 + (i % 2)); taken.push(performance.now() - start); }
			results['1,000,000 numbers'] = median(taken);
			results.shown = target.querySelector('dl').innerText;
		}
		return results;
	};
	window.match = async (name) => {
		const targets = { plain: document.body.appendChild(document.createElement('main')), blood: document.body.appendChild(document.createElement('main')) };
		const turns = [];
		for await (const turn of duel(name, targets)) turns.push(turn);
		// after the same steps, both have to show the same
		const shown = [];
		for (const side of ['plain', 'blood']) {
			const { step, stop } = matches[name].start((await matches[name][side]()).default, targets[side]);
			for (let i = 0; i < 3; i++) step(i);
			shown.push(targets[side].innerText);
			stop();
		}
		return { turns, shown };
	};
	window.names = Object.keys(matches);
	window.is_ready = true;
`;
const out = await mkdtemp(join(tmpdir(), 'blood-runes-bench-'));
const page_plugin = {
	name: 'page',
	enforce: 'pre',
	resolveId: (id) => (id === '/bench-entry.js' ? id : undefined),
	load: (id) => (id === '/bench-entry.js' ? entry : undefined),
	transformIndexHtml: { order: 'pre', handler: (html) => html.replace('/src/main.js', '/bench-entry.js') }
};
const settings = { root, configFile: false, logLevel: 'error', build: { outDir: out, emptyOutDir: true, target: 'esnext' } };
await build({ ...settings, plugins: [page_plugin, ...plugins()] });
const server = await preview({ ...settings, preview: { port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
/** Opens a new page, so that no measurement warms up another. */
async function fresh(name, job, ...args) {
	const page = await browser.newPage();
	page.on('pageerror', (error) => console.error(name, error));
	await page.goto(`http://localhost:${server.httpServer.address().port}/`);
	await page.waitForFunction(() => window.is_ready);
	const result = await page.evaluate(job, ...args);
	await page.close();
	return result;
}
const found = {};
const shown = {};
for (let round = 0; round < rounds; round++) {
	const names = only.length > 0 ? [] : ['Counter', 'CounterBlood', 'Groceries', 'GroceriesBlood', 'Rows', 'RowsRaw', 'RowsBlood', 'Numbers', 'NumbersBlood'];
	for (const name of round % 2 ? names.toReversed() : names) {
		const kind = name.replace(/Blood|Raw/, '');
		const results = await fresh(name, ([name, kind]) => window.time(name, kind), [name, kind]);
		if (results.shown) shown[name] = results.shown;
		delete results.shown;
		const column = name.endsWith('Blood') ? 'Blood' : name.endsWith('Raw') ? 'Svelte, $state.raw' : 'Svelte, $state';
		for (const label in results) ((found[`${kind}: ${label}`] ??= {})[column] ??= []).push(results[label]);
	}
}

const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
const files = { numbers: 'Numbers', search: 'Search', route: 'Route', rows: 'Rows', switches: 'Switch', orders: 'Orders' };
const results = {};
for (const name of await fresh('names', () => window.names)) {
	if (only.length > 0 && !only.includes(name)) continue;
	const turns = [];
	for (let round = 0; round < rounds; round++) {
		const { turns: more, shown } = await fresh(name, (name) => window.match(name), name);
		if (!shown[0] || shown[0] !== shown[1]) throw new Error(`the two in ${name} show something else:\n${shown.join('\n\n')}`);
		// one number for each page, because the turns in a page are alike
		turns.push({ plain: median(more.map(({ plain }) => plain)), blood: median(more.map(({ blood }) => blood)) });
	}
	const size = sizes[files[name]];
	results[name] = {
		plain: +median(turns.map(({ plain }) => plain)).toFixed(3),
		blood: +median(turns.map(({ blood }) => blood)).toFixed(3),
		turns: turns.map(({ plain, blood }) => +(plain / blood).toPrecision(3)),
		...(size && { kilobytes: { plain: +size['Svelte, kB'], blood: +size['Blood, both'] } })
	};
}
await browser.close();
await server.close();
await rm(out, { recursive: true, force: true });
if (shown.Numbers !== shown.NumbersBlood) throw new Error(`the two show other numbers:\n${shown.Numbers}\n\n${shown.NumbersBlood}`);
const table = {};
for (const label in found) {
	table[label] = {};
	for (const column in found[label]) table[label][column] = +found[label][column].sort((a, b) => a - b)[rounds >> 1].toFixed(3);
}
if (only.length === 0) {
	console.log(`Median time in ms, ${rounds} rounds, Chromium ${browser.version()}, optimized for ${optimize}`);
	console.table(table);
}
console.log('The matches: milliseconds for a step, and how many times as fast Blood is');
console.table(Object.fromEntries(Object.entries(results).map(([name, { plain, blood }]) => [name, { JavaScript: plain, Blood: blood, times: +(plain / blood).toPrecision(2) }])));
if (process.argv.includes('--write')) {
	const about = { date: new Date().toISOString().slice(0, 10), machine: `${cpus()[0].model}, ${availableParallelism()} threads, ${process.platform} ${process.arch}`, browser: `Chromium ${browser.version()}`, rounds };
	await writeFile(join(root, '../../bench/blood.json'), `${JSON.stringify({ about, results }, null, '\t')}\n`);
}
process.exit();
