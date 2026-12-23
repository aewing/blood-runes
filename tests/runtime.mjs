// Checks that a version of Svelte's runtime has every function that our output calls. Bundlers only warn
// about a missing one, and then the page stays empty.
// usage: node tests/runtime.mjs SVELTE_PACKAGE [OTHER_SVELTE_PACKAGE]...
// Compiles the components in the tests of the first, and looks in the runtime of the others, or of the first
// if there are no others. Passing says nothing about functions that have the same name and work differently.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { compile } from '../npm/src/index.js';

const [svelte, ...others] = process.argv.slice(2);
const { parse } = createRequire(path.join(fs.realpathSync(svelte), 'package.json'))('acorn');
const tests = path.join(svelte, 'tests');
const VARIANTS = [{}, { dev: true }, { dev: true, hmr: true }, { customElement: true }, { fragments: 'tree' }, { compatibility: { componentApi: 4 } }];

/** For each side, the names in `$.name`, and a component that needs each. */
const used = { client: new Map(), server: new Map() };
for (const file of fs.readdirSync(tests, { recursive: true }).sort()) {
	if (!file.endsWith('.svelte') || file.includes('_output')) continue;
	const source = fs.readFileSync(path.join(tests, file), 'utf8');
	for (const generate of ['client', 'server']) {
		for (const variant of VARIANTS) {
			let code;
			try {
				({ code } = compile(source, { runes: true, generate, experimental: { async: true }, ...variant }).js);
			} catch (error) {
				if (error.name !== 'CompileError') throw error;
				continue;
			}
			for (const name of called(code)) if (!used[generate].has(name)) used[generate].set(name, file);
		}
	}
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
