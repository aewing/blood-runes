// Compares the native command with the official compiler: a folder in one run, for the browser and for
// the server, with the code, the CSS and the mappings. Also checks its version. SVELTE is the path of its package.
//
//   node tests/command.mjs SVELTE DIR...
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [svelte, ...dirs] = process.argv.slice(2);
if (!dirs.length) throw new Error('usage: node tests/command.mjs SVELTE DIR...');
const official = await import(pathToFileURL(path.resolve(svelte, 'src/compiler/index.js')));
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const command = path.join(root, 'out/runes');
const counts = {};
const different = [];
const count = (what) => (counts[what] = (counts[what] ?? 0) + 1);

const { version } = JSON.parse(fs.readFileSync(path.join(root, 'npm/package.json'), 'utf8'));
const shown = execFileSync(command, ['--version'], { encoding: 'utf8' }).trim();
if (shown !== version) different.push(`the command says it is ${shown}, and npm/package.json says ${version}`);

for (const [index, dir] of dirs.entries()) {
	for (const generate of ['client', 'server']) {
		const out = path.join(root, `out/command/${index}-${generate}`);
		fs.rmSync(out, { recursive: true, force: true });
		const flags = ['--async', '--sourcemap', '--quiet', ...(generate === 'server' ? ['--server'] : ['--dev'])];
		const started = performance.now();
		const report = run([dir, '--out', out, ...flags]);
		console.log(`${dir} (${generate}): ${report.trim().split('\n').at(-1)}, ${Math.round(performance.now() - started)} ms`);
		for (const file of fs.readdirSync(dir, { recursive: true })) {
			if (file.split(path.sep).some((part) => part.startsWith('.') || part === 'node_modules')) continue;
			if (/\.svelte$|\.svelte\..*js$/.test(file)) compare(path.join(dir, file), path.join(out, file), generate, report);
		}
	}
}
console.log(counts);
for (const name of different.slice(0, 20)) console.log(name);
process.exit(different.length ? 1 : 0);

// The command fails when a component has an error, and then the report says which.
function run(args) {
	try {
		return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 1e9 }) ?? '';
	} catch (error) {
		if (error.status !== 1) throw error;
		return error.stderr;
	}
}

// The text about a file: its message, then the link if there is one, up to the code around the place.
function reported(report, file) {
	const start = `\n${report}`.indexOf(`\n${file}:`);
	return start < 0 ? '' : report.slice(start).split(/^ *\d+: /m)[0];
}

function compare(file, out, generate, report) {
	const source = fs.readFileSync(file, 'utf8');
	const options = { filename: file, rootDir: '.', generate, dev: generate === 'client', experimental: { async: true } };
	if (/<svelte:options[^>]*runes=\{false\}/.test(source)) {
		if (!reported(report, file).includes('asks for legacy mode')) different.push(`${file} (${generate}): legacy mode is not refused`);
		return count('legacy mode refused');
	}
	const target = file.endsWith('.svelte') ? out : out.slice(0, -3);
	let expected;
	try {
		expected = file.endsWith('.svelte') ? official.compile(source, { ...options, runes: true }) : official.compileModule(source, options);
	} catch (error) {
		const isKnown = reported(report, file).includes(`https://svelte.dev/e/${error.code}\n`);
		if (isKnown && !fs.existsSync(`${target}.js`)) return count('same error');
		count('different error');
		return different.push(`${file} (${generate}): ${error.code}`);
	}
	for (const kind of ['js', 'css']) {
		if (!expected[kind]) continue;
		const text = fs.existsSync(`${target}.${kind}`) ? fs.readFileSync(`${target}.${kind}`, 'utf8') : '';
		const [code] = text.split(/\n\/[/*]# sourceMappingURL=/);
		const isSame = code === expected[kind].code && JSON.parse(fs.readFileSync(`${target}.${kind}.map`, 'utf8')).mappings === expected[kind].map.mappings;
		count(isSame ? `same ${kind}` : `different ${kind}`);
		if (!isSame) different.push(`${file} (${generate}, ${kind})`);
	}
}
