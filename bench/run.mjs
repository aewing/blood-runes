// Times this compiler and Svelte's on the components of published libraries.
// usage: npm ci --prefix bench --ignore-scripts && tools/build-wasm.sh && blood build runes.cli.main --release -o out/runes
//        node bench/run.mjs [--rounds N] [--json FILE]
// Every number is from processes of its own that take turns, because a build compiles each file once and
// JavaScript that has run for a while is faster than that. Shown are the median and the range.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const compilers = { svelte: path.join(here, 'node_modules/svelte/compiler/index.js'), runes: path.join(root, 'npm/src/index.js') };
const [task, ...args] = process.argv.slice(2);

/** Whether a compiler takes a file with all the options that are timed. */
const load = async (name) => {
	const { default: common, ...named } = await import(compilers[name]);
	return named.compile ?? common.compile;
};
const options = (filename, generate) => ({ filename, generate, runes: true, experimental: { async: true } });
const read = (folder) => fs.readdirSync(folder).sort().map((name) => [name, fs.readFileSync(path.join(folder, name), 'utf8')]);

if (task === 'pass') {
	// one process: load the compiler, then compile everything `passes` times
	const [name, folder, generate, passes, out] = args;
	const files = read(folder);
	const start = performance.now();
	const compile = await load(name);
	compile('<p>{1}</p>', options('a.svelte', generate));
	const times = [performance.now() - start];
	for (let i = 0; i < +passes; i++) {
		const before = performance.now();
		for (const [file, source] of files) {
			const { js, css } = compile(source, options(file, generate));
			if (!js.code || !js.map) throw new Error(file);
			if (out) {
				fs.writeFileSync(path.join(out, `${file}.js`), js.code);
				if (css) fs.writeFileSync(path.join(out, `${file}.css`), css.code);
			}
		}
		times.push(performance.now() - before);
	}
	console.log(JSON.stringify({ times, memory: process.resourceUsage().maxRSS * 1024 }));
} else {
	const option = (name, value) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : value);
	const rounds = +option('--rounds', 9);
	const warm_rounds = Math.min(rounds, 5);
	const work = fs.mkdtempSync(path.join(os.tmpdir(), 'runes-bench-'));
	const folder = path.join(work, 'in');
	const out = path.join(work, 'out');
	fs.mkdirSync(folder);

	const [theirs, ours] = [await load('svelte'), await load('runes')];
	let lines = 0;
	let bytes = 0;
	let left_out = 0;
	const { dependencies } = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
	for (const library of Object.keys(dependencies).filter((name) => name !== 'svelte')) {
		const base = path.join(here, 'node_modules', library);
		for (const file of fs.readdirSync(base, { recursive: true }).filter((name) => name.endsWith('.svelte')).sort()) {
			const source = fs.readFileSync(path.join(base, file), 'utf8');
			const results = [theirs, ours].map((compile) => {
				try {
					return ['client', 'server'].map((generate) => compile(source, options('a.svelte', generate)).js.code).join();
				} catch (error) {
					return error.code;
				}
			});
			if (results[0] !== results[1]) throw new Error(`the compilers disagree about ${library}/${file}`);
			// old syntax is an error in runes mode
			if (/^[a-z_]+$/.test(results[0])) {
				left_out++;
				continue;
			}
			lines += source.split('\n').length;
			bytes += source.length;
			fs.writeFileSync(path.join(folder, `${library}-${file}`.replace(/[@/\\]/g, '_')), source);
		}
	}
	const files = fs.readdirSync(folder).length;

	const child = (command, list) => {
		const start = performance.now();
		const result = spawnSync(command, list, { encoding: 'utf8', maxBuffer: 1 << 26 });
		if (result.status) throw new Error(result.stderr || `${command} failed`);
		return { ...result, wall: performance.now() - start };
	};
	const pass = (name, generate, passes, ...rest) => JSON.parse(child(process.execPath, [fileURLToPath(import.meta.url), 'pass', name, folder, generate, passes, ...rest]).stdout);
	const samples = {};
	const add = (key, name, value) => ((samples[key] ??= {})[name] ??= []).push(value);
	const command = path.join(root, 'out/runes');
	const has_command = fs.existsSync(command);
	const fresh = () => {
		fs.rmSync(out, { recursive: true, force: true });
		fs.mkdirSync(out);
	};
	for (let round = 0; round < rounds; round++) {
		const names = round % 2 ? ['runes', 'svelte'] : ['svelte', 'runes'];
		for (const name of names) {
			const client = pass(name, 'client', 1);
			add('start', name, client.times[0]);
			add('client', name, client.times[1]);
			add('memory', name, client.memory / 1e6);
			add('server', name, pass(name, 'server', 1).times[1]);
			if (round < warm_rounds) add('warm', name, pass(name, 'client', 12).times.at(-1));
		}
		// whole commands, with starting up, reading and writing
		fresh();
		add('folder', 'svelte', child(process.execPath, [fileURLToPath(import.meta.url), 'pass', 'svelte', folder, 'client', 1, out]).wall);
		if (has_command) {
			fresh();
			add('folder', 'runes', child(command, [folder, '--out', out, '--async', '--quiet', '--sourcemap']).wall);
			if (os.platform() === 'linux') {
				fresh();
				add('one_thread', 'runes', child('taskset', ['-c', '0', command, folder, '--out', out, '--async', '--quiet', '--sourcemap']).wall);
			}
		}
	}
	// both read, compile and write the same things, and Svelte's compiler has one thread
	if (samples.one_thread) samples.one_thread.svelte = samples.folder.svelte;
	fs.rmSync(work, { recursive: true });

	const summary = (values) => {
		const sorted = [...values].sort((a, b) => a - b);
		return { median: +sorted[sorted.length >> 1].toFixed(1), low: +sorted[0].toFixed(1), high: +sorted.at(-1).toFixed(1) };
	};
	const results = Object.fromEntries(Object.entries(samples).map(([key, by]) => [key, Object.fromEntries(Object.entries(by).map(([name, values]) => [name, summary(values)]))]));
	const about = {
		date: new Date().toISOString().slice(0, 10),
		machine: `${os.cpus()[0].model.trim()}, ${os.availableParallelism()} threads, ${os.platform()} ${os.arch()}`,
		node: process.version,
		svelte: dependencies.svelte,
		files,
		lines,
		bytes,
		left_out,
		rounds,
		warm_rounds,
		wasm: fs.statSync(path.join(root, 'npm/dist/runes.wasm')).size
	};
	const to = option('--json');
	if (to) fs.writeFileSync(to, JSON.stringify({ about, results }, null, '\t') + '\n');
	console.log(about);
	const names = { client: 'compile once, browser (ms)', server: 'compile once, server (ms)', warm: 'after 11 passes, browser (ms)', start: 'load the compiler (ms)', memory: 'peak memory (MB)', folder: 'folder to folder, native command (ms)', one_thread: 'the same on one thread (ms)' };
	const show = ({ median, low, high } = {}) => (median === undefined ? '-' : `${median} (${low} to ${high})`).padEnd(28);
	for (const [key, label] of Object.entries(names)) {
		if (!results[key]) continue;
		const { svelte, runes } = results[key];
		console.log(label.padEnd(40), show(svelte), show(runes), runes ? `${(svelte.median / runes.median).toFixed(1)}x` : '');
	}
}
