// Compares what `migrate` makes of components with what Svelte makes of them: the code, and what it prints.
// Each file is migrated with and without a file name, and with and without `use_ts`.
// usage: node tests/migrate.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... [--sample N] [--show N] [--damage] [--seed N]
// `--damage` migrates copies of the files with small random changes.
// Build npm/dist/runes.wasm first. Several workers share the files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { damaged, random } from './damage.mjs';

const args = isMainThread ? process.argv.slice(2) : workerData.args;
const option = (name, value) => {
	const at = args.indexOf(name);
	return at < 0 ? value : args.splice(at, 2)[1];
};

if (isMainThread) {
	const all = [...args];
	const show = +option('--show', 3);
	const workers = Math.min(4, Math.max(1, Math.floor(os.freemem() / 2e9)));
	const count = {};
	const shown = [];
	await Promise.all(
		Array.from({ length: workers }, (_, part) => {
			const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { args: all, part, workers } });
			worker.on('message', ({ results, text }) => {
				for (const result of results) count[result] = (count[result] ?? 0) + 1;
				if (text) shown.push(text);
			});
			return new Promise((done, fail) => worker.on('exit', done).on('error', fail));
		})
	);
	for (const text of shown.sort((a, b) => a.length - b.length).slice(0, show)) console.log(text);
	console.log(count);
	if (count.different) process.exitCode = 1;
} else {
	option('--show');
	const sample = +option('--sample', 1);
	const seed = +option('--seed', 1);
	const damage = args.includes('--damage');
	if (damage) args.splice(args.indexOf('--damage'), 1);
	const [svelte, ...inputs] = args;
	const theirs = await import(pathToFileURL(path.resolve(svelte, 'src/compiler/index.js')).href);
	const ours = await import('../npm/src/index.js');

	let files = [];
	for (const input of inputs) {
		if (input.startsWith('@')) files.push(...fs.readFileSync(input.slice(1), 'utf8').split('\n').filter(Boolean));
		else if (!fs.statSync(input).isDirectory()) files.push(path.resolve(input));
		else for (const entry of fs.readdirSync(input, { withFileTypes: true, recursive: true })) {
			if (entry.isFile() && /\.svelte$/.test(entry.name)) files.push(path.resolve(entry.parentPath, entry.name));
		}
	}
	// Svelte's own tests write there
	files = files.filter((file) => !/\/_output\/|\/_actual\.svelte$/.test(file)).sort().filter((_, i) => i % sample === 0);

	/** The code and all that is printed, as text. */
	const describe = (migrate, source, options) => {
		const printed = [];
		const { log, error } = console;
		const print = (kind) => (...values) => {
			for (const value of values) {
				printed.push(kind, value instanceof Error ? JSON.stringify({ name: value.name, message: value.message, ...value }) : value);
			}
		};
		console.log = print('log');
		console.error = print('error');
		try {
			return [migrate(source, options).code, ...printed].join('\n');
		} catch (error) {
			return `crash ${error.stack}\n${error.cause?.stack}`;
		} finally {
			Object.assign(console, { log, error });
		}
	};

	for (const [i, file] of files.entries()) {
		if (i % workerData.workers !== workerData.part) continue;
		let source = fs.readFileSync(file, 'utf8');
		if (damage) source = damaged(random(seed * 1e6 + i), source);
		const results = [];
		let text;
		for (const options of [{ filename: file }, {}, { filename: file, use_ts: true }, { use_ts: true }]) {
			const expected = describe(theirs.migrate, source, options);
			const actual = describe(ours.migrate, source, options);
			if (expected === actual) {
				const failed = /^<!-- @migration-task Error while migrating Svelte code: /.test(expected);
				results.push(failed ? 'same error' : expected === `${source}` ? 'same, nothing to do' : 'same');
				continue;
			}
			results.push('different');
			const [a, b] = [expected, actual].map((all) => all.split('\n'));
			let line = 0;
			while (a[line] === b[line]) line++;
			const around = (lines) => lines.slice(Math.max(0, line - 1), line + 4).map((text) => text.slice(0, 300)).join('\n');
			text ??= `--- ${file} ${JSON.stringify({ ...options, filename: !!options.filename })} line ${line + 1}\nSvelte:\n${around(a)}\nours:\n${around(b)}\n`;
		}
		parentPort.postMessage({ results, text });
	}
}
