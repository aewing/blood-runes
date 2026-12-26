// Edits components in `runes lsp` without saving them. The problems that it shows have to be the ones of a new
// `runes check` on files with the same text.
// usage: node tests/lsp.mjs. Needs out/runes, and `npm ci --prefix tests/check --ignore-scripts`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from './lsp-client.mjs';
import { list } from './processes.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fixtures = path.join(root, 'tests/check');
const runes = path.join(root, 'out/runes');
const env = { ...process.env, CLAUDECODE: '', FORCE_COLOR: '', NO_COLOR: '', CI: '' };
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** What a component with a mistake in Blood is for others. */
const ANYTHING = '<script lang="ts">\n\tlet props: any = $props();\n</script>\n';

/**
 * What changes in each project, one after the other: a file and its new text. The last one names files with a
 * syntax error. `tsc` says nothing about types while there is one, and editors go on. After that comes what such a
 * component is for others, if it isn't what it was before. The very last is what Blood says about the types of its
 * code. `runes check` leaves that to the build.
 */
const STEPS = {
	app: [
		['an error in a type', 'src/Fine.svelte', () => '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n{n}\n'],
		['its repair', 'src/Fine.svelte', () => '<script lang="ts">\n\tlet n: string = "";\n</script>\n\n{n}\n'],
		['a warning of the compiler alone', 'src/Fine.svelte', () => '<img src="a.png">\n<style>\n\t.unused { color: red }\n</style>\n'],
		['a syntax error in the template', 'src/Fine.svelte', () => '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n{#if n}\n', ['src/Fine.svelte']],
		['a syntax error in the script', 'src/Fine.svelte', () => '<script lang="ts">\n\tlet n: = 1;\n</script>\n\n{n}\n', ['src/Fine.svelte']],
		['characters outside of ASCII', 'src/Fine.svelte', () => '<script lang="ts">\n\tconst a = "🙂é"; let n: string = 1;\n</script>\n\n<p>🙂é {n.nothing}</p>\n'],
		['a prop that others use', 'src/lib/Child.svelte', (text) => text.replace('value: T;', 'value: T;\n\t\tmore: string;')],
		['a store', 'src/Stores.svelte', (text) => text.replace('writable(1)', '1')],
		['nothing at all', 'src/Fine.svelte', () => '']
	],
	broken: [['a component that was broken', 'src/Broken.svelte', () => '<p>Fine</p>\n']],
	references: [
		['a component of a referenced project', 'lib/src/A.svelte', (text) => `${text}\n<img src="a.png">\n`],
		['a component of the other one', 'app/src/B.svelte', (text) => `${text}\n<img src="a.png">\n`]
	],
	blood: [
		['a prop with another type, in Blood', 'src/Typed.svelte', (text) => text.replace('size: i64', 'size: str'), undefined, undefined, ['3:23 expected `str`, found `u64`', '11:24 expected `i64`, found `str`']],
		['a mistake in Blood', 'src/Counter.svelte', (text) => text.replace('$state(', '$stat('), ['src/Counter.svelte'], ANYTHING],
		['something that Blood components don\'t support', 'src/Counter.svelte', () => '<script lang="blood">\n\tlet count: i64 = $state(0)\n</script>\n\n{#await count}{/await}\n'],
		['the same in one with props', 'src/Typed.svelte', (text) => `${text}{#await points}{/await}\n`]
	]
};

let failed = false;
function check(name, is_right, detail = '') {
	console.log(`${is_right ? 'right' : 'WRONG'}: ${name}`);
	if (is_right) return;
	failed = true;
	console.log(detail);
}

function components(folder) {
	return fs.readdirSync(folder, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile() && entry.name.endsWith('.svelte')).map((entry) => path.join(entry.parentPath, entry.name)).filter((file) => !file.includes('node_modules')).sort();
}

const line = (file, { range, severity, source, code, message }) => JSON.stringify([file, range.start.line, range.start.character, range.end.line, range.end.character, severity, source, code, message]);

/** The problems of all components, from a new check. */
async function fresh(folder, compiler) {
	const child = spawn(runes, ['check', '--output', 'machine-verbose', '--typescript', compiler], { cwd: folder, env });
	let text = '';
	child.stdout.setEncoding('utf8').on('data', (part) => (text += part));
	child.stderr.resume();
	await new Promise((resolve) => child.on('close', resolve));
	const problems = [...text.matchAll(/^\d+ (\{.*\})$/gm)].map(([, json]) => JSON.parse(json)).filter(({ filename }) => filename.endsWith('.svelte'));
	return problems.map(({ filename, type, start, end, ...rest }) => line(filename.replaceAll('\\', '/'), { ...rest, range: { start, end }, severity: type === 'ERROR' ? 1 : 2 })).sort();
}

/** The change from one text to another as an editor sends it: only the part that differs. */
function difference(before, after) {
	let start = 0;
	while (start < before.length && start < after.length && before[start] === after[start]) start++;
	let end = 0;
	while (end < before.length - start && end < after.length - start && before.at(-1 - end) === after.at(-1 - end)) end++;
	const place = (offset) => ({ line: before.slice(0, offset).split('\n').length - 1, character: offset - (before.lastIndexOf('\n', offset - 1) + 1) });
	return { range: { start: place(start), end: place(before.length - end) }, text: after.slice(start, after.length - end) };
}

async function test(project, compiler) {
	const original = path.join(fixtures, project);
	// The text that is open differs from this folder, and the other one has it saved. Both are next to the original,
	// because the packages are found from there.
	const [folder, saved] = ['open', 'saved'].map((kind) => path.join(fixtures, `.lsp-${kind}-${project}-${compiler}`));
	for (const copy of [folder, saved]) {
		fs.rmSync(copy, { recursive: true, force: true, maxRetries: 10 });
		fs.cpSync(original, copy, { recursive: true, filter: (from) => from === original || !from.slice(original.length).includes('node_modules') });
	}
	const client = new Client(runes, ['lsp', '--typescript', compiler], { cwd: folder, env });
	await client.start();
	const uri = (file) => pathToFileURL(file).href;
	const texts = new Map();
	for (const file of components(folder)) {
		texts.set(file, fs.readFileSync(file, 'utf8'));
		client.notify('textDocument/didOpen', { textDocument: { uri: uri(file), languageId: 'svelte', version: 1, text: texts.get(file) } });
	}
	const all = () => {
		const lines = [];
		for (const file of texts.keys()) for (const item of client.diagnostics.get(uri(file))?.diagnostics ?? []) if (item.severity <= 2) lines.push(line(path.relative(folder, file).replaceAll('\\', '/'), item));
		return lines.sort();
	};
	/** What Blood says is known for each file. The rest is compared with a check. */
	const wrong = new Map();
	const isOfBlood = (item) => JSON.parse(item)[6] === 'blood';
	const ofBlood = () => all().filter(isOfBlood).map((item) => JSON.parse(item)).map(([file, line, character, , , , , , message]) => `${file}:${line + 1}:${character + 1} ${message}`).sort().join('\n');
	const expectedOfBlood = () => [...wrong].flatMap(([file, items]) => items.map((item) => `${file}:${item}`)).sort().join('\n');
	const matches = async (name, broken = []) => {
		const started = performance.now();
		let expected = await fresh(saved, compiler);
		let ignores = () => false;
		if (broken.length) {
			// The syntax errors come from this check, and the rest from one without them.
			const isBroken = (item) => broken.includes(JSON.parse(item)[0]);
			const contents = broken.map((name) => [path.join(saved, name), fs.readFileSync(path.join(saved, name), 'utf8')]);
			for (const [file] of contents) fs.writeFileSync(file, sound.get(file) ?? '');
			const others = await fresh(saved, compiler);
			for (const [file, text] of contents) fs.writeFileSync(file, text);
			expected = [...expected.filter(isBroken), ...others.filter((item) => !isBroken(item))].sort();
			// The types in a component with a syntax error are compared with the official server.
			ignores = (item) => isBroken(item) && !expected.includes(item) && typeof JSON.parse(item)[7] === 'number';
		}
		const shown = () => all().filter((item) => !ignores(item) && !isOfBlood(item));
		let took = 0;
		// It goes on as soon as all is right. Blood takes 10 seconds for its first start on a machine that is busy.
		while (performance.now() - started < 30000 && (shown().join('\n') !== expected.join('\n') || ofBlood() !== expectedOfBlood())) await sleep(10);
		await sleep(400);
		const actual = shown();
		if (ofBlood() !== expectedOfBlood()) check(`${project}, ${compiler}: ${name}, in Blood`, false, `expected:\n${expectedOfBlood()}\nactual:\n${ofBlood()}`);
		const only = (some, others) => some.filter((item) => !others.includes(item));
		check(`${project}, ${compiler}: ${name} (${expected.length} problems)`, actual.join('\n') === expected.join('\n'), [...only(expected, actual).map((item) => `  - ${item}`), ...only(actual, expected).map((item) => `  + ${item}`), ...client.log].join('\n'));
	};
	// What a component was like before it was broken.
	const sound = new Map();
	await matches('as opened', project === 'broken' ? ['src/Broken.svelte'] : []);
	let version = 1;
	for (const [name, relative, change, broken, substitute, inBlood = []] of STEPS[project]) {
		const file = path.join(folder, relative);
		const before = texts.get(file);
		const after = change(before);
		if (after === before) throw new Error(`${name}: nothing changed`);
		texts.set(file, after);
		wrong.set(relative, inBlood);
		if (broken && !sound.has(path.join(saved, relative))) sound.set(path.join(saved, relative), substitute ?? before);
		if (!broken) sound.delete(path.join(saved, relative));
		fs.writeFileSync(path.join(saved, relative), after);
		client.notify('textDocument/didChange', { textDocument: { uri: uri(file), version: ++version }, contentChanges: [difference(before, after)] });
		await matches(name, broken);
	}
	check(`${project}, ${compiler}: no file changed`, components(original).every((file) => fs.readFileSync(file, 'utf8') === fs.readFileSync(path.join(folder, path.relative(original, file)), 'utf8')));
	const code = await client.stop();
	check(`${project}, ${compiler}: ends with 0`, code === 0, String(code));
	await sleep(200);
	// On Windows, a process keeps the number of its parent when that is gone.
	const processes = (await list()).filter(({ above, line }) => (above === client.child.pid && /runes|blood|tsrs|tsc|tsgo/.test(line)) || line.includes(folder)).map(({ line }) => line);
	check(`${project}, ${compiler}: nothing stays behind`, processes.length === 0, processes.join('\n'));
	for (const copy of [folder, saved]) fs.rmSync(copy, { recursive: true, force: true, maxRetries: 10 });
}

await Promise.all(Object.keys(STEPS).flatMap((project) => ['tsrs', 'typescript'].map((compiler) => test(project, compiler))));
process.exit(failed ? 1 : 0);
