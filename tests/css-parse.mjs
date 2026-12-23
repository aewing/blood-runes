// Compares our CSS parser with Svelte's: the same tree, or the same error at the same position.
// usage: node tests/css-parse.mjs SVELTE_PACKAGE [DIR...] [--show N] [--mutations N] [--seed N]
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
const { Parser, parse, parseCss, read_style, state } = await load(svelte);

const inputs = collect(svelte, dirs);
const whole = inputs.length;
const sheets = inputs.map(({ source, content }) => {
	const end = source.indexOf('</style', content);
	return content ? source.slice(content, end < 0 ? undefined : end) : source;
});
for (let i = 0; i < mutations; i += 1) {
	const sheet = sheets[pick(sheets.length)];
	const at = sheet.length > 1500 ? pick(sheet.length - 1500) : 0;
	const css = mutate(sheet.slice(at, at + 1500), pick);
	const name = `mutation ${i}: ${JSON.stringify(css)}`;
	inputs.push(i % 4 ? style(name, `<style>${css}</style>`, 0) : { name, source: css.replace(/^\ufeff/, ''), start: 0, content: 0 });
}

function clean(node) {
	if (!node || typeof node !== 'object') return;
	delete node.metadata;
	Object.values(node).forEach(clean);
}

// The style reader alone, so that an error in the rest of the component doesn't get in the way.
function read(source, start, content) {
	state.reset({ warning: () => false, filename: undefined });
	state.set_source(source);
	const parser = Parser.forCss(source.trimEnd());
	parser.index = content;
	const css = read_style(parser, start, []);
	clean(css);
	return css;
}

function expected({ source, start, content }, i) {
	if (!content) return attempt(() => parseCss(source));
	if (i < whole) {
		const { value } = attempt(() => parse(source, { modern: true }).css);
		if (value?.content.start === content) {
			value.attributes = [];
			value.content.comment = null;
			return { value };
		}
	}
	return attempt(() => read(source, start, content));
}

const results = await run('css-parse', inputs, ({ source, start, content }) => `${bytes(source, start)} ${bytes(source, content)}`);

const counts = { 'same tree': 0, 'same error': 0, 'svelte crashes, we give an error': 0, different: 0 };
let shown = 0;
inputs.forEach((input, i) => {
	const theirs = expected(input, i);
	const ours = results[i];
	const a = JSON.stringify(ours.error ?? ours.tree);
	const b = theirs.crash ? `${theirs.crash}` : JSON.stringify(theirs.error ?? theirs.value);
	const kind = theirs.crash && ours.error ? 'svelte crashes, we give an error' : a !== b ? 'different' : ours.error ? 'same error' : 'same tree';
	counts[kind] += 1;
	if (kind !== 'different' || shown >= show) return;
	shown += 1;
	let at = 0;
	while (a[at] === b[at]) at += 1;
	const from = Math.max(0, at - 200);
	console.log(`different: ${input.name}\n  ours:   ${a.slice(from, at + 200)}\n  svelte: ${b.slice(from, at + 200)}`);
});
console.log(`${whole} stylesheets, ${mutations} mutations`, counts);
process.exitCode = counts.different || !counts['same tree'] || !counts['same error'] ? 1 : 0;
