// Compares our formatting with that of Prettier and prettier-plugin-svelte, byte for byte.
// usage: npm ci --prefix tests/format --ignore-scripts
//        blood build runes.pretty_phase.main --release -o out/pretty_phase
//        node tests/format.mjs FOLDER [PART...] [--show N] [--only TEXT] [--list]
// FOLDER gets the sources to compare. PART is one of those below, and without any all of them run. --show prints
// that many differences, --only takes the files with TEXT in their path, and --list names every file that differs.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const modules = path.join(root, 'tests/format/node_modules');

if (!isMainThread) {
	const prettier = await import(path.join(modules, 'prettier/index.mjs'));
	const svelte = await import(path.join(modules, 'prettier-plugin-svelte/plugin.js'));
	// The plugin prints what it can't parse.
	console.error = console.warn = () => {};
	for (const { source, parser, options, target, filepath } of workerData) {
		let result;
		try {
			result = `+${await prettier.format(source, { ...options, parser, filepath, plugins: [svelte] })}`;
		} catch (error) {
			result = `-${error.message}`;
		}
		fs.writeFileSync(target, result);
	}
	parentPort.postMessage('done');
}

/** What Prettier's tests run on the files of a folder. */
function fixtures(folder, languages) {
	const jobs = [];
	for (const spec of fs.globSync('**/format.test.js', { cwd: folder })) {
		const calls = [];
		const code = fs.readFileSync(path.join(folder, spec), 'utf8').replace(/^import .*$/gm, '').replaceAll('import.meta', '({})');
		try {
			new Function('runFormatTest', 'runCliTest', code)((_, parsers, options = {}) => calls.push({ parsers, options }), () => {});
		} catch {
			continue; // It needs something of Prettier's own.
		}
		const directory = path.dirname(path.join(folder, spec));
		for (const name of fs.readdirSync(directory)) {
			const file = path.join(directory, name);
			const language = languages[path.extname(name).slice(1)];
			if (name === 'format.test.js' || !language || !fs.statSync(file).isFile()) continue;
			for (const { parsers, options } of calls) {
				const parser = language.parsers.find((name) => parsers.includes(name));
				if (!parser) continue;
				const { errors, snippets, ...rest } = options;
				if (Object.keys(rest).some((key) => !known.has(key))) continue;
				jobs.push({ file, parser, language: language.name ?? parser, options: rest });
			}
		}
	}
	return jobs;
}

const known = new Set(['printWidth', 'tabWidth', 'useTabs', 'semi', 'singleQuote', 'bracketSpacing', 'bracketSameLine', 'arrowParens', 'objectWrap', 'experimentalOperatorPosition', 'quoteProps', 'trailingComma', 'svelteSortOrder', 'svelteAllowShorthand', 'svelteIndentScriptAndStyle', 'htmlWhitespaceSensitivity', 'singleAttributePerLine']);

/** The components of a project. */
const components = (folder, options) => fs.globSync('**/*.svelte', { cwd: folder }).sort().map((file) => ({ file: path.join(folder, file), parser: 'svelte', language: 'svelte', options }));

const parts = {
	js: (folder) => fixtures(path.join(folder, 'prettier/tests/format/js'), { js: { parsers: ['babel'], name: 'js' }, mjs: { parsers: ['babel'], name: 'js' }, cjs: { parsers: ['babel'], name: 'js' } }),
	plugin: (folder) => {
		const read = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
		const tests = path.join(folder, 'plugin/test');
		const jobs = [];
		for (const name of fs.readdirSync(path.join(tests, 'formatting/samples'))) {
			if (name.endsWith('.skip')) continue;
			const { expectSyntaxErrors, ...options } = read(path.join(tests, 'formatting/samples', name, 'options.json'));
			jobs.push({ file: path.join(tests, 'formatting/samples', name, 'input.html'), options });
		}
		for (const name of fs.readdirSync(path.join(tests, 'printer/samples'))) {
			if (name.endsWith('.html')) jobs.push({ file: path.join(tests, 'printer/samples', name), options: read(path.join(tests, 'printer/samples', name.replace('.html', '.options.json'))) });
		}
		return jobs.map((job) => ({ ...job, options: { tabWidth: 4, ...job.options }, parser: 'svelte', language: 'svelte' }));
	},
	immich: (folder) => components(path.join(folder, 'immich/web'), { printWidth: 120, semi: true, singleQuote: true, trailingComma: 'all' }),
	windmill: (folder) => components(path.join(folder, 'windmill/frontend'), { useTabs: true, singleQuote: true, trailingComma: 'none', printWidth: 100, htmlWhitespaceSensitivity: 'strict', semi: false }),
	// The projects are formatted already, so only other options show whether we lay out anything ourselves.
	'immich-other': (folder) => components(path.join(folder, 'immich/web'), { printWidth: 70, semi: false, singleQuote: false, trailingComma: 'none', tabWidth: 4, arrowParens: 'avoid', bracketSameLine: true }),
	'windmill-other': (folder) => components(path.join(folder, 'windmill/frontend'), { printWidth: 80 }),
	libraries: (folder) => components(path.join(folder, 'libraries'), {}),
	css: (folder) => fixtures(path.join(folder, 'prettier/tests/format/css'), { css: { parsers: ['css'] } }),
	ts: (folder) => fixtures(path.join(folder, 'prettier/tests/format/typescript'), { ts: { parsers: ['typescript'], name: 'ts' } }),
};

function git(folder, name, url, revision, paths) {
	const target = path.join(folder, name);
	if (fs.existsSync(target)) return;
	const run = (...args) => {
		const { status } = spawnSync('git', args, { stdio: 'inherit' });
		if (status) throw new Error(`git ${args.join(' ')} failed`);
	};
	run('clone', '-q', '--filter=blob:none', '--no-checkout', url, target);
	if (paths) run('-C', target, 'sparse-checkout', 'set', ...paths);
	run('-C', target, 'checkout', '-q', revision);
}

async function main() {
	const args = process.argv.slice(2);
	const option = (name) => {
		const at = args.indexOf(name);
		return at < 0 ? undefined : args.splice(at, 2)[1];
	};
	const show = Number(option('--show') ?? 0);
	const only = option('--only');
	const list = args.includes('--list');
	const [folder, ...chosen] = args.filter((arg) => !arg.startsWith('--'));
	if (!folder) throw new Error('usage: node tests/format.mjs FOLDER [PART...]');
	git(folder, 'prettier', 'https://github.com/prettier/prettier', '3.10.3', ['tests/format']);
	git(folder, 'plugin', 'https://github.com/sveltejs/prettier-plugin-svelte', 'ae7a08a');
	git(folder, 'immich', 'https://github.com/immich-app/immich', '85f70ad87', ['web']);
	git(folder, 'windmill', 'https://github.com/windmill-labs/windmill', '3dd789021', ['frontend']);
	if (!fs.existsSync(path.join(folder, 'libraries'))) spawnSync('node', [path.join(root, 'tests/libraries.mjs'), path.join(folder, 'libraries')], { stdio: 'inherit' });
	const out = path.join(root, 'out/format');
	fs.mkdirSync(path.join(out, 'expected'), { recursive: true });
	fs.mkdirSync(path.join(out, 'actual'), { recursive: true });
	let left = show;
	for (const part of chosen.length ? chosen : Object.keys(parts)) {
		let jobs = parts[part](folder);
		if (only) jobs = jobs.filter((job) => job.file.includes(only));
		for (const job of jobs) {
			job.source = fs.readFileSync(job.file, 'utf8');
			job.name = createHash('sha1').update(JSON.stringify([job.parser, job.options, job.source, path.extname(job.file)])).digest('hex');
			job.target = path.join(out, 'expected', job.name);
		}
		await expect(jobs.filter((job) => !fs.existsSync(job.target)));
		await format(jobs, path.join(out, 'actual'));
		const counts = { same: 0, different: 0, refused: 0, unknown: 0, left: 0, unchanged: 0 };
		for (const job of jobs) {
			const expected = fs.readFileSync(job.target, 'utf8');
			if (expected[0] === '-') {
				counts.unknown++;
				continue;
			}
			if (!fs.existsSync(job.actual)) {
				counts.refused++;
				if (list) console.log(`refused ${path.relative(folder, job.file)}: ${fs.existsSync(`${job.actual}.error`) ? fs.readFileSync(`${job.actual}.error`, 'utf8') : 'crash'}`);
				continue;
			}
			if (fs.existsSync(`${job.actual}.left`)) {
				counts.left++;
				if (list) console.log(`left ${path.relative(folder, job.file)}: ${fs.readFileSync(`${job.actual}.left`, 'utf8')}`);
			}
			if (fs.readFileSync(job.actual, 'utf8') === expected.slice(1)) {
				counts.same++;
				if (job.source === expected.slice(1)) counts.unchanged++;
				continue;
			}
			counts.different++;
			if (list) console.log(`different ${path.relative(folder, job.file)} ${JSON.stringify(job.options)}`);
			if (left-- > 0) {
				fs.writeFileSync(path.join(out, 'expected.txt'), expected.slice(1));
				const { stdout } = spawnSync('diff', ['-u', path.join(out, 'expected.txt'), job.actual], { encoding: 'utf8' });
				console.log(`\n${job.file} ${JSON.stringify(job.options)}\n${stdout.split('\n').slice(2, 40).join('\n')}`);
			}
		}
		const total = counts.same + counts.different;
		console.log(`${part}: ${counts.same} of ${total} the same (${((counts.same / total) * 100).toFixed(1)}%), ${counts.unchanged} of them were formatted before, ${counts.left} with a script or style that we leave alone, ${counts.refused} that we don't read, ${counts.unknown} that Prettier doesn't`);
	}
}

/** Lets Prettier format what it hasn't yet. */
async function expect(jobs) {
	const count = os.availableParallelism();
	await Promise.all(
		Array.from({ length: count }, (_, n) => {
			const data = jobs.filter((_, i) => i % count === n).map(({ source, parser, options, target, file }) => ({ source, parser, options, target, filepath: file }));
			if (data.length) return new Promise((done, fail) => new Worker(fileURLToPath(import.meta.url), { workerData: data }).on('message', done).on('error', fail));
		})
	);
}

async function format(jobs, out) {
	const count = os.availableParallelism();
	for (const job of jobs) {
		job.actual = path.join(out, job.name);
		fs.rmSync(job.actual, { force: true });
		fs.rmSync(`${job.actual}.error`, { force: true });
		fs.rmSync(`${job.actual}.left`, { force: true });
	}
	await Promise.all(
		Array.from({ length: count }, async (_, n) => {
			let rest = jobs.filter((_, i) => i % count === n);
			while (rest.length) {
				const list = path.join(out, `list-${n}`);
				fs.writeFileSync(list, rest.map((job) => [job.language, Object.entries({ ...job.options, tsFile: job.file.endsWith('.ts') }).map(([key, value]) => `${key}=${value}`).join(','), job.file, job.actual].join('\t')).join('\n'));
				const code = await new Promise((done) => spawn(path.join(root, 'out/pretty_phase'), [list], { stdio: ['ignore', 'ignore', process.env.CRASHES ? 'inherit' : 'ignore'] }).on('close', done));
				if (code === 0) return;
				// It writes in order, so the first file without a result is the one it stopped at.
				const at = rest.findIndex((job) => !fs.existsSync(job.actual) && !fs.existsSync(`${job.actual}.error`));
				if (at < 0) return;
				if (process.env.CRASHES) console.log(`crash at ${rest[at].file}`);
				rest = rest.slice(at + 1);
			}
		})
	);
}

if (isMainThread) await main();
