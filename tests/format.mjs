// Compares our formatting with that of Prettier and prettier-plugin-svelte, byte for byte.
// usage: npm ci --prefix tests/format --ignore-scripts
//        blood build runes.pretty_phase.main --release -o out/pretty_phase
//        node tests/format.mjs FOLDER [PART...] [--show N] [--only TEXT] [--list] [--safe] [--damage SEED] [--comments SEED]
// FOLDER gets the sources to compare. PART is one of those below, and without any all of them run. --show prints
// that many differences, --only takes the files with TEXT in their path, and --list names every file that differs.
// --damage changes each file at a random place first. Prettier's own crashes and losses show up then, so it is
// only for reading.
// --comments puts a comment at a random place of each file. We must not lose one, whatever Prettier does.
// --safe formats our results again, and compares the code, the comments and the words of components before and after.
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
	const answer = workerData.task === 'compile' ? await compileAll(workerData.jobs) : await formatAll(workerData.jobs);
	parentPort.postMessage(answer);
}

/** Runs a task on all threads. */
async function spread(task, jobs) {
	const count = os.availableParallelism();
	const answers = await Promise.all(
		Array.from({ length: count }, (_, n) => {
			const data = jobs.filter((_, i) => i % count === n);
			if (data.length) return new Promise((done, fail) => new Worker(fileURLToPath(import.meta.url), { workerData: { task, jobs: data } }).on('message', done).on('error', fail));
		})
	);
	return answers.flatMap((answer) => answer ?? []);
}

/** Writes what Prettier makes of files. */
async function formatAll(jobs) {
	const prettier = await import(path.join(modules, 'prettier/index.mjs'));
	const svelte = await import(path.join(modules, 'prettier-plugin-svelte/plugin.js'));
	// The plugin prints what it can't parse.
	console.error = console.warn = () => {};
	for (const { source, parser, options, target, filepath } of jobs) {
		let result;
		try {
			result = `+${await prettier.format(source, { ...options, parser, filepath, plugins: [svelte] })}`;
		} catch (error) {
			result = `-${error.message}`;
		}
		fs.writeFileSync(target, result);
	}
}

/** Compiles components before and after, and answers with those that don't do the same, or don't have the same comments
 * and words on the page. Those don't show in the code, or are left out there because of how they are written. */
async function compileAll(jobs) {
	const { compile, parse: parseSvelte } = await import(path.join(modules, 'svelte/src/compiler/index.js'));
	const { parse } = await import(path.join(modules, 'acorn/dist/acorn.mjs'));
	const { walk } = await import(path.join(modules, 'zimmerframe/src/walk.js'));
	const { print } = await import(path.join(modules, 'esrap/src/index.js'));
	const { default: ts } = await import(path.join(modules, 'esrap/src/languages/ts/index.js'));
	/** Without space, quotes and how numbers are written. */
	const bare = (text) => text.replace(/\/\*.*?\*\//gs, '').replace(/(?<![\w.])(\d*\.\d+|\d+\.?)/g, (number) => String(Number(number))).replace(/\\[nrt]|\\?["'`]|[\s;]/g, '').toLowerCase();
	const words = (text) => text.split(/\s+/).filter(Boolean).join(' ');
	/** The comments, in any order as the parts of a component have another one, and then the text. */
	const texts = (source) => {
		const comments = [];
		const text = [];
		const ast = parseSvelte(source, { modern: true });
		for (const { value } of ast.comments ?? []) comments.push(value);
		for (const [, value] of (ast.css?.content.styles ?? '').matchAll(/"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|\/\*([^]*?)\*\//g)) if (value !== undefined) comments.push(value);
		walk(ast.fragment, null, {
			Comment: (node) => void comments.push(node.data),
			Text: (node) => void text.push(words(node.data)),
			// It has CSS or JavaScript.
			RegularElement: (node, { next }) => (['style', 'script'].includes(node.name) ? undefined : next()),
			Attribute: (node, { next }) => (text.push(`${node.name}=`), next())
		});
		return [comments.map((text) => words(text.replace(/^\s*\*/gm, ''))).sort().join('\n'), text.filter(Boolean).join('|')].join('\n---\n');
	};
	const essence = (file) => {
		const source = fs.readFileSync(file, 'utf8');
		try {
			const { js, css } = compile(source, { cssHash: () => 'svelte-x', filename: 'A.svelte', warningFilter: () => false });
			const program = walk(parse(js.code, { ecmaVersion: 'latest', sourceType: 'module' }), null, {
				// Space between nodes is a node itself, and the others are counted with it.
				CallExpression: (node, { next }) => {
					const name = node.callee.object?.name === '$' && node.callee.property.name;
					const call = next() ?? node;
					if (name === 'clsx') return call.arguments[0];
					return ['sibling', 'child', 'only_child', 'first_child'].includes(name) ? { ...call, arguments: call.arguments.slice(0, 1) } : ['next', 'text'].includes(name) ? { ...call, arguments: [] } : call;
				},
				ChainExpression: (node, { visit }) => visit(node.expression),
				Literal: (node) => (node.regex ? node : { type: 'Literal', value: node.value }),
			});
			return bare(print(program, ts()).code + (css?.code ?? '')) + texts(source);
		} catch (error) {
			return `failed: ${error.code ?? error.message}`;
		}
	};
	const answers = [];
	for (const { file, actual } of jobs) {
		const [before, after] = [essence(file), essence(actual)];
		let at = 0;
		while (at < before.length && before[at] === after[at]) at++;
		if (before !== after) answers.push({ file, before: before.slice(Math.max(0, at - 60), at + 80), after: after.slice(Math.max(0, at - 60), at + 80) });
	}
	return answers;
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
				if (Object.keys(rest).some((key) => !supported.has(key))) continue;
				jobs.push({ file, parser, language: language.name ?? parser, options: rest });
			}
		}
	}
	return jobs;
}

const supported = new Set(['printWidth', 'tabWidth', 'useTabs', 'semi', 'singleQuote', 'bracketSpacing', 'bracketSameLine', 'arrowParens', 'objectWrap', 'experimentalOperatorPosition', 'quoteProps', 'trailingComma', 'svelteSortOrder', 'svelteAllowShorthand', 'svelteIndentScriptAndStyle', 'htmlWhitespaceSensitivity', 'singleAttributePerLine']);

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
	// Half of the choices that nobody above makes, and then the other half.
	'libraries-other': (folder) => components(path.join(folder, 'libraries'), { printWidth: 60, useTabs: true, singleQuote: true, quoteProps: 'consistent', trailingComma: 'es5', arrowParens: 'avoid', objectWrap: 'collapse', experimentalOperatorPosition: 'start', htmlWhitespaceSensitivity: 'ignore', singleAttributePerLine: true, svelteSortOrder: 'styles-options-markup-scripts' }),
	'libraries-wide': (folder) => components(path.join(folder, 'libraries'), { printWidth: 140, tabWidth: 3, semi: false, quoteProps: 'preserve', bracketSpacing: false, bracketSameLine: true, htmlWhitespaceSensitivity: 'strict', svelteAllowShorthand: false, svelteIndentScriptAndStyle: false, svelteSortOrder: 'markup-scripts-styles-options' }),
	css: (folder) => fixtures(path.join(folder, 'prettier/tests/format/css'), { css: { parsers: ['css'] } }),
	ts: (folder) => fixtures(path.join(folder, 'prettier/tests/format/typescript'), { ts: { parsers: ['typescript'], name: 'ts' } }),
};

/**
 * How many files of a part may differ, not be read, not be written, and compile differently.
 * What differs has other languages in template strings, front matter, JSX, Flow or proposals for JavaScript. Of
 * `class:a-{b}` Prettier makes `class:a-{b}={a-{b}}`, and of `<style a="b"c>` the plugin deletes the style.
 * What compiles differently means the same, but `htmlWhitespaceSensitivity: 'ignore'` adds space, and `insertPragma` a comment.
 */
const known = {
	js: { different: 36, refused: 339 },
	ts: { different: 9, refused: 42 },
	css: { different: 4, refused: 8 },
	plugin: { changed: 1, compiled: 2 },
	libraries: { compiled: 2 },
	'libraries-other': { compiled: 51 },
	'libraries-wide': { different: 6, compiled: 1 },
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
	const seed = option('--damage');
	const comments = option('--comments');
	const list = args.includes('--list');
	const safe = args.includes('--safe');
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
		if (seed) damage(jobs, Number(seed), path.join(out, 'damaged'));
		if (comments) damage(jobs, Number(comments), path.join(out, 'damaged'), true);
		for (const job of jobs) {
			job.source = fs.readFileSync(job.file, 'utf8');
			job.name = createHash('sha1').update(JSON.stringify([job.parser, job.options, job.source, path.extname(job.file)])).digest('hex');
			job.target = path.join(out, 'expected', job.name);
		}
		await spread('format', jobs.filter((job) => !fs.existsSync(job.target)).map(({ source, parser, options, target, file }) => ({ source, parser, options, target, filepath: file })));
		await format(jobs, path.join(out, 'actual'));
		const counts = { same: 0, different: 0, refused: 0, unknown: 0, left: 0, unchanged: 0, changed: 0 };
		for (const job of jobs) {
			const expected = fs.readFileSync(job.target, 'utf8');
			if (expected[0] === '-') {
				counts.unknown++;
				continue;
			}
			if (!fs.existsSync(job.actual)) {
				counts.refused++;
				if (list) console.log(`refused ${path.relative(folder, job.path ?? job.file)}: ${fs.existsSync(`${job.actual}.error`) ? fs.readFileSync(`${job.actual}.error`, 'utf8') : 'crash'}`);
				continue;
			}
			if (fs.existsSync(`${job.actual}.changed`)) {
				counts.changed++;
				if (list) console.log(`would change what it means ${path.relative(folder, job.file)}: ${fs.readFileSync(`${job.actual}.changed`, 'utf8')}`);
			}
			if (fs.existsSync(`${job.actual}.left`)) {
				counts.left++;
				if (list) console.log(`left ${path.relative(folder, job.path ?? job.file)}: ${fs.readFileSync(`${job.actual}.left`, 'utf8')}`);
			}
			if (fs.readFileSync(job.actual, 'utf8') === expected.slice(1)) {
				counts.same++;
				if (job.source === expected.slice(1)) counts.unchanged++;
				continue;
			}
			counts.different++;
			if (list) console.log(`different ${path.relative(folder, job.path ?? job.file)} ${JSON.stringify(job.options)}`);
			if (left-- > 0) {
				fs.writeFileSync(path.join(out, 'expected.txt'), expected.slice(1));
				const { stdout } = spawnSync('diff', ['-u', path.join(out, 'expected.txt'), job.actual], { encoding: 'utf8' });
				console.log(`\n${job.file} ${JSON.stringify(job.options)}\n${stdout.split('\n').slice(2, 40).join('\n')}`);
			}
		}
		const total = counts.same + counts.different;
		console.log(`${part}: ${counts.same} of ${total} the same (${((counts.same / total) * 100).toFixed(1)}%), ${counts.unchanged} of them were formatted before, ${counts.left} with a script or style that we leave alone, ${counts.changed} that we would not write, ${counts.refused} that we don't read, ${counts.unknown} that Prettier doesn't`);
		if (comments && (counts.refused > 0 || counts.changed > total / 1000)) {
			console.log('  each should be read, and at most one in 1,000 not be written');
			process.exitCode = 1;
		}
		if (seed || comments) continue;
		if (safe) counts.compiled = await check(jobs.filter((job) => fs.existsSync(job.actual)), list);
		for (const [name, word] of Object.entries({ different: 'differ', refused: 'not be read', changed: 'not be written', compiled: 'compile differently' })) {
			const limit = known[part]?.[name] ?? 0;
			if (only || !(counts[name] > limit)) continue;
			console.log(`  only ${limit} should ${word}`);
			process.exitCode = 1;
		}
	}
}

/** Puts copies in the place of the files, with something missing, twice or elsewhere. */
function damage(jobs, seed, folder, comments = false) {
	fs.mkdirSync(folder, { recursive: true });
	const random = (limit) => {
		seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
		return Math.floor((seed / 0x80000000) * limit);
	};
	const marks = [...'{}()[]<>"\'`;:,.=/*!@#&|+-? \n', '/*', '*/', '//', '<!--', '-->', '{#if a}', '{/if}', '{:else}', '</p>', '<p>', 'é', '🙂', '\\'];
	jobs.forEach((job, i) => {
		const text = fs.readFileSync(job.file, 'utf8');
		job.path = job.file;
		job.file = path.join(folder, `${i}${path.extname(job.file)}`);
		if (comments) {
			// Between two words of a script or an expression.
			const places = [...text.matchAll(/<script[^>]*>[^]*?<\/script>|\{[^{}]*\}/g)].flatMap((piece) => [...piece[0].matchAll(/(?<=[\w)\]}]) (?=[\w([{=?&|<>+])|(?<=[({[,;:?])(?=[\s\w])|(?=[)\]}])/g)].map((place) => piece.index + place.index));
			const at = places[random(places.length)];
			fs.writeFileSync(job.file, at === undefined ? text : `${text.slice(0, at)}${random(2) ? '/* zz */' : '// zz\n'}${text.slice(at)}`);
			return;
		}
		const at = random(text.length);
		const end = at + 1 + random(12);
		const kind = random(4);
		const part = text.slice(at, end);
		const to = random(text.length);
		const changed = kind === 0 ? text.slice(0, at) + text.slice(end) : kind === 1 ? text.slice(0, at) + marks[random(marks.length)] + text.slice(at) : kind === 2 ? text.slice(0, end) + part + text.slice(end) : text.slice(0, to) + part + text.slice(to);
		fs.writeFileSync(job.file, changed);
	});
}

/** Formats results again, and compiles components before and after. */
async function check(jobs, list) {
	const again = jobs.map((job) => ({ ...job, file: job.actual, path: job.file, actual: undefined, name: `${job.name}.again` }));
	await format(again, path.join(root, 'out/format/actual'));
	const unstable = again.filter((job) => !fs.existsSync(job.actual) || !fs.readFileSync(job.actual).equals(fs.readFileSync(job.file)));
	// Prettier's own results aren't always stable either.
	for (const job of unstable) {
		job.source = fs.readFileSync(job.file, 'utf8');
		job.target = `${job.actual}.expected`;
	}
	await spread('format', unstable.map(({ source, parser, options, target, path }) => ({ source, parser, options, target, filepath: path })));
	const own = unstable.filter((job) => !fs.existsSync(job.actual) || fs.readFileSync(job.target, 'utf8') !== `+${fs.readFileSync(job.actual, 'utf8')}`);
	const changed = await spread('compile', jobs.filter((job) => job.language === 'svelte').map(({ file, actual }) => ({ file, actual })));
	if (list) {
		for (const job of unstable) console.log(`not stable ${job.path}`);
		for (const { file, before, after } of changed) console.log(`compiles differently ${file}\n  ${before}\n  ${after}`);
	}
	console.log(`  ${unstable.length} change when they are formatted again, ${own.length} of them not as with Prettier, ${changed.length} compile differently`);
	return changed.length;
}

async function format(jobs, out) {
	const count = os.availableParallelism();
	for (const job of jobs) {
		job.actual = path.join(out, job.name);
		fs.rmSync(job.actual, { force: true });
		fs.rmSync(`${job.actual}.error`, { force: true });
		fs.rmSync(`${job.actual}.left`, { force: true });
		fs.rmSync(`${job.actual}.changed`, { force: true });
	}
	await Promise.all(
		Array.from({ length: count }, async (_, n) => {
			let rest = jobs.filter((_, i) => i % count === n);
			while (rest.length) {
				const list = path.join(out, `list-${n}`);
				fs.writeFileSync(list, rest.map((job) => [job.language, Object.entries({ ...job.options, tsFile: (job.path ?? job.file).endsWith('.ts') }).map(([key, value]) => `${key}=${value}`).join(','), job.file, job.actual].join('\t')).join('\n'));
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
