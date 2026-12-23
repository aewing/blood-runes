// Checks that a version of Svelte's runtime has every function that our output calls. Bundlers only warn
// about a missing one, and then the page stays empty.
// usage: node tests/runtime.mjs SVELTE_PACKAGE [OTHER_SVELTE_PACKAGE]...
// Compiles the components in the tests of the first, in runes mode and in legacy mode, and looks in the runtime
// of the others, or of the first if there are no others. Passing says nothing about functions that have the same name and work differently.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { compile } from '../npm/src/index.js';

const WORKERS = 4;
const [svelte, ...others] = isMainThread ? process.argv.slice(2) : workerData.args;
const { parse } = createRequire(path.join(fs.realpathSync(svelte), 'package.json'))('acorn');
const VARIANTS = [{}, { dev: true }, { dev: true, hmr: true }, { customElement: true }, { fragments: 'tree' }, { compatibility: { componentApi: 4 } }];

if (isMainThread) {
	const parts = await Promise.all(
		Array.from({ length: WORKERS }, (_, part) => {
			const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { args: [svelte], part } });
			return new Promise((done, fail) => worker.on('message', done).on('error', fail));
		})
	);
	// the first component by name that needs each, so that the result is the same every time
	const used = { client: new Map(), server: new Map() };
	for (const { side, name, file } of parts.flat().sort((a, b) => (a.file < b.file ? -1 : 1))) {
		if (!used[side].has(name)) used[side].set(name, file);
	}
	look(used);
} else parentPort.postMessage(collect());

/** The names in `$.name` in our output for a part of the components, each with the first that needs it. */
function collect() {
	const tests = path.join(svelte, 'tests');
	const found = new Map();
	const files = fs.readdirSync(tests, { recursive: true }).filter((file) => file.endsWith('.svelte') && !file.includes('_output')).sort();
	for (const [i, file] of files.entries()) {
		if (i % WORKERS !== workerData.part) continue;
		const source = fs.readFileSync(path.join(tests, file), 'utf8');
		for (const side of ['client', 'server']) {
			for (const runes of [true, false]) {
				for (const variant of VARIANTS) {
					let code;
					try {
						({ code } = compile(source, { runes, generate: side, experimental: { async: true }, ...variant }).js);
					} catch (error) {
						if (error.name !== 'CompileError') throw error;
						continue;
					}
					for (const name of called(code)) if (!found.has(`${side} ${name}`)) found.set(`${side} ${name}`, { side, name, file });
				}
			}
		}
	}
	return [...found.values()];
}

function called(code) {
	const names = new Set();
	const visit = (node) => {
		if (node.type === 'MemberExpression' && !node.computed && node.object.name === '$') names.add(node.property.name);
		for (const value of Object.values(node)) {
			for (const child of Array.isArray(value) ? value : [value]) if (typeof child?.type === 'string') visit(child);
		}
	};
	visit(parse(code, { sourceType: 'module', ecmaVersion: 'latest' }));
	return names;
}

function exported(directory, side) {
	const names = new Set();
	const source = fs.readFileSync(path.join(directory, `src/internal/${side}/index.js`), 'utf8');
	for (const node of parse(source, { sourceType: 'module', ecmaVersion: 'latest' }).body) {
		if (node.type === 'ExportAllDeclaration') throw new Error('`export *` is not supported here');
		if (node.type !== 'ExportNamedDeclaration') continue;
		for (const { exported } of node.specifiers) names.add(exported.name);
		for (const { id } of node.declaration?.declarations ?? (node.declaration ? [node.declaration] : [])) names.add(id.name);
	}
	return names;
}

function look(used) {
	for (const directory of others.length ? others : [svelte]) {
		const { version } = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8'));
		const missing = Object.entries(used).flatMap(([side, names]) => {
			const there = exported(directory, side);
			return [...names].filter(([name]) => !there.has(name)).map(([name, file]) => `--- ${side} runtime of ${version} has no \`${name}\`, which ${file} needs`);
		});
		if (missing.length) {
			console.log(missing.join('\n'));
			process.exitCode = 1;
		}
		console.log({ version, calls: used.client.size + used.server.size, missing: missing.length });
	}
}
