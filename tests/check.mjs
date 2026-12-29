// Compares `runes check` with `svelte-check` on whole projects: every line of the output, in each format.
// usage: node tests/check.mjs [PROJECT...] [--tsconfig FILE] [--typescript PACKAGE]
// Without PROJECT these are the ones in tests/check, once with each TypeScript. Needs out/runes, and
// `npm ci --prefix tests/check --ignore-scripts`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const option = (name) => {
	const at = args.indexOf(name);
	return at < 0 ? undefined : args.splice(at, 2)[1];
};
const tsconfig = option('--tsconfig');
const typescript = option('--typescript');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fixtures = path.join(root, 'tests/check');
const projects = args.length ? args.map((project) => path.resolve(project)) : ['app', 'broken', 'references'].map((name) => path.join(fixtures, name));
const compilers = typescript || args.length ? [typescript] : ['tsrs', 'typescript'];
const FORMATS = args.length ? ['machine-verbose'] : ['machine-verbose', 'machine', 'human', 'human-verbose', 'human-verbose in color'];

// `svelte-check` uses colors on CI, and so do we.
function run(command, options, cwd, CI = '') {
	return new Promise((resolve, reject) => {
		const started = performance.now();
		const child = spawn(command, options, { cwd, env: { ...process.env, CLAUDECODE: '', FORCE_COLOR: '', NO_COLOR: '', CI, NODE_OPTIONS: '--max-old-space-size=8000' } });
		let text = '';
		child.stdout.setEncoding('utf8').on('data', (part) => (text += part));
		child.stderr.resume();
		child.on('error', reject);
		child.on('close', (status) => resolve({ text, status, seconds: (performance.now() - started) / 1000 }));
	});
}

// A path starts each problem, and can have a color.
// The order of the files differs from run to run, and the times do as well.
function pieces(text, format) {
	if (format.startsWith('machine')) return text.replace(/^\d+ /gm, '').trim().split('\n').sort();
	const [body, end] = text.split(/^=+$/m);
	// The first lines say what it is about to do.
	return [...body.replace(/^Loading[^]*?\n\n/, '').split(/\n(?=\/|[a-z]:\\)/), end ?? ''].map((part) => part.trim()).filter(Boolean).sort();
}

let failed = false;
for (const project of projects) {
	const bin = [project, fixtures].map((folder) => path.join(folder, 'node_modules/svelte-check/bin/svelte-check')).find((file) => fs.existsSync(file));
	for (const format of FORMATS) {
		const [output, , color] = format.split(' ');
		const options = ['--output', output, ...(tsconfig ? ['--tsconfig', tsconfig] : [])];
		// On Windows it would use colors for files too.
		const official = await run(process.execPath, [bin, '--tsgo', ...options, ...(color ? [] : ['--no-color'])], project, color && '1');
		const expected = pieces(official.text, format);
		for (const compiler of compilers) {
			const ours = await run(path.join(root, 'out/runes'), ['check', ...options, ...(compiler ? ['--typescript', compiler] : [])], project, color && '1');
			const actual = pieces(ours.text, format);
			const only = (some, others) => some.filter((line) => !others.includes(line));
			const missing = only(expected, actual);
			const extra = only(actual, expected);
			const is_same = !missing.length && !extra.length && expected.length === actual.length && ours.status === official.status;
			console.log(`${is_same ? 'same' : 'DIFFERENT'}: ${path.basename(project)}, ${format}${compiler ? `, ${compiler}` : ''}: ${expected.length - 1} lines, ${official.seconds.toFixed(1)} s and ${ours.seconds.toFixed(1)} s`);
			if (is_same) continue;
			failed = true;
			if (ours.status !== official.status) console.log(`  exit ${official.status} and ${ours.status}`);
			for (const line of missing.slice(0, 20)) console.log(`  - ${line}`);
			for (const line of extra.slice(0, 20)) console.log(`  + ${line}`);
		}
	}
}

// `--no-tsconfig`. `svelte-check` only has it with TypeScript 6, so it gets a copy of the project with that one.
if (!args.length) {
	const copy = path.join(fixtures, '.loose');
	fs.rmSync(copy, { recursive: true, force: true });
	fs.cpSync(path.join(fixtures, 'loose'), copy, { recursive: true, filter: (from) => !from.includes(path.join('loose', 'node_modules')) });
	for (const [name, from] of [['svelte-check', 'svelte-check'], ['typescript', 'typescript6']]) {
		fs.cpSync(path.join(fixtures, 'node_modules', from), path.join(copy, 'node_modules', name), { recursive: true });
	}
	const cases = [
		['', []],
		['', ['--ignore', 'ignored,**/generated']],
		['', ['--ignore', 'deep/**,src/In.svelte,js']],
		['', ['--diagnostic-sources', 'svelte']],
		// The nearest tsconfig is above it, and doesn't count.
		['other', []],
		['src', []]
	];
	for (const [folder, more] of cases) {
		const options = ['--no-tsconfig', '--output', 'machine-verbose', ...more];
		const project = path.join(fixtures, 'loose', folder);
		const official = await run(process.execPath, [path.join(copy, 'node_modules/svelte-check/bin/svelte-check'), ...options], path.join(copy, folder));
		const expected = pieces(official.text.replaceAll('.loose', 'loose'), 'machine');
		for (const compiler of compilers) {
			const ours = await run(path.join(root, 'out/runes'), ['check', ...options, '--typescript', compiler], project);
			const actual = pieces(ours.text, 'machine');
			const is_same = expected.join('\n') === actual.join('\n') && ours.status === official.status;
			console.log(`${is_same ? 'same' : 'DIFFERENT'}: loose/${folder} ${options.join(' ')}, ${compiler}: ${expected.length - 1} lines`);
			if (is_same) continue;
			failed = true;
			for (const line of expected) if (!actual.includes(line)) console.log(`  - ${line}`);
			for (const line of actual) if (!expected.includes(line)) console.log(`  + ${line}`);
		}
	}
	fs.rmSync(copy, { recursive: true });

	// Two checks at once can have other components, and TypeScript reads their list later. So none may change that of another.
	const home = path.join(fixtures, 'node_modules/.runes');
	const lists = () => fs.readdirSync(home).filter((name) => /^loose\..*\.json$/.test(name)).map((name) => [name, fs.readFileSync(path.join(home, name), 'utf8')]);
	const check = (more) => run(path.join(root, 'out/runes'), ['check', '--no-tsconfig', '--typescript', compilers[0], ...more], path.join(fixtures, 'loose'));
	await check([]);
	const before = lists();
	await check(['--ignore', 'other/Out.svelte']);
	const after = new Map(lists());
	const is_kept = before.length > 0 && before.every(([name, text]) => after.get(name) === text);
	console.log(`${is_kept ? 'same' : 'DIFFERENT'}: loose, a list of components after a check with another one`);
	if (!is_kept) failed = true;

	// A list from long ago that is used again has to look new, or another check takes it away.
	for (const [name] of lists()) fs.utimesSync(path.join(home, name), 1, 1);
	await check([]);
	const is_new = lists().filter(([name]) => fs.statSync(path.join(home, name)).mtimeMs > 1000).length === 1;
	console.log(`${is_new ? 'same' : 'DIFFERENT'}: loose, the time of a list that is used again`);
	if (!is_new) failed = true;
}

// Projects whose expected output is checked directly (Blood scripts, and adjacent `.svelte.d.ts` + relative `types`).
if (!args.length) {
	for (const name of ['blood', 'declarations/app']) {
		const project = path.join(fixtures, name);
		const expected = fs.readFileSync(path.join(project, 'expected.txt'), 'utf8').replaceAll('"src/', JSON.stringify(`src${path.sep}`).slice(0, -1));
		for (const compiler of compilers) {
			const { text } = await run(path.join(root, 'out/runes'), ['check', '--output', 'machine', '--typescript', compiler], project);
			const actual = text.replace(/^\d+ /gm, '').replace(/^START.*\n/m, '');
			console.log(`${actual === expected ? 'same' : 'DIFFERENT'}: ${name}, ${compiler}`);
			if (actual === expected) continue;
			failed = true;
			console.log(actual);
		}
	}
}
process.exit(failed ? 1 : 0);
