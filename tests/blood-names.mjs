// Gives every name in every component with Blood of the tests another one, and lets Blood check what comes of it:
// a use that keeps the old name, or one that means something else, is an error there.
// usage: node tests/blood-names.mjs. Needs out/runes, Blood, and `npm ci --prefix tests/check --ignore-scripts`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from './lsp-client.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const project = path.join(root, 'tests/check/blood');
const files = ['tests/blood/src', 'tests/check/blood/src', 'docs/examples'].flatMap((folder) => (fs.existsSync(path.join(root, folder)) ? fs.readdirSync(path.join(root, folder)).map((name) => path.join(root, folder, name)) : [])).filter((file) => file.endsWith('.svelte') && fs.readFileSync(file, 'utf8').includes('lang="blood"'));
const wrong = [];
const counts = { renamed: 0, refused: 0 };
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

async function work(queue) {
	const client = new Client(path.join(root, 'out/runes'), ['lsp'], { cwd: project });
	await client.start();
	for (let file; (file = queue.shift()); ) {
		const name = path.relative(root, file).replaceAll('/', '_').replace('.svelte', '');
		const [here, there] = [`${name}.svelte`, `${name}_new.svelte`].map((name) => pathToFileURL(path.join(project, 'src', name)).href);
		const text = fs.readFileSync(file, 'utf8');
		client.notify('textDocument/didOpen', { textDocument: { uri: here, languageId: 'svelte', version: 1, text } });
		client.notify('textDocument/didOpen', { textDocument: { uri: there, languageId: 'svelte', version: 0, text: '' } });
		let version = 0;
		const check = async (text) => {
			version++;
			const shown = client.next((message) => message.method === 'textDocument/publishDiagnostics' && message.params.uri === there && message.params.version === version && message);
			client.notify('textDocument/didChange', { textDocument: { uri: there, version }, contentChanges: [{ text }] });
			await shown;
			// Accessibility and unused styles have nothing to do with names.
			return client.diagnostics.get(there).diagnostics.filter((item) => item.severity === 1).map((item) => `${item.range.start.line + 1} ${item.source} ${item.code}: ${item.message}`);
		};
		const before = await check(text);
		const seen = new Set();
		for (const match of text.matchAll(/[A-Za-z_]\w*/g)) {
			// The name of an element is no name of Blood.
			if (/<\/?$/.test(text.slice(0, match.index)) && /^[a-z]/.test(match[0])) continue;
			const newName = /^[A-Z]/.test(match[0]) ? 'Qqq' : 'qqq';
			const edit = await client.request('textDocument/rename', { textDocument: { uri: here }, position: place(text, match.index), newName }).catch((error) => error.message.replace('textDocument/rename: ', ''));
			if (typeof edit === 'string') {
				counts.refused++;
				const reason = edit.replace(/`[^`]*`/g, '`…`');
				reasons.set(reason, [...(reasons.get(reason) ?? []), `${name}: ${match[0]}`]);
				continue;
			}
			const changes = edit && (edit.changes ?? Object.fromEntries(edit.documentChanges.map((change) => [change.textDocument.uri, change.edits])));
			const key = JSON.stringify(changes);
			if (!changes?.[here] || seen.has(key)) continue;
			seen.add(key);
			counts.renamed++;
			const after = await check(apply(text, changes[here]));
			if (JSON.stringify(after) !== JSON.stringify(before)) wrong.push(`${name}, ${match[0]} at ${place(text, match.index).line + 1}: ${after.join('; ')}`);
		}
		for (const uri of [here, there]) client.notify('textDocument/didClose', { textDocument: { uri } });
	}
	await client.stop();
}

const queue = [...files];
await Promise.all([1, 2, 3].map(() => work(queue)));
for (const line of wrong) console.log(`WRONG: ${line}`);
for (const [reason, names] of reasons) console.log(`refused ${names.length} times: ${reason} (${names.slice(0, 4).join(', ')})`);
console.log(`${files.length} components: ${counts.renamed} names changed, ${wrong.length} of them wrong`);
process.exit(wrong.length || !counts.renamed ? 1 : 0);
