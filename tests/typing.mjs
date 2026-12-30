// Types components letter by letter into the converter that TypeScript starts, which must not stop at any of them,
// and must give a map that TypeScript takes: ranges in order, and copies that are the same on both sides. The same
// texts go through `runes lsp` without TypeScript, which compiles them, and answers
// about each.
// usage: node tests/typing.mjs DIR|FILE... [--every N]. Needs out/runes.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from './lsp-client.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--every');
const every = at < 0 ? 1 : Number(args.splice(at, 2)[1]);
const runes = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'out/runes');
const files = args.flatMap((name) => (fs.statSync(name).isFile() ? [name] : fs.readdirSync(name, { recursive: true }).filter((file) => file.endsWith('.svelte') && !file.includes('node_modules')).map((file) => path.join(name, file)))).filter((file) => fs.statSync(file).isFile()).sort();

/** Every text that is there while someone types a file from the start, and while one inserts a tag at its end. */
function* states() {
	let index = 0;
	for (const file of files) {
		const text = fs.readFileSync(file, 'utf8');
		for (let end = 1; end <= text.length; end++) {
			if (index++ % every || /[\ud800-\udbff]/.test(text[end - 1])) continue;
			yield { name: `${file}, ${end} characters`, text: text.slice(0, end), end };
			// What comes after the line stays, as when it is typed in the middle.
			const next = text.indexOf('\n', end);
			if (next > end) yield { name: `${file}, ${end} characters and the lines after`, text: text.slice(0, end) + text.slice(next), end };
		}
	}
}

const queue = states();
let count = 0;
const wrong = [];

function check(text, { result, error }) {
	if (error) return error.message;
	const [source, code] = [Buffer.from(text), Buffer.from(result.text)];
	let last = 0;
	for (const [start, length, from, original, kind] of result.mappings) {
		if (start < last || start + length > code.length || from + original > source.length) return `a range is out of order: ${[start, length, from, original]}`;
		if (kind === 0 && !code.subarray(start, start + length).equals(source.subarray(from, from + original))) return `a copy differs: ${[start, length, from, original]}`;
		last = start + length;
	}
}

/** One converter. If it stops, another one goes on. */
async function work() {
	for (;;) {
		const child = spawn(runes, ['mapper'], { stdio: ['pipe', 'pipe', 'pipe'] });
		let [input, problem] = [Buffer.alloc(0), ''];
		child.stderr.on('data', (part) => (problem += part));
		child.stdin.on('error', () => {});
		const waiting = new Map();
		let isDone = false;
		const send = () => {
			const { value, done } = queue.next();
			if (done) return (isDone = true);
			const id = ++count;
			waiting.set(id, value);
			const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id, method: 'transform', params: { projectHandle: '', fileName: '/A.svelte', content: value.text } }));
			child.stdin.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]));
		};
		child.stdout.on('data', (part) => {
			input = Buffer.concat([input, part]);
			for (;;) {
				const start = input.indexOf('\r\n\r\n') + 4;
				if (start < 4) break;
				const length = Number(/\d+/.exec(input.subarray(0, start))[0]);
				if (input.length < start + length) break;
				const answer = JSON.parse(input.subarray(start, start + length));
				input = input.subarray(start + length);
				const { name, text } = waiting.get(answer.id);
				waiting.delete(answer.id);
				const found = check(text, answer);
				if (found) wrong.push({ name, text, found });
				send();
			}
			if (isDone && !waiting.size) child.stdin.end();
		});
		for (let i = 0; i < 8; i++) send();
		if (!waiting.size) child.stdin.end();
		await new Promise((resolve) => child.on('close', resolve));
		if (!waiting.size) return;
		// One of these made it stop. Which one shows when each is alone.
		for (const { name, text } of waiting.values()) {
			const found = await alone(text);
			if (found) wrong.push({ name, text, found });
		}
	}
}

function alone(text) {
	return new Promise((resolve) => {
		const child = spawn(runes, ['mapper'], { stdio: ['pipe', 'ignore', 'pipe'] });
		let problem = '';
		child.stderr.on('data', (part) => (problem += part));
		child.on('close', (code) => resolve(code ? problem.split('\n')[0] : ''));
		const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'transform', params: { projectHandle: '', fileName: '/A.svelte', content: text } }));
		child.stdin.end(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]));
	});
}

const workers = Math.min(4, os.cpus().length);
await Promise.all(Array.from({ length: workers }, work));

/** Types into a server, which compiles each text, and asks it what an editor asks after each letter. */
async function serve(folder, queue) {
	for (;;) {
		const client = new Client(runes, ['lsp', '--blood', path.join(folder, 'none')], { cwd: folder });
		await client.start();
		const uri = pathToFileURL(path.join(folder, 'A.svelte')).href;
		client.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'svelte', version: 0, text: '' } });
		let current;
		try {
			for (let version = 1; ; version++) {
				const { value, done } = queue.next();
				if (done) return void (await client.stop());
				current = value;
				compiled++;
				const shown = client.next((message) => message.method === 'textDocument/publishDiagnostics' && message.params.version === version, 10000);
				client.notify('textDocument/didChange', { textDocument: { uri, version }, contentChanges: [{ text: value.text }] });
				const before = value.text.slice(0, value.end);
				const about = { textDocument: { uri }, position: { line: before.split('\n').length - 1, character: value.end - before.lastIndexOf('\n') - 1 } };
				const asked = ['textDocument/completion', 'textDocument/linkedEditingRange', 'textDocument/documentSymbol', 'textDocument/foldingRange', 'runes/closeTag', 'runes/syntax', 'textDocument/hover', 'textDocument/documentColor', 'textDocument/references', 'textDocument/documentHighlight', 'textDocument/rename'].map((method) => (method === 'textDocument/rename' ? client.request(method, { ...about, newName: 'other' }).catch(() => null) : client.request(method, about)));
				const [{ params }, ...answers] = await Promise.race([Promise.all([shown.then(() => ({ params: client.diagnostics.get(uri) })), ...asked]), client.closed.then(() => Promise.reject(new Error('it stopped')))]);
				const diagnostics = params.diagnostics.slice(0, 3);
				if (diagnostics.length) answers.push(await Promise.race([client.request('textDocument/codeAction', { textDocument: { uri }, range: diagnostics[0].range, context: { diagnostics } }), client.closed.then(() => Promise.reject(new Error('it stopped')))]));
				const lines = value.text.split('\n');
				const isBad = ({ start, end }) => [start, end].some(({ line, character }) => line >= lines.length || character > lines[line].length) || start.line > end.line || (start.line === end.line && start.character > end.character);
				const ranges = JSON.stringify(answers).match(/\{"start":\{[^}]*\},"end":\{[^}]*\}\}/g) ?? [];
				if (ranges.some((range) => isBad(JSON.parse(range)))) wrong.push({ ...value, found: 'the server: a range is not in the text' });
			}
		} catch (error) {
			client.child.kill('SIGKILL');
			wrong.push({ ...current, found: `the server: ${client.errors.split('\n')[0] || error.message}` });
		}
	}
}
let compiled = 0;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'runes-typing-'));
// A Svelte, but no TypeScript.
fs.mkdirSync(path.join(folder, 'node_modules/svelte'), { recursive: true });
fs.writeFileSync(path.join(folder, 'node_modules/svelte/package.json'), '{ "version": "5.63.0" }');
const texts = states();
await Promise.all(Array.from({ length: workers }, () => serve(folder, texts)));
fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });

const kinds = new Map();
for (const item of wrong) kinds.set(item.found.replace(/\d{2,}/g, 'N'), [...(kinds.get(item.found.replace(/\d{2,}/g, 'N')) ?? []), item]);
for (const items of kinds.values()) console.log(`${items.length} times: ${items[0].found}\n  first in ${items[0].name}: …${JSON.stringify(items[0].text.slice(-80))}`);
console.log(`${count} texts converted and ${compiled} compiled, of ${files.length} components, ${wrong.length} wrong`);
process.exit(wrong.length ? 1 : 0);
