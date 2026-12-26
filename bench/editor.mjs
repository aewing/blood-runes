// How long `runes lsp` and `svelte-language-server` take in a project: from a keystroke to the problems, for a
// completion, and from the start to the first types. Also how much memory they need.
// usage: node bench/editor.mjs PROJECT [--rounds N] [--only NAME]. Needs out/runes, the packages of the project with
// `tsrs` and TypeScript 7.1, and `npm ci --prefix tests/lsp --ignore-scripts`. Nothing else should run meanwhile.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from '../tests/lsp-client.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
	const at = args.indexOf(name);
	return at < 0 ? fallback : args.splice(at, 2)[1];
};
const rounds = Number(option('--rounds', 15));
const only = option('--only', '');
const project = path.resolve(args[0]);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const runes = path.join(root, 'out/runes');
const SERVERS = {
	'svelte-language-server': ['node', [path.join(root, 'tests/lsp/node_modules/svelte-language-server/bin/server.js'), '--stdio']],
	'runes lsp, typescript': [runes, ['lsp', '--typescript', fs.existsSync(path.join(project, 'node_modules/@typescript/native')) ? '@typescript/native' : 'typescript']],
	'runes lsp, tsrs': [runes, ['lsp', '--typescript', 'tsrs']]
};

const median = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Components with a script in TypeScript, by size: the largest, one that is larger than 90%, and the median. */
function samples() {
	const found = fs.readdirSync(path.join(project, 'src'), { recursive: true }).filter((name) => name.endsWith('.svelte')).map((name) => path.join(project, 'src', name));
	const typed = found.map((file) => ({ file, text: fs.readFileSync(file, 'utf8') })).filter(({ text }) => /<script lang="ts">\n/.test(text)).sort((a, b) => a.text.length - b.text.length);
	return [typed.at(-1), typed[Math.floor(typed.length * 0.9)], typed[Math.floor(typed.length / 2)]];
}

/** The memory of a program and those that it started, without counting shared pages twice. */
function memory(pid) {
	const parents = new Map();
	for (const name of fs.readdirSync('/proc').filter((entry) => /^\d+$/.test(entry))) {
		try {
			parents.set(Number(name), Number(/\) \S (\d+)/.exec(fs.readFileSync(`/proc/${name}/stat`, 'utf8'))[1]));
		} catch {}
	}
	const all = [pid];
	for (const id of all) for (const [child, parent] of parents) if (parent === id) all.push(child);
	return all.reduce((sum, id) => sum + Number(/^Pss: +(\d+)/m.exec(fs.readFileSync(`/proc/${id}/smaps_rollup`, 'utf8'))[1]), 0) / 1024;
}

const PROBE = '\tconst runesProbe = { alpha: 1 }; const runesNumber: number = ';

async function measure([command, options], files) {
	const client = new Client(command, options, { cwd: project });
	const started = performance.now();
	await client.start({ initializationOptions: { isTrusted: true } });
	const result = { start: 0, problems: [], completion: [] };
	const versions = new Map();
	for (const [i, { file, text }] of files.entries()) {
		const uri = pathToFileURL(file).href;
		const [head, rest] = [text.slice(0, text.indexOf('<script lang="ts">\n') + 19), text.slice(text.indexOf('<script lang="ts">\n') + 19)];
		const line = head.split('\n').length - 1;
		const write = (value) => `${head}${PROBE}${value};\n${rest}`;
		// The error of the probe is there or not.
		const shown = (wanted) => client.next((message) => message.method === 'textDocument/publishDiagnostics' && decodeURIComponent(message.params.uri) === decodeURIComponent(uri) && message.params.diagnostics.some((item) => Number(item.code) === 2322 && item.range.start.line === line) === wanted, 60000).catch((error) => Promise.reject(new Error(`${error.message}\n${client.log.slice(0, 3).join('\n')}`)));
		const change = (range, value) => {
			versions.set(uri, versions.get(uri) + 1);
			client.notify('textDocument/didChange', { textDocument: { uri, version: versions.get(uri) }, contentChanges: [{ range, text: value }] });
		};
		versions.set(uri, 1);
		const first = shown(true);
		client.notify('textDocument/didOpen', { textDocument: { uri, languageId: 'svelte', version: 1, text: write("''") } });
		await first;
		if (i === 0) result.start = performance.now() - started;
		await sleep(1500);
		const place = (from, to) => ({ start: { line, character: PROBE.length + from }, end: { line, character: PROBE.length + to } });
		const [times, completions] = [[], []];
		for (let round = 0; round < rounds; round++) {
			const isWrong = round % 2 === 1;
			const next = shown(isWrong);
			const at = performance.now();
			change(place(0, 2), isWrong ? "''" : '12');
			await next;
			times.push(performance.now() - at);
			await sleep(150);
		}
		change(place(0, 2), 'runesProbe');
		await sleep(1000);
		for (let round = 0; round < rounds; round++) {
			const at = performance.now();
			change(place(10, 10), '.');
			const answer = await client.request('textDocument/completion', { textDocument: { uri }, position: place(11, 11).start, context: { triggerKind: 2, triggerCharacter: '.' } });
			completions.push(performance.now() - at);
			if (!(answer?.items ?? answer).some((item) => item.label === 'alpha')) throw new Error('the completion is wrong');
			change(place(10, 11), '');
			await sleep(150);
		}
		result.problems.push(median(times));
		result.completion.push(median(completions));
	}
	await sleep(1000);
	result.memory = memory(client.child.pid);
	await client.stop();
	return result;
}

const files = samples();
console.log(`${os.cpus().length} threads of ${os.cpus()[0].model}, Node ${process.version}, medians of ${rounds}`);
console.log(`components: ${files.map(({ file, text }) => `${path.relative(project, file)} (${text.split('\n').length} lines)`).join(', ')}`);
for (const [name, server] of Object.entries(SERVERS)) {
	if (only && !name.includes(only)) continue;
	const { start, problems, completion, memory } = await measure(server, files);
	const list = (times) => times.map((time) => time.toFixed(0)).join(' / ');
	console.log(`${name}: first types ${(start / 1000).toFixed(1)} s, problems ${list(problems)} ms, completion ${list(completion)} ms, memory ${memory.toFixed(0)} MB`);
}
process.exit(0);
