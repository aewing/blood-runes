// Gives every name in the components with Blood of the tests another one, and checks what comes of it.
//
// Alone: each component by itself. Blood checks the result, so a use that keeps the old name, or one that means
// something else, is an error.
//
// Together: each name in the project tests/check/names, where components with Blood and TypeScript use each other
// through aliases, `index.ts` and `import * as`. Blood checks the components that changed. For what they pass to
// each other, each one with Blood gets a twin in TypeScript with the same imports and the same props, made here and
// not by `runes`, and `runes check` has to find all of them.
//
// usage: node tests/blood-names.mjs [WORD]. Needs out/runes, Blood, and `npm ci --prefix tests/check --ignore-scripts`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from './lsp-client.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const runes = path.join(root, 'out/runes');
const only = process.argv[2];
const uri = (file) => pathToFileURL(file).href;
const wrong = [];
const counts = { alone: 0, together: 0 };
const reasons = new Map();

const place = (text, offset) => {
	const before = text.slice(0, offset);
	return { line: before.split('\n').length - 1, character: offset - before.lastIndexOf('\n') - 1 };
};
const apply = (text, edits) => {
	const lines = text.split('\n');
	const offset = ({ line, character }) => lines.slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character;
	let result = text;
	for (const { range, newText } of edits.toSorted((a, b) => offset(b.range.start) - offset(a.range.start))) result = result.slice(0, offset(range.start)) + newText + result.slice(offset(range.end));
	return result;
};

/** What a rename changes, by the address of the file, or nothing if it is refused. */
async function rename(client, address, text, match, name) {
	const newName = /^[A-Z]/.test(match[0]) ? 'Qqq' : 'qqq';
	const edit = await client.request('textDocument/rename', { textDocument: { uri: address }, position: place(text, match.index), newName }).catch((error) => error.message.replace('textDocument/rename: ', ''));
	if (typeof edit === 'string') {
		const reason = edit.replace(/`[^`]*`/g, '`…`').replace(/\b\w+\.svelte/g, '….svelte');
		reasons.set(reason, [...(reasons.get(reason) ?? []), `${name}: ${match[0]}`]);
		return;
	}
	return edit?.changes ?? (edit?.documentChanges && Object.fromEntries(edit.documentChanges.map((change) => [change.textDocument.uri, change.edits])));
}

/** The words of a file that can be names. Those of elements are none. */
const names = (text) => [...text.matchAll(/[A-Za-z_]\w*/g)].filter((match) => !/^(as|import|export|from|event)$/.test(match[0]) && (!only || match[0] === only) && !(/<\/?$/.test(text.slice(0, match.index)) && /^[a-z]/.test(match[0])));

/** What Blood says about texts, one after the other. */
async function judge(folder) {
	const client = new Client(runes, ['lsp'], { cwd: folder });
	await client.start();
	const address = uri(path.join(folder, 'src/Judged.svelte'));
	client.notify('textDocument/didOpen', { textDocument: { uri: address, languageId: 'svelte', version: 0, text: '' } });
	let version = 0;
	const check = async (text) => {
		version++;
		const shown = client.next((message) => message.method === 'textDocument/publishDiagnostics' && message.params.uri === address && message.params.version === version && message);
		client.notify('textDocument/didChange', { textDocument: { uri: address, version }, contentChanges: [{ text }] });
		await shown;
		// Accessibility and unused styles have nothing to do with names.
		return client.diagnostics.get(address).diagnostics.filter((item) => item.severity === 1).map((item) => `${item.range.start.line + 1} ${item.source} ${item.code}: ${item.message}`);
	};
	return { check, stop: () => client.stop() };
}

/** What Blood doesn't check: names of the browser. */
const events = (text) => (text.match(/\bevent(\.\w+)+/g) ?? []).join();

async function alone(queue) {
	const project = path.join(root, 'tests/check/blood');
	const client = new Client(runes, ['lsp'], { cwd: project });
	await client.start();
	const blood = await judge(project);
	for (let file; (file = queue.shift()); ) {
		const name = path.relative(root, file).replaceAll('\\', '/').replaceAll('/', '_').replace('.svelte', '');
		const here = uri(path.join(project, 'src', `${name}.svelte`));
		const text = fs.readFileSync(file, 'utf8');
		client.notify('textDocument/didOpen', { textDocument: { uri: here, languageId: 'svelte', version: 1, text } });
		const before = await blood.check(text);
		const seen = new Set();
		for (const match of names(text)) {
			const changes = await rename(client, here, text, match, name);
			const key = JSON.stringify(changes);
			if (!changes?.[here] || seen.has(key)) continue;
			seen.add(key);
			counts.alone++;
			const after = apply(text, changes[here]);
			const problems = await blood.check(after);
			if (JSON.stringify(problems) !== JSON.stringify(before) || events(after) !== events(text)) wrong.push(`${name}, ${match[0]} at ${place(text, match.index).line + 1}: ${problems.join('; ') || 'an event has another name'}`);
		}
		client.notify('textDocument/didClose', { textDocument: { uri: here } });
	}
	await Promise.all([client.stop(), blood.stop()]);
}

/** A component in TypeScript with the imports of one with Blood, that uses the same components with the same props. */
function twin(text) {
	const script = /<script lang="blood">([^]*?)<\/script>/.exec(text)[1];
	const imports = script.match(/^\s*import .*$/gm) ?? [];
	const template = text.replace(/<script[^]*?<\/script>/, '');
	const spaces = imports.flatMap((line) => /\* as (\w+)/.exec(line)?.[1] ?? []);
	const members = [...text.matchAll(new RegExp(`(?<![\\w.</])(${spaces.join('|') || '$^'})(\\.\\w+)+`, 'g'))].map((match) => match[0]);
	const open = [];
	const uses = [];
	for (let at = 0; at < template.length; at++) {
		const rest = template.slice(at);
		const snippet = /^\{#snippet (\w+)/.exec(rest);
		if (snippet) open.at(-1)?.props.push(snippet[1]);
		if (/^<\/[A-Z\w]*[A-Z]/.test(rest) && /^<\/([A-Z][\w.]*|\w+\.[\w.]+)/.test(rest)) open.pop();
		const tag = /^<([A-Z][\w.]*|\w+\.[\w.]+)/.exec(rest);
		if (!tag) continue;
		const use = { name: tag[1], props: [] };
		uses.push(use);
		at += tag[0].length;
		for (; template[at] !== '>'; at++) {
			if (template[at] === '/' || /\s/.test(template[at])) continue;
			const attribute = /^(?:bind:)?([\w-]+)|^\{(\w+)\}/.exec(template.slice(at));
			use.props.push(attribute[1] ?? attribute[2]);
			at += attribute[0].length;
			if (template[at] === '=') at++;
			if (template[at] === '"') at = template.indexOf('"', at + 1) + 1;
			for (let depth = 0; template[at] === '{' || depth; at++) depth += { '{': 1, '}': -1 }[template[at]] ?? 0;
			at--;
		}
		if (template[at - 1] !== '/') open.push(use);
	}
	return `<script lang="ts">\n${imports.join('\n')}\n\tconst any = null as any;\n\tvoid [${members.join(', ')}];\n</script>\n${uses.map(({ name, props }) => `<${name} ${props.map((prop) => `${prop}={any}`).join(' ')} />\n`).join('')}`;
}

const project = path.join(root, 'tests/check/names');
const files = fs.readdirSync(path.join(project, 'src'), { recursive: true }).map((name) => name.replaceAll('\\', '/')).filter((name) => /\.(svelte|ts)$/.test(name)).sort();
const texts = new Map(files.map((name) => [name, fs.readFileSync(path.join(project, 'src', name), 'utf8')]));
const is_blood = (text) => text.includes('<script lang="blood">');

/** What `runes check` says about the project with other texts, and with the twins. */
async function consider(folder, changed) {
	for (const [name, text] of changed) {
		fs.mkdirSync(path.dirname(path.join(folder, 'src', name)), { recursive: true });
		fs.writeFileSync(path.join(folder, 'src', name), text);
		if (is_blood(text)) fs.writeFileSync(path.join(folder, 'src', name.replace('.svelte', 'Twin.svelte')), twin(text));
	}
	const child = spawn(runes, ['check', '--typescript', 'tsrs', '--output', 'machine', '--threshold', 'error'], { cwd: folder });
	let output = '';
	for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (output += part));
	await new Promise((resolve) => child.on('close', resolve));
	return output.split('\n').filter((line) => / ERROR /.test(line) || !/^\d+ /.test(line)).filter(Boolean).map((line) => line.replace(/^\d+ /, ''));
}

async function together(queue, number) {
	const folder = path.join(root, `tests/check/.names-${number}`);
	fs.mkdirSync(folder, { recursive: true });
	fs.copyFileSync(path.join(project, 'tsconfig.json'), path.join(folder, 'tsconfig.json'));
	const client = new Client(runes, ['lsp'], { cwd: project });
	await client.start();
	for (const [name, text] of texts) client.notify('textDocument/didOpen', { textDocument: { uri: uri(path.join(project, 'src', name)), languageId: name.endsWith('.ts') ? 'typescript' : 'svelte', version: 1, text } });
	const blood = await judge(path.join(root, 'tests/check/blood'));
	const before = await consider(folder, texts);
	if (before.length) wrong.push(`the project has errors before anything changes: ${before.join('; ')}`);
	for (let job; (job = queue.shift()); ) {
		const [name, match] = job;
		const changes = await rename(client, uri(path.join(project, 'src', name)), texts.get(name), match, name);
		const key = JSON.stringify(Object.entries(changes ?? {}).sort());
		if (!changes || seen.has(key)) continue;
		seen.add(key);
		counts.together++;
		const at = `${name}, ${match[0]} at ${place(texts.get(name), match.index).line + 1}`;
		const changed = Object.entries(changes).map(([address, edits]) => {
			const file = path.relative(path.join(project, 'src'), fileURLToPath(address)).replaceAll('\\', '/');
			return [file, apply(texts.get(file), edits)];
		});
		const problems = await consider(folder, changed);
		for (const [file, text] of changed) {
			if (!is_blood(text)) continue;
			problems.push(...(await blood.check(text)).map((problem) => `${file} ${problem}`));
			if (events(text) !== events(texts.get(file))) problems.push(`${file}: an event has another name`);
		}
		if (problems.length) wrong.push(`${at}, in ${changed.map(([file]) => file).join(', ')}: ${problems.join('; ')}`);
		for (const [file] of changed) changed.find(([other]) => other === file)[1] = texts.get(file);
		for (const [file, text] of changed) {
			fs.writeFileSync(path.join(folder, 'src', file), text);
			if (is_blood(text)) fs.writeFileSync(path.join(folder, 'src', file.replace('.svelte', 'Twin.svelte')), twin(text));
		}
	}
	await Promise.all([client.stop(), blood.stop()]);
}

const seen = new Set();
const components = ['tests/blood/src', 'tests/check/blood/src', 'docs/examples'].flatMap((folder) => fs.readdirSync(path.join(root, folder)).map((name) => path.join(root, folder, name))).filter((file) => file.endsWith('.svelte') && is_blood(fs.readFileSync(file, 'utf8')));
const queue = [...components];
await Promise.all([1, 2, 3].map(() => alone(queue)));
const jobs = [...texts].flatMap(([name, text]) => names(text).map((match) => [name, match]));
await Promise.all([1, 2, 3].map((number) => together(jobs, number)));

for (const line of wrong) console.log(`WRONG: ${line}`);
for (const [reason, names] of reasons) console.log(`refused ${names.length} times: ${reason} (${[...new Set(names)].slice(0, 6).join(', ')})`);
console.log(`${components.length} components alone: ${counts.alone} names changed. ${files.length} files together: ${counts.together} names changed. ${wrong.length} wrong`);
process.exit(wrong.length || (!only && (!counts.alone || !counts.together)) ? 1 : 0);
