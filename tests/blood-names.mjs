// Gives every name in the components with Blood of the tests another one, each component by itself. Blood checks the
// result, so a use that keeps the old name, or one that means something else, is an error.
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
let changed = 0;
const is_blood = (text) => text.includes('<script lang="blood">');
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
			changed++;
			const after = apply(text, changes[here]);
			const problems = await blood.check(after);
			if (JSON.stringify(problems) !== JSON.stringify(before) || events(after) !== events(text)) wrong.push(`${name}, ${match[0]} at ${place(text, match.index).line + 1}: ${problems.join('; ') || 'an event has another name'}`);
		}
		client.notify('textDocument/didClose', { textDocument: { uri: here } });
	}
	await Promise.all([client.stop(), blood.stop()]);
}

const components = ['tests/blood/src', 'tests/check/blood/src', 'tests/check/names', 'docs/examples'].flatMap((folder) => fs.readdirSync(path.join(root, folder)).map((name) => path.join(root, folder, name))).filter((file) => file.endsWith('.svelte') && is_blood(fs.readFileSync(file, 'utf8')));
const queue = [...components];
await Promise.all([1, 2, 3].map(() => alone(queue)));

for (const line of wrong) console.log(`WRONG: ${line}`);
for (const [reason, names] of reasons) console.log(`refused ${names.length} times: ${reason} (${[...new Set(names)].slice(0, 6).join(', ')})`);
console.log(`${components.length} components: ${changed} names changed. ${wrong.length} wrong`);
process.exit(wrong.length || (!only && !changed) ? 1 : 0);
