// Compares the JavaScript that we compile components to, and its source map, with what Svelte does.
// usage: node tests/output.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... [--phase (client|server)[-legacy][-dev|-sync|-element|-renderer|-options|-module]] [--show N] [--sample N] [--known N] [--list] [--javascript]
// `client-options` turns on all options that only change the output, and `client-module` compiles
// JavaScript files, as for `.svelte.js`. With `-legacy` each component
// shows if it has runes, and `accessors` and `immutable` are among the options of `-options`. Without it,
// Svelte runs with `runes: true`. --sample takes every Nth file,
// --list prints only the names of the files that differ, and --javascript leaves out files with
// TypeScript. The results stay in out/PHASE.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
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
const is_legacy = phase.includes('-legacy');
const [svelte, ...inputs] = args;
const { compile, compileModule } = await import(pathToFileURL(path.join(path.resolve(svelte), 'src/compiler/index.js')));

const { decode } = createRequire(path.join(path.resolve(svelte), 'package.json'))('@jridgewell/sourcemap-codec');

let files = [];
const add = (file) => {
	if (file.startsWith('@')) return fs.readFileSync(file.slice(1), 'utf8').split('\n').filter(Boolean).forEach(add);
	if (!fs.statSync(file).isDirectory()) return files.push(path.resolve(file));
	for (const entry of fs.readdirSync(file, { withFileTypes: true, recursive: true })) {
		if (entry.isFile() && entry.name.endsWith(is_module ? '.js' : '.svelte')) files.push(path.resolve(entry.parentPath, entry.name));
	}
};
inputs.forEach(add);
// Loose mode is for editors, and they don't compile. Without `-legacy`, files that ask for legacy mode are left out too.
const is_wanted = (file) => {
	const source = fs.readFileSync(file, 'utf8');
	return !file.includes('/loose-') && !file.includes('/_output/') && (is_legacy || !/<svelte:options[^>]* runes=\{false\}/.test(source)) && !(javascript && /lang=["']?ts/.test(source));
};
files = files.filter(is_wanted).sort().filter((_, i) => i % sample === 0);

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'out', phase);
await runPhase(phase, files, out);

const generate = phase.startsWith('server') ? 'server' : 'client';
const options = { dev: phase.endsWith('-dev'), generate, experimental: { async: !phase.endsWith('-sync') } };
if (!is_module && !is_legacy) options.runes = true;
if (phase.endsWith('-element')) options.customElement = true;
if (phase.endsWith('-renderer')) options.experimental.customRenderer = 'renderer';
if (phase.endsWith('-options')) {
	Object.assign(options, { css: 'injected', hmr: true, preserveComments: true, preserveWhitespace: true, fragments: 'tree', discloseVersion: false });
	options.compatibility = { componentApi: 4 };
	if (is_legacy) Object.assign(options, { accessors: true, immutable: true });
}
/** One line for each segment of a source map, with the code and the source that start there. */
function describe(mappings, code, source) {
	const [output, input] = [code, source].map((text) => text.split('\n'));
	const text = (lines, line, column) => JSON.stringify(lines[line]?.slice(column, column + 16));
	return decode(mappings).flatMap((line, i) => line.map(([at, , to, column]) => `${i + 1}:${at} ${text(output, i, at)} from ${to + 1}:${column} ${text(input, to, column)}\n`)).join('');
}
const count = { same: 0, 'same error': 0, 'different error': 0, different: 0, 'different map': 0, crash: 0 };
const shown = [];
for (const [i, file] of files.entries()) {
	const source = fs.readFileSync(file, 'utf8');
	let expected;
	let expected_map = '';
	try {
		const { js } = (is_module ? compileModule : compile)(source, { ...options, filename: file });
		expected = js.code;
		expected_map = js.map.mappings;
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
	else if (result === 'same' && fs.readFileSync(path.join(out, `${i}.map`), 'utf8') !== expected_map) result = 'different map';
	count[result]++;
	if (result.startsWith('same')) continue;
	if (list) console.log(`${result}\t${i}\t${path.relative(process.cwd(), file)}`);
	else if (shown.length < show) shown.push([result, i, file, result === 'different map' ? describe(expected_map, expected, source) : expected]);
}
for (const [result, i, file, expected] of shown) {
	console.log(`\n--- ${result}: ${i} ${path.relative(process.cwd(), file)}`);
	let ours = path.join(out, result === 'crash' ? `${i}.crash` : `${i}`);
	if (result === 'different map') {
		const text = describe(fs.readFileSync(`${ours}.map`, 'utf8'), fs.readFileSync(ours, 'utf8'), fs.readFileSync(file, 'utf8'));
		ours += '.segments';
		fs.writeFileSync(ours, text);
	}
	if (result === 'crash') console.log(fs.readFileSync(ours, 'utf8').split('\n').slice(0, 12).join('\n'));
	else console.log(spawnSync('diff', ['-U2', '-', ours], { input: expected, encoding: 'utf8' }).stdout.split('\n').slice(2, 60).join('\n'));
}
console.log(`${files.length} files: ${Object.entries(count).map(([name, n]) => `${n} ${name}`).join(', ')}`);
const failures = count.different + count['different map'] + count.crash + count['different error'];
if (failures > known) process.exitCode = 1;
else if (failures < known) console.log(`Only ${failures} differences are left. Lower --known to that.`);
