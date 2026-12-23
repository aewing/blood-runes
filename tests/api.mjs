// Compares everything that the npm package gives for a file with what Svelte gives: code, source maps,
// CSS, warnings and errors. Each file gets options that are picked at random, but the same every time.
// usage: node tests/api.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... [--sample N] [--seed N] [--show N] [--modules | --trees | --builds] [--damage]
// --trees compares what `parse` gives and the `ast` of `compile` instead. --damage takes broken copies.
// --builds only picks options that differ between builds, so each component chooses its own mode.
// Build npm/dist/runes.wasm first. Several workers share the files.
import fs from 'node:fs';
import { createRequire } from 'node:module';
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
	const workers = Math.min(4, Math.max(1, Math.floor((os.freemem() + 6e9) / 3e9)));
	const count = {};
	const shown = [];
	await Promise.all(
		Array.from({ length: workers }, (_, part) => {
			const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { args: all, part, workers } });
			worker.on('message', ({ result, text, has }) => {
				for (const name of [result, ...has]) count[name] = (count[name] ?? 0) + 1;
				if (text) shown.push(text);
			});
			return new Promise((done, fail) => worker.on('exit', done).on('error', fail));
		})
	);
	for (const text of shown.slice(0, show)) console.log(text);
	console.log(count);
	if (count.different) process.exitCode = 1;
} else {
	option('--show');
	const sample = +option('--sample', 1);
	const seed = +option('--seed', 1);
	const flag = (name) => args.includes(name) && !!args.splice(args.indexOf(name), 1);
	const modules = flag('--modules');
	const trees = flag('--trees');
	const damage = flag('--damage');
	const builds = flag('--builds');
	const [svelte, ...inputs] = args;
	const official = pathToFileURL(path.resolve(svelte, 'src/compiler/index.js')).href;
	const theirs = await import(official);
	const ours = await import('../npm/src/index.js');

	let files = [];
	for (const input of inputs) {
		if (input.startsWith('@')) files.push(...fs.readFileSync(input.slice(1), 'utf8').split('\n').filter(Boolean));
		else if (!fs.statSync(input).isDirectory()) files.push(path.resolve(input));
		else for (const entry of fs.readdirSync(input, { withFileTypes: true, recursive: true })) {
			if (entry.isFile() && (modules ? /\.[jt]s$/ : /\.svelte$/).test(entry.name)) files.push(path.resolve(entry.parentPath, entry.name));
		}
	}
	// Svelte's own tests write there
	files = files.filter((file) => !file.includes('/_output/')).sort().filter((_, i) => i % sample === 0);

	// Our messages are UTF-8, so half a character of the source is one `�` in them. Acorn joins such a half
	// with whatever comes next.
	const without_halves = (json) =>
		json.replace(/^.*https:\/\/svelte\.dev\/e\/.*$/gm, (line) => line.replace(/(?<=(?<!\\)(?:\\\\)*)\\ud[89a-f]\w\w|(?<=character ')(?:[^\0-\uffff]|\ufffd+)(?=')/gu, '\ufffd'));
	/** Everything in a result, as text. */
	const describe_trees = (compiler, source, options) => {
		const { modern, loose, ast, ...others } = options();
		try {
			const tree = ast ? compiler.compile(source, { ...others, modernAst: modern }).ast : compiler.parse(source, { modern, loose });
			return JSON.stringify(tree, (_, value) => (typeof value === 'bigint' ? `${value}n` : value instanceof RegExp ? `${value}` : value), 1);
		} catch (error) {
			if (!error.code) return `crash ${error.stack || error}\n${error.cause?.stack}`;
			return without_halves(JSON.stringify({ error: { ...error }, name: error.name, text: String(error), json: error }, null, 1));
		}
	};
	const describe = (compile, source, options) => {
		// an error comes after warnings too, and only the filter sees those
		const early = [];
		const { warningFilter = () => true, ...others } = options();
		others.warningFilter = (warning) => {
			early.push(`${warning}`);
			return warningFilter(warning);
		};
		try {
			const { js, css, warnings, metadata } = compile(source, others);
			const shown = { js, css, warnings: warnings.map((w) => ({ ...w, text: String(w), json: w })), metadata, url: [js?.map.toUrl(), css?.map.toUrl()] };
			return without_halves(JSON.stringify(shown, null, 1));
		} catch (error) {
			if (!error.code) return `crash ${error.stack || error}\n${error.cause?.stack}`;
			return without_halves(JSON.stringify({ error: { ...error }, name: error.name, text: String(error), json: error, early }, null, 1));
		}
	};

	const { parse, tokenizer } = createRequire(path.join(fs.realpathSync(svelte), 'package.json'))('acorn');
	const is_javascript = (code) => {
		try {
			return !!parse(code, { sourceType: 'module', ecmaVersion: 'latest' });
		} catch {
			return false;
		}
	};
	/** The code without its comments and layout. */
	const tokens = (code) => Array.from(tokenizer(code, { sourceType: 'module', ecmaVersion: 'latest' }), ({ type, value }) => `${type.label} ${value?.pattern ?? value}`).join('\n');
	/** Where we differ on purpose, because Svelte fails on something that it should refuse or accept. */
	const known_difference = (expected, actual, source) => {
		if (trees && /\bextend\b/.test(source)) {
			// `compile` takes the types out of the options too, and Svelte leaves some of them there
			const [a, b] = [expected, actual].map((json) => JSON.stringify(JSON.parse(json), (_, node) => (node?.name === 'customElement' && node.type === 'Attribute' ? null : node)));
			if (a === b) return 'only Svelte leaves types in the options';
		}
		if (expected.startsWith('crash')) return actual.startsWith('crash') ? undefined : 'only Svelte crashes';
		const [a, b] = [expected, actual].map((json) => (json.startsWith('{') ? JSON.parse(json) : {}));
		// its parser ran into an error of its own code
		if (/^(Cannot read properties of|Maximum call stack)/.test(a.error?.message)) return 'only Svelte crashes';
		// Svelte drops the type or can't print it
		if (/ casts like `\(x: T\)` /.test(b.error?.message)) return 'only we refuse a cast';
		if (a.js && b.js && !is_javascript(a.js.code) && is_javascript(b.js.code)) return 'only our code is valid';
		// acorn counts lines here that Svelte does not, so Svelte loses the place of comments
		if (/\r(?!\n)|[\u2028\u2029]/.test(source) && a.js && b.js && a.js.code !== b.js.code && tokens(a.js.code) === tokens(b.js.code)) return 'only Svelte moves a comment';
	};

	for (const [i, file] of files.entries()) {
		if (i % workerData.workers !== workerData.part) continue;
		let source = fs.readFileSync(file, 'utf8');
		if (damage) source = damaged(random(seed * 1e6 + i), source, trees);
		const options = () => (trees ? tree_options : modules ? module_options : builds ? build_options : component_options)(random(seed * 1e6 + i), file, source);
		const [expected, actual] = [theirs, ours].map((compiler) =>
			trees ? describe_trees(compiler, source, options) : describe(modules ? compiler.compileModule : compiler.compile, source, options)
		);
		let result = expected.startsWith('{\n "error"') ? 'same error' : 'same';
		let text;
		const known = expected === actual ? undefined : known_difference(expected, actual, source);
		if (known) result = known;
		else if (expected !== actual) {
			result = 'different';
			const [a, b] = [expected, actual].map((all) => all.split('\n'));
			let line = 0;
			while (a[line] === b[line]) line++;
			// long lines differ somewhere in the middle
			let column = 0;
			while (a[line]?.[column] !== undefined && a[line][column] === b[line]?.[column]) column++;
			const around = (lines) => (lines[line] ?? '').slice(Math.max(0, column - 60), column + 200);
			text = `--- ${file}\noptions: ${JSON.stringify(options()).slice(0, 700)}\n${damage ? `source: ${JSON.stringify(source.slice(0, 1000))}\n` : ''}Svelte: ${around(a)}\nours:   ${around(b)}\n`;
		}
		const has = [];
		if (trees) {
			const { modern, loose, ast } = options();
			if (result === 'same') has.push(`${modern ? 'modern' : 'old'}${ast ? ' from compile' : loose ? ' loose' : ''}`);
		} else if (result === 'same') {
			const { js, css, warnings, metadata } = JSON.parse(expected);
			if (js?.map.ignoreList) has.push('with a merged map');
			if (css) has.push('with css');
			if (css?.map.ignoreList) has.push('with a merged css map');
			if (warnings.length) has.push('with warnings');
			if (metadata.runes === false) has.push('in legacy mode');
		} else if (result === 'same error' && JSON.parse(expected).early.length) has.push('with warnings before the error');
		parentPort.postMessage({ result, text, has });
	}
}

function common_options(next, file) {
	const pick = (...values) => values[Math.floor(next() * values.length)];
	return {
		pick,
		common: {
			filename: pick(file, file, path.relative(process.cwd(), file), path.basename(file), file.replaceAll('/', '\\'), undefined),
			rootDir: pick(undefined, path.dirname(file), path.dirname(path.dirname(file)), '/nowhere'),
			dev: pick(true, false, undefined),
			generate: pick('client', 'client', 'server', 'server', undefined, false),
			experimental: { async: pick(true, true, false) }
		}
	};
}

function module_options(next, file) {
	return common_options(next, file).common;
}

function tree_options(next, file) {
	const { pick, common } = common_options(next, file);
	return { ...common, runes: pick(undefined, undefined, true, false), experimental: { async: true }, modern: pick(true, false, false), loose: pick(true, false), ast: pick(true, false, false) };
}

/** What Vite's plugin sets, for a client or a server, in development or production. */
function build_options(next, file) {
	const dev = next() < 0.5;
	return { filename: file, generate: next() < 0.5 ? 'client' : 'server', dev, hmr: dev, css: 'external', experimental: { async: next() < 0.5 } };
}

function component_options(next, file, source) {
	const { pick, common } = common_options(next, file);
	const options = {
		...common,
		runes: pick(undefined, undefined, undefined, true, true, false, () => undefined),
		accessors: pick(undefined, undefined, undefined, true),
		immutable: pick(undefined, undefined, undefined, true),
		css: pick(undefined, 'external', 'injected', () => 'injected'),
		cssHash: pick(undefined, undefined, ({ css, filename, name, hash }) => `x-${name.replace(/\W/g, '')}-${hash(css)}-${hash(filename)}`),
		cssOutputFilename: pick(undefined, 'out/styles/a.css', path.join(path.dirname(file), 'a.css')),
		outputFilename: pick(undefined, 'out/a.js', path.join(path.dirname(file), 'b/a.js')),
		customElement: pick(undefined, undefined, undefined, true),
		name: pick(undefined, undefined, 'Given', '$given'),
		namespace: pick(undefined, undefined, 'html', 'svg', 'mathml'),
		preserveComments: pick(undefined, true),
		preserveWhitespace: pick(undefined, undefined, true),
		fragments: pick(undefined, undefined, 'tree'),
		hmr: pick(undefined, undefined, true),
		discloseVersion: pick(undefined, false),
		compatibility: pick(undefined, undefined, { componentApi: 4 }),
		sourcemap: pick(undefined, () => random_map(next, file, source))
	};
	options.experimental.customRenderer = pick(undefined, undefined, undefined, undefined, true, 'my-renderer', ({ filename }) => (filename.length % 2 ? 'odd' : null));
	if (options.experimental.customRenderer === undefined) delete options.experimental.customRenderer;
	if (options.sourcemap) options.sourcemap = options.sourcemap();
	if (next() < 0.1) options.warningFilter = ({ code }) => code.length % 2 === 0;
	return options;
}

/**
 * A map like that of a preprocessor, with all the odd things that such maps can have. The source `..` is
 * left out, because Svelte's own `get_relative_path` can loop forever on it.
 */
function random_map(next, file, source) {
	const pick = (...values) => values[Math.floor(next() * values.length)];
	const names = pick([], ['alpha', 'beta', ''], ['one']);
	const sources = pick(
		[path.basename(file)], [path.basename(file)], [''], [null], ['./a.ts', '../b//c/../d.scss', 'webpack:///./src/x.js?y#z'],
		['/root/../a.svelte', 'file:///C:/x/../y', '//host/a/./b', 'https://example.com', 'a/..', '?q'], [path.basename(file), null, 'x.scss']
	);
	const lines = source.split('\n').map((line) => {
		if (next() < 0.1) return [];
		const segments = [];
		for (let column = 0; column <= line.length; column += Math.floor(next() * 9) + pick(0, 1)) {
			if (next() < 0.1) segments.push([column]);
			else {
				segments.push([column, Math.floor(next() * sources.length), Math.floor(next() * 50), Math.floor(next() * 80)]);
				if (names.length && next() < 0.3) segments.at(-1).push(Math.floor(next() * names.length));
			}
			if (segments.length > 60) break;
		}
		return segments;
	});
	const map = { version: 3, sources, names, mappings: next() < 0.2 ? lines : encode(lines) };
	if (next() < 0.2) map.sourceRoot = pick('', 'root', '/abs/', 'https://example.com/base');
	if (next() < 0.2) map.ignoreList = [0];
	if (next() < 0.2) map.file = 'made.svelte';
	return next() < 0.5 ? JSON.stringify(map) : map;
}

function encode(lines) {
	const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
	const last = [0, 0, 0, 0, 0];
	const number = (value) => {
		let rest = value < 0 ? (-value << 1) | 1 : value << 1;
		let out = '';
		do {
			const digit = rest & 31;
			rest >>>= 5;
			out += digits[rest ? digit | 32 : digit];
		} while (rest);
		return out;
	};
	return lines
		.map((line) => {
			last[0] = 0;
			return line.map((segment) => segment.map((value, i) => {
				const text = number(value - last[i]);
				last[i] = value;
				return text;
			}).join('')).join(',');
		})
		.join(';');
}
