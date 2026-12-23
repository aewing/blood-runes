// Compares our analysis of stylesheets, the scoped CSS, its source map and the warnings with
// Svelte's. Both sides get the same results of pruning: for components what Svelte finds, and for
// everything else random ones.
// usage: node tests/css-output.mjs SVELTE_PACKAGE [DIR...] [--show N] [--mutations N] [--seed N]
import path from 'node:path';
import { attempt, bytes, collect, load, mutate, random, run, style } from './css-inputs.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
	const at = args.indexOf(name);
	return at < 0 ? fallback : Number(args.splice(at, 2)[1]);
};
const show = option('--show', 1);
const mutations = option('--mutations', 6000);
const pick = random(option('--seed', 1));
const [svelte, ...dirs] = args;
const { get, Parser, parse_component, read_style, state } = await load(svelte);
const { analyze_component } = await get('phases/2-analyze/index.js');
const { analyze_css } = await get('phases/2-analyze/css/css-analyze.js');
const { warn_unused } = await get('phases/2-analyze/css/css-warn.js');
const { render_stylesheet } = await get('phases/3-transform/css/index.js');
const { remove_typescript_nodes } = await get('phases/1-parse/remove_typescript_nodes.js');
const { validate_component_options } = await get('validate-options.js');
const { hash } = await get('../utils.js');

const MODES = ['external', 'inject', 'external-dev', 'inject-dev'];
const FILES = [
	['(unknown)', ''],
	['src/lib/Button.svelte', ''],
	['src/lib/Button.svelte', 'dist/assets/Button.css'],
	['src\\lib\\Ünï.svelte', 'src/lib/style.css'],
	['Button.svelte', 'Button.css'],
	['', 'a/b.css'],
	['', '']
];

function visit(node, fn) {
	if (!node || typeof node !== 'object') return;
	if (typeof node.type === 'string') fn(node);
	for (const key in node) if (key !== 'metadata') visit(node[key], fn);
}

function reset({ source, filename, mode }) {
	state.reset({ warning: () => true, filename });
	state.set_source(source);
	return validate_component_options({ filename, dev: mode.includes('dev'), runes: undefined }, '');
}

// What Svelte's analysis of the whole component finds out about the styles, if it gets that far.
function analyze_real(input) {
	const options = reset({ ...input, filename: 'Component.svelte' });
	const parsed = parse_component(input.source);
	const css = parsed.css;
	if (css?.content.start !== input.content) return;
	for (const key of ['fragment', 'instance', 'module']) parsed[key] &&= remove_typescript_nodes(parsed[key]);
	return analyze_component(parsed, input.source, { ...options, ...parsed.options, runes: options.runes, css: options.css }).css.ast;
}

const used = new Set();
const scoped = new Set();

// The facts that pruning gives, by position. `chance` is how many of 8 selectors are used.
function invent(css, chance) {
	visit(css, (node) => {
		if (node.type === 'ComplexSelector' && (node.metadata.used || pick(8) < chance)) used.add(node.start);
		if (node.type === 'RelativeSelector' && pick(8) < chance) scoped.add(node.start);
	});
}

function describe(css, analysis, at) {
	const found = { used: [], global: [], global_parts: [], global_like: [], global_blocks: [], with_global: [], with_local: [], rules: [] };
	visit(css, ({ type, start, metadata }) => {
		const add = (key, is) => is && found[key].push(at(start));
		if (type === 'ComplexSelector') {
			add('used', metadata.used);
			add('global', metadata.is_global);
			if (metadata.rule) found.rules.push(`${at(start)} in ${at(metadata.rule.start)}`);
		} else if (type === 'RelativeSelector') {
			add('global_parts', metadata.is_global);
			add('global_like', metadata.is_global_like);
		} else if (type === 'Rule') {
			add('global_blocks', metadata.is_global_block);
			add('with_global', metadata.has_global_selectors);
			add('with_local', metadata.has_local_selectors);
			if (metadata.parent_rule) found.rules.push(`${at(start)} in ${at(metadata.parent_rule.start)}`);
		}
	});
	return { ...found, keyframes: analysis.css.keyframes, has_global: analysis.css.has_global };
}

function byte_offsets(source) {
	const offsets = new Uint32Array(source.length + 1);
	let at = 0;
	for (let i = 0; i < source.length; i += 1) {
		offsets[i] = at;
		const unit = source.charCodeAt(i);
		at += unit < 0x80 ? 1 : unit < 0x800 || (unit & 0xf800) === 0xd800 ? 2 : 3;
	}
	offsets[source.length] = at;
	return (i) => offsets[i];
}

function expected(input) {
	const { source, start, content, filename, output, mode } = input;
	const options = reset(input);
	const parser = Parser.forCss(source.trimEnd());
	parser.index = content;
	const css = read_style(parser, start, []);
	const analysis = { css: { ast: css, keyframes: [], has_global: false }, inject_styles: mode.includes('inject') };
	analyze_css(css, analysis);
	const at = byte_offsets(source);
	const result = describe(css, analysis, at);

	used.clear();
	scoped.clear();
	if (input.css) {
		visit(input.css, ({ type, start, metadata }) => {
			if (type === 'ComplexSelector' && metadata.used) used.add(start);
			if (type === 'RelativeSelector' && metadata.scoped) scoped.add(start);
		});
	} else {
		invent(css, pick(9));
	}
	input.used = [...used].map(at).join();
	input.scoped = [...scoped].map(at).join();
	visit(css, ({ type, start, metadata }) => {
		if (type === 'ComplexSelector') metadata.used = used.has(start);
		if (type === 'RelativeSelector') metadata.scoped = scoped.has(start);
	});

	state.adjust({ dev: options.dev, runes: true });
	warn_unused(css);
	result.warnings = state.warnings.map((warning) => `${at(warning.position[0])} ${at(warning.position[1])} ${warning.message}`);
	analysis.css.hash = options.cssHash({ css: css.content.styles, filename: state.filename, name: 'Component', hash });
	const { code, map } = render_stylesheet(source, analysis, { dev: options.dev, filename, cssOutputFilename: output || undefined });
	return { ...result, code, map: map.toString() };
}

const inputs = [];
let real = 0;
collect(svelte, dirs).forEach((input, i) => {
	if (!input.content) return;
	const component = path.extname(input.name) === '.svelte';
	// every mode for Svelte's own tests, and one for the rest, which is much bigger
	const modes = input.name.startsWith(path.resolve(svelte)) ? MODES : [MODES[i % MODES.length]];
	modes.forEach((mode, j) => {
		const [filename, output] = FILES[(i + j) % FILES.length];
		const variant = { ...input, mode, filename, output };
		if (component) variant.css = attempt(() => analyze_real(variant)).value;
		if (variant.css) real += 1;
		// Svelte never returns if nothing after the name of keyframes has a space or a brace
		else variant.source += ' {';
		inputs.push(variant);
	});
});
const whole = inputs.length;
for (let i = 0; i < mutations; i += 1) {
	const { source, content } = inputs[pick(whole)];
	const sheet = source.slice(content, source.indexOf('</style', content));
	const at = sheet.length > 1500 ? pick(sheet.length - 1500) : 0;
	const css = i % 3 ? mutate(sheet.slice(at, at + 1500), pick) : sheet;
	const [filename, output] = FILES[pick(FILES.length)];
	inputs.push({ ...style(`mutation ${i}`, `<style>${css}</style> {`, 0), mode: MODES[pick(4)], filename, output });
}

const theirs = inputs.map((input) => attempt(() => expected(input)));
const results = await run('css-output', inputs, ({ source, start, content, mode, filename, output, used, scoped }) =>
	[bytes(source, start), bytes(source, content), mode, filename, output, used ?? '', scoped ?? ''].join(' ')
);

const sort = (list) => list?.sort((a, b) => (a < b ? -1 : 1));
const counts = { same: 0, 'same error': 0, 'svelte crashes, we give an error': 0, different: 0 };
const errors = new Set();
const crashes = {};
let shown = 0;
inputs.forEach((input, i) => {
	const ours = results[i];
	const { value, error, crash } = theirs[i];
	let what;
	if (crash || error || ours.error) {
		const message = crash ? `${crash}`.replace(/\d+/g, 'N') : undefined;
		if (crash) crashes[message] = (crashes[message] ?? 0) + 1;
		if (error) errors.add(error.code);
		if (crash ? !ours.error : JSON.stringify(ours.error) !== JSON.stringify(error)) what = ['error', ours.error, error ?? message];
	} else {
		for (const key in value) {
			if (key === 'rules' || Array.isArray(value[key]) && typeof value[key][0] === 'number') sort(value[key]), sort(ours[key]);
			const [a, b] = [ours[key], value[key]].map((part) => (typeof part === 'string' ? part : JSON.stringify(part)));
			if (a !== b) what ??= [key, a, b];
		}
	}
	counts[what ? 'different' : crash ? 'svelte crashes, we give an error' : error ? 'same error' : 'same'] += 1;
	if (!what || shown >= show) return;
	shown += 1;
	const [key, a, b] = what.map((part) => (typeof part === 'string' ? part : JSON.stringify(part) ?? 'none'));
	let at = 0;
	while (at < a.length && a[at] === b[at]) at += 1;
	const from = Math.max(0, at - 200);
	const css = input.source.length < 3000 ? `\n${input.source}` : '';
	console.log(`different ${key}: ${input.name} (${input.mode}, used ${input.used}, scoped ${input.scoped})${css}`);
	console.log(`  ours:   ${a.slice(from, at + 200)}\n  svelte: ${b.slice(from, at + 200)}`);
});
console.log(`${whole} stylesheets (${real} with Svelte's own pruning), ${mutations} mutations`, counts);
console.log(`${errors.size} kinds of errors:`, [...errors].sort().join(' '));
if (Object.keys(crashes).length) console.log('crashes in Svelte:', crashes);
process.exitCode = counts.different || !counts.same || !counts['same error'] ? 1 : 0;
