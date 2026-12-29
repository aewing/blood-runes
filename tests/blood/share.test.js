// The programs of an app are built together, and what they have in common is one file.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import * as compiler from 'blood-runes';
import { blood } from 'blood-runes/vite';
import { build } from 'vite';
import { split } from '../../npm/src/split.js';

const root = import.meta.dirname;
let folder;
before(async () => void (folder = await mkdtemp(join(root, 'node_modules/.share-'))));
after(() => rm(folder, { recursive: true, force: true }));

async function files(names, options) {
	const input = names.map((name) => (isAbsolute(name) ? name : join(root, 'src', `${name}.svelte`)));
	const { output } = await build({ root, configFile: false, logLevel: 'silent', plugins: [blood(options), svelte({ compiler, configFile: false })], build: { write: false, rolldownOptions: { input } } });
	return output;
}
const programs = (output) => output.filter(({ fileName }) => fileName.endsWith('.wasm'));
const bytes = (output) => programs(output).reduce((sum, { source }) => sum + source.length, 0);

test('one shared file, and a small one for each component', async () => {
	const names = ['Counter', 'Todos', 'Long', 'Child'];
	const together = await files(names);
	const apart = await files(names, { share: false });
	const named = (output) => programs(output).map(({ fileName }) => /assets\/(.*)-.{8}\.wasm$/.exec(fileName)[1]).sort();
	assert.deepEqual(named(together), ['Child', 'Counter', 'Long', 'Todos', 'blood-shared']);
	assert.equal(programs(apart).length, 4);
	assert.ok(bytes(together) < bytes(apart) * 0.7, `${bytes(together)} and ${bytes(apart)} bytes`);
	for (const { source } of programs(together)) assert.ok(WebAssembly.validate(source));
	// a component only names its own file and the shared one
	const shared = programs(together).find(({ fileName }) => fileName.includes('blood-shared')).fileName;
	const chunks = together.filter(({ code }) => /\.wasm[`'"]/.test(code ?? ''));
	assert.equal(chunks.length, 4);
	for (const { code } of chunks) {
		assert.ok(code.includes(shared));
		assert.equal(code.match(/\.wasm[`'"]/g).length, 2);
		assert.doesNotMatch(code, /__BLOOD_RUNES__|__VITE_ASSET__/);
	}
	// caches in browsers need the same names for the same app
	assert.deepEqual(programs(await files(names.toReversed())).map(({ fileName }) => fileName).sort(), programs(together).map(({ fileName }) => fileName).sort());
});

test('a single component has nothing to share', async () => {
	const output = await files(['Counter']);
	assert.equal(programs(output).length, 1);
	assert.doesNotMatch(output.map(({ code }) => code ?? '').join(''), /blood-shared|__BLOOD_RUNES__/);
});

test('a single component on a server', async () => {
	const out = join(folder, 'alone');
	await writeFile(join(folder, 'Alone.svelte'), '<script lang="blood">\n\tlet count: i64 = $state(1)\n</script>\n\n<p>{count + 1}</p>\n');
	await writeFile(join(folder, 'alone.js'), "import { render } from 'svelte/server';\nimport Alone from './Alone.svelte';\nexport const body = render(Alone).body;\n");
	await build({ root, configFile: false, logLevel: 'silent', plugins: [blood(), svelte({ compiler, configFile: false })], ssr: { noExternal: true }, build: { ssr: true, outDir: out, rolldownOptions: { input: join(folder, 'alone.js'), output: { entryFileNames: 'alone.mjs' } } } });
	const { body } = await import(pathToFileURL(join(out, 'alone.mjs')));
	assert.match(body, /<p>2<\/p>/);
});

test('errors in several components, each at its place', async () => {
	const write = async (name, code) => {
		await writeFile(join(folder, `${name}.svelte`), code);
		return join(folder, `${name}.svelte`);
	};
	const one = await write('One', '<script lang="blood">\n\tlet count: i64 = $state(0)\n\tlet double: i64 = $derived("two")\n</script>\n\n{count}{double}\n');
	const two = await write('Two', '<script lang="blood">\n\tlet count: i64 = $state(0)\n</script>\n\n<p>{count.nothing()}</p>\n');
	await assert.rejects(files([one, two, 'Counter']), (error) => {
		assert.match(error.message, /expected `i64`, found `str`/);
		assert.match(error.message, /no method `\.nothing`/);
		assert.match(error.message, /(One|Two)\.svelte/);
		assert.doesNotMatch(error.message, /runes_component|component_[0-9a-f]{16}/);
		return true;
	});
});

test('a module that it can not read is refused', () => {
	const module = (code) => Uint8Array.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 3, 2, 1, 0, 5, 3, 1, 0, 1, 10, code.length + 4, 1, code.length + 2, 0, ...code, 0x0b]);
	assert.ok(WebAssembly.validate(split(module([0x01]), []).shared));
	// an instruction for threads
	assert.throws(() => split(module([0xfe, 0x03, 0x00]), []), /instruction 0xfe/);
});
