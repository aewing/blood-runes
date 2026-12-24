// Compares the TypeScript that we turn components into for type checking, and its span map, with what
// Svelte's own converter does when TypeScript 7 asks it, through its content mapper.
// usage: node tests/tsx.mjs PACKAGES (DIR|FILE|@LIST)... [--mode loose|isolated|accessors] [--show N] [--known N] [--list] [--keep]
// PACKAGES is a folder whose node_modules has svelte2tsx, svelte and typescript 7. --keep uses the
// results of Svelte's converter from the last run. The results stay in out/tsx.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runPhase } from './phase.mjs';

const args = process.argv.slice(2);
const option = (name, value) => {
	const at = args.indexOf(name);
	return at < 0 ? value : args.splice(at, 2)[1];
};
const flag = (name) => {
	const at = args.indexOf(name);
	return at >= 0 && !!args.splice(at, 1);
};
const mode = option('--mode', '');
const show = +option('--show', 3);
const known = +option('--known', 0);
const list = flag('--list');
const keep = flag('--keep');
const [packages, ...inputs] = args;

let files = [];
const add = (file) => {
	if (file.startsWith('@')) return fs.readFileSync(file.slice(1), 'utf8').split('\n').filter(Boolean).forEach(add);
	if (!fs.statSync(file).isDirectory()) return files.push(path.resolve(file));
	for (const entry of fs.readdirSync(file, { withFileTypes: true, recursive: true })) {
		if (entry.isFile() && entry.name.endsWith('.svelte')) files.push(path.resolve(entry.parentPath, entry.name));
	}
};
inputs.forEach(add);
files = files.filter((file) => !file.includes('/node_modules/')).sort();

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const phase = `tsx${mode && `-${mode}`}`;
const out = path.join(root, 'out', phase);
const reference = path.join(root, 'out', `${phase}-svelte`);
await runPhase(phase, files, out);

if (!keep) {
	const require = createRequire(path.join(path.resolve(packages), 'package.json'));
	const load = (name) => import(pathToFileURL(require.resolve(name)));
	const { svelte2tsx, createTsgoFacade } = await load('svelte2tsx/tsgo');
	const { parse, VERSION } = await load('svelte/compiler');
	const typescript = await createTsgoFacade({ typescript: path.dirname(require.resolve('typescript/package.json')) });
	fs.rmSync(reference, { recursive: true, force: true });
	fs.mkdirSync(reference, { recursive: true });
	const { error, log } = console;
	console.error = console.log = console.warn = () => {};
	for (const [i, file] of files.entries()) {
		let result;
		try {
			const { code, isTsFile, spanMappings, diagnosticDirectives } = await svelte2tsx(fs.readFileSync(file, 'utf8'), {
				filename: file,
				isTsFile: 'infer',
				mode: 'ts',
				emitOnTemplateError: mode === 'loose',
				emitJsDoc: true,
				typingsNamespace: 'svelteHTML',
				accessors: mode === 'accessors' || undefined,
				version: VERSION,
				generateSpanMapping: true,
				isolatedDeclarations: mode === 'isolated',
				noSvelteComponentTyped: true,
				typescript,
				parse
			});
			result = { code, ts: isTsFile, mappings: spanMappings, ignored: diagnosticDirectives?.directives ?? [] };
		} catch (error) {
			result = { error: error.message.split('\n')[0], located: error.start != null };
		}
		fs.writeFileSync(path.join(reference, `${i}`), JSON.stringify(result));
	}
	Object.assign(console, { error, log });
	await typescript.dispose?.();
}

/** Turns byte positions into positions in UTF-16. */
function units(text) {
	const bytes = Buffer.from(text);
	if (bytes.length === text.length) return (at) => at;
	const map = new Uint32Array(bytes.length + 1);
	let count = 0;
	for (let i = 0; i < bytes.length; i++) {
		map[i] = count;
		if ((bytes[i] & 0xc0) !== 0x80) count += bytes[i] >= 0xf0 ? 2 : 1;
	}
	map[bytes.length] = count;
	return (at) => map[at];
}

const ALL = (1 << 20) - 1;
/** One line for each piece of the span map, with the text on both sides. */
const describe = (result, source) =>
	result.mappings.map(([at, length, from, original, kind, features = ALL]) => `${at}+${length} ${JSON.stringify(result.code.slice(at, at + length))} ${kind ? 'from' : 'is'} ${from}+${original} ${JSON.stringify(source.slice(from, from + original))}${features === ALL - 2048 ? '' : ` ${features}`}\n`).join('')
	+ result.ignored.map(([from, , start, end]) => `ignore ${start}-${end} at ${from}\n`).join('');

const count = { same: 0, 'same error': 0, 'different error': 0, 'different code': 0, 'different map': 0, crash: 0 };
const shown = [];
for (const [i, file] of files.entries()) {
	const source = fs.readFileSync(file, 'utf8');
	const expected = JSON.parse(fs.readFileSync(path.join(reference, `${i}`), 'utf8'));
	let kind, before, after;
	if (fs.existsSync(path.join(out, `${i}.crash`))) {
		kind = 'crash';
		[before, after] = ['', fs.readFileSync(path.join(out, `${i}.crash`), 'utf8')];
	} else {
		const actual = JSON.parse(fs.readFileSync(path.join(out, `${i}`), 'utf8'));
		if (actual.error || expected.error) {
			[before, after] = [`${expected.error}\n`, `${actual.error}\n`];
			kind = actual.error && expected.error ? 'same error' : 'different error';
		} else {
			const [output, input] = [units(actual.code), units(source)];
			actual.mappings = actual.mappings.map(([at, length, from, original, ...rest]) => [output(at), output(at + length) - output(at), input(from), input(from + original) - input(from), ...rest]);
			actual.ignored = actual.ignored.map(([from, length, start, end, ...rest]) => [input(from), length, output(start), output(end), ...rest]);
			[before, after] = [expected.code, actual.code];
			kind = before === after && actual.ts === expected.ts ? 'same' : 'different code';
			if (kind === 'same') {
				[before, after] = [describe(expected, source), describe(actual, source)];
				if (before !== after) kind = 'different map';
			}
		}
	}
	count[kind]++;
	if (kind !== 'same' && kind !== 'same error') shown.push({ kind, file, before, after });
}
if (list) for (const { kind, file } of shown) console.log(`${kind}: ${file}`);
else for (const { kind, file, before, after } of shown.slice(0, show)) {
	fs.writeFileSync(path.join(out, 'before'), before);
	fs.writeFileSync(path.join(out, 'after'), after);
	console.log(`--- ${kind}: ${file}`);
	console.log(spawnSync('diff', ['-U1', path.join(out, 'before'), path.join(out, 'after')], { encoding: 'utf8' }).stdout.split('\n').slice(2, 40).join('\n'));
}
console.log(Object.entries(count).filter(([, n]) => n).map(([kind, n]) => `${n} ${kind}`).join(', '));
if (shown.length > known) process.exit(1);
