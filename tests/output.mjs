// Compares the JavaScript that we compile components to with what Svelte does, byte for byte.
// usage: node tests/output.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... [--phase client|client-dev|client-sync|client-element|client-renderer|client-options|client-module] [--show N] [--sample N] [--known N] [--list] [--javascript]
// `client-options` turns on all options that only change the output, and `client-module` compiles
// JavaScript files, as for `.svelte.js`. Svelte runs with `runes: true`, since we only have runes mode. --sample takes every Nth file,
// --list prints only the names of the files that differ, and --javascript leaves out files with
// TypeScript. The results stay in out/PHASE.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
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
const phase = option('--phase', 'client');
const show = +option('--show', 3);
const sample = +option('--sample', 1);
// The number of differences that are left for now.
const known = +option('--known', 0);
const list = flag('--list');
const javascript = flag('--javascript');
const is_module = phase.endsWith('-module');
const [svelte, ...inputs] = args;
const { compile, compileModule } = await import(pathToFileURL(path.join(path.resolve(svelte), 'src/compiler/index.js')));

let files = [];
const add = (file) => {
	if (file.startsWith('@')) return fs.readFileSync(file.slice(1), 'utf8').split('\n').filter(Boolean).forEach(add);
	if (!fs.statSync(file).isDirectory()) return files.push(path.resolve(file));
	for (const entry of fs.readdirSync(file, { withFileTypes: true, recursive: true })) {
		if (entry.isFile() && entry.name.endsWith(is_module ? '.js' : '.svelte')) files.push(path.resolve(entry.parentPath, entry.name));
	}
};
inputs.forEach(add);
// Loose mode is for editors, and they don't compile. Files that ask for legacy mode are left out too.
const is_wanted = (file) => {
	const source = fs.readFileSync(file, 'utf8');
	return !file.includes('/loose-') && !/<svelte:options[^>]* runes=\{false\}/.test(source) && !(javascript && /lang=["']?ts/.test(source));
};
files = files.filter(is_wanted).sort().filter((_, i) => i % sample === 0);

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'out', phase);
await runPhase(phase, files, out);

const generate = phase.startsWith('server') ? 'server' : 'client';
const options = { dev: phase.endsWith('-dev'), generate, experimental: { async: !phase.endsWith('-sync') } };
if (!is_module) options.runes = true;
if (phase.endsWith('-element')) options.customElement = true;
if (phase.endsWith('-renderer')) options.experimental.customRenderer = 'renderer';
if (phase.endsWith('-options')) {
	Object.assign(options, { css: 'injected', hmr: true, preserveComments: true, preserveWhitespace: true, fragments: 'tree', discloseVersion: false });
	options.compatibility = { componentApi: 4 };
}
const count = { same: 0, 'same error': 0, 'different error': 0, different: 0, crash: 0 };
const shown = [];
for (const [i, file] of files.entries()) {
	const source = fs.readFileSync(file, 'utf8');
	let expected;
	try {
		expected = (is_module ? compileModule : compile)(source, { ...options, filename: file }).js.code;
	} catch (error) {
		if (!error.code) throw error;
		expected = `error ${error.code}`;
	}
	const crash = path.join(out, `${i}.crash`);
	const actual = fs.existsSync(crash) ? 'crash' : fs.readFileSync(path.join(out, `${i}`), 'utf8');
	let result = actual === expected ? 'same' : 'different';
	if (actual === 'crash') result = 'crash';
	else if (expected.startsWith('error ') || actual.startsWith('error ')) {
		result = actual.split(' ', 2).join(' ') === expected ? 'same error' : 'different error';
	}
	count[result]++;
	if (result.startsWith('same')) continue;
	if (list) console.log(`${result}\t${i}\t${path.relative(process.cwd(), file)}`);
	else if (shown.length < show) shown.push([result, i, file, expected]);
}
for (const [result, i, file, expected] of shown) {
	console.log(`\n--- ${result}: ${i} ${path.relative(process.cwd(), file)}`);
	const ours = path.join(out, result === 'crash' ? `${i}.crash` : `${i}`);
	if (result === 'crash') console.log(fs.readFileSync(ours, 'utf8').split('\n').slice(0, 12).join('\n'));
	else console.log(spawnSync('diff', ['-U2', '-', ours], { input: expected, encoding: 'utf8' }).stdout.split('\n').slice(2, 60).join('\n'));
}
console.log(`${files.length} files: ${Object.entries(count).map(([name, n]) => `${n} ${name}`).join(', ')}`);
const failures = count.different + count.crash + count['different error'];
if (failures > known) process.exitCode = 1;
else if (failures < known) console.log(`Only ${failures} differences are left. Lower --known to that.`);
