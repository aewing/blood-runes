// Compares which selectors we find used, and which selectors and elements get a class, with
// Svelte's. Uses the components in Svelte's tests and in the given folders, the same templates with
// each other's styles, and generated components.
// usage: node tests/css-prune.mjs SVELTE_PACKAGE [DIR...] [--show N] [--mixed N] [--generated N] [--seed N]
import { attempt, byte_offsets, collect, load, mutate, random, run, visit } from './css-inputs.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
	const at = args.indexOf(name);
	return at < 0 ? fallback : Number(args.splice(at, 2)[1]);
};
const show = option('--show', 1);
const mixed = option('--mixed', 3000);
const generated = option('--generated', 6000);
const pick = random(option('--seed', 1));
const [svelte, ...dirs] = args;
const { analyze } = await load(svelte);

const one = (...list) => list[pick(list.length)];
const chance = (n) => pick(100) < n;
const repeat = (n, fn, glue = '') => Array.from({ length: n }, fn).join(glue);

// A generator of components. Few names, so that selectors often match.
let snippets;
let slots;
let nesting;
const word = () => one('x', 'y', 'z');
const expression = () => one(`c ? 'x' : 'y'`, `c && 'x'`, `c || 'y'`, `cls`, `'z'`, `[c && 'x', 'y']`, `{ x: c, y: 1 }`, `{ [c]: 1 }`, `['x', { z: c }]`, `c ? 1 : 0`, `c ? null : 'x y'`, `c ?? 'z'`, `cls && 'x'`, '`x`', `c ? 'x ' : 'z'`, `c ? ' y' : 'x'`);

function attribute() {
	return one(
		() => ` class="${repeat(1 + pick(2), word, ' ')}"`,
		() => ` class="${repeat(1 + pick(2), word, ' ')}"`,
		() => ` class={${expression()}}`,
		() => ` class="${one('', word(), word() + ' ')}{${expression()}}${one('', ' ', word(), ' ' + word())}{${expression()}}"`,
		() => ` class:${word()}={c}`,
		() => ` id="i"`,
		() => ` id={${one(`'i'`, 'cls', `c ? 'i' : 'j'`)}}`,
		() => ` data-v="${one('Foo', 'foo', 'x-y', 'x y', '')}"`,
		() => ` data-v={${expression()}}`,
		() => ` data-v={c ? ${one('1.50', '0x10', '1e3', '.5')} : ${one('10n', '0x1Fn', 'true', '/x/gi')}}`,
		() => ` data-v="{${expression()}}${one('', word())}{${expression()}}"`,
		() => ` type="${one('TEXT', 'text')}"`,
		() => ` hidden`,
		() => ` style:color={c}`,
		() => (chance(20) ? ' {...rest}' : '')
	)();
}

const attributes = (extra = '') => {
	const list = new Map();
	for (let n = pick(3); n > 0; n -= 1) {
		const text = attribute();
		list.set(/^ ([\w-]*(:\w)?)/.exec(text)?.[1], text);
	}
	return extra + [...list.values()].join('');
};

function node(depth, in_component) {
	const inside = () => (depth > 0 ? nodes(depth - 1) : '');
	const slot = in_component && slots && chance(50) ? ` slot="${one('a', 'b')}"` : '';
	const kind = pick(26);
	if (kind < 11 || depth === 0) {
		if (chance(5)) return `<x-y>${repeat(1 + pick(4), () => `<div${one('', ' slot="a"', ' SLOT={c}')}${attributes()}></div>`)}</x-y>`;
		const tag = one('div', 'div', 'span', 'section', 'details');
		return `<${tag}${attributes(slot)}>${inside()}</${tag}>`;
	}
	if (kind < 12) return `<svelte:element this={cls}${attributes(slot)}>${inside()}</svelte:element>`;
	if (kind < 14) return `{#if c}${inside()}${one('', `{:else}${inside()}`, `{:else if k}${inside()}`, `{:else if k}${inside()}{:else}${inside()}`)}{/if}`;
	if (kind < 16) return `{#each items as item}${inside()}${one('', `{:else}${inside()}`)}{/each}`;
	if (kind < 17) return `{#await p}${one('', inside())}{:then}${inside()}${one('', `{:catch}${inside()}`)}{/await}`;
	if (kind < 18) return `{#key k}${inside()}{/key}`;
	if (kind < 19) return `<select${attributes(slot)}>${one('', '<button><selectedcontent></selectedcontent></button>')}<option${attributes()}>${inside()}</option></select>`;
	if (kind < 20) return `<svelte:boundary>${inside()}</svelte:boundary>`;
	if (kind < 23) {
		const props = slots ? '' : one('', '', ' {s0}', ' a={s1}', ' a={c}', ' {...rest}', ' a="b"', ' {children}');
		const inner = chance(70) ? repeat(1 + pick(3), () => node(depth - 1, true)) : '';
		return one(`<Foo${slot}${props}>${inner}</Foo>`, `<svelte:component this={Foo}${slot}${props}>${inner}</svelte:component>`);
	}
	if (slots) return one('<slot />', `<slot name="s">${inside()}</slot>`, `<slot name="t"></slot>`);
	if (kind < 24 && snippets < 3) return `{#snippet s${snippets++}()}${inside()}{/snippet}`;
	return one('{@render s0?.()}', '{@render s1?.()}', '{@render s2?.()}', '{@render children?.()}', '{@render (c ? s0 : s1)()}');
}

const nodes = (depth) => repeat(1 + pick(3), () => node(depth) + one('', '', ' ', 'text', '{c}', '<!-- a -->'));

function simple(depth) {
	const inner = () => (depth > 0 ? list(depth - 1) : '.x');
	return one(
		() => `.${word()}`,
		() => `.${word()}`,
		() => `.${word()}`,
		() => '#i',
		() => one('.false', `[data-v=${one('false', 'NaN', `'0'`, `'1'`, 'null', `''`, `'1.5'`, `'16'`, `'1000'`, `'0.5'`, `'10'`, `'31'`, 'true', `'/x/gi'`)}]`),
		() => one('[data-v]', `[data-v='foo' i]`, `[data-v="Foo"]`, '[data-v~=x]', '[data-v|=x]', '[data-v^=x]', '[data-v$=y]', `[data-v*='-']`, '[type=text]', '[type=text s]', '[open]', '[hidden]', '[class]', `[class^='x']`, '[style]', '[id=i]'),
		() => one(':hover', '::before', ':nth-child(2n + 1)', ':first-child'),
		() => `:is(${inner()})`,
		() => `:where(${inner()})`,
		() => `:not(${inner()})`,
		() => `:has(${one('', '', '> ', '+ ', '~ ')}${inner()})`,
		() => (chance(40) ? `:global(.${word()})` : '.x'),
		() => (chance(40) ? one(':root', ':host', ':global') : '.y')
	)();
}

function compound(depth) {
	const first = one('', '', '', 'div', 'span', 'section', 'details', 'option', 'selectedcontent', 'select', '*', 'DIV', nesting ? '&' : '');
	return first + repeat(first ? pick(2) : 1 + pick(3) % 2, () => simple(depth)) || 'p';
}

const complex = (depth) => repeat(one(1, 1, 2, 2, 3), () => compound(depth), one(' ', ' ', ' > ', ' + ', ' ~ ', ' ~ '));
const list = (depth) => repeat(one(1, 1, 1, 2), () => complex(depth), ', ');

function rule(depth) {
	const selector = chance(5) ? ':global' : list(1);
	if (depth === 0 || chance(50)) return `${selector} { ${selector === ':global' ? '' : 'color: red;'} }\n`;
	const outer = nesting;
	nesting = true;
	const nested = repeat(1 + pick(2), () => one('', '', '> ', '+ ') + rule(depth - 1));
	nesting = outer;
	return `${selector} { ${nested} }\n`;
}

const script = `<script>
	import Foo from './Foo.svelte';
	let { c, cls, items, p, k, children, ...rest } = $props();
	const { s0, s1, s2 } = {};
</script>
`;

function generate() {
	snippets = 0;
	nesting = false;
	slots = chance(25);
	const head = chance(10) ? `<svelte:head><meta class="x" /></svelte:head>` : '';
	const body = head + nodes(3);
	// snippets that are not declared come from the script
	const declared = script.replace(/const \{ (.*) \} = \{\};/, () => {
		const rest = [0, 1, 2].filter((i) => i >= snippets).map((i) => `s${i}`);
		return rest.length ? `const { ${rest.join(', ')} } = $props.id();` : '';
	});
	return `${declared.replace('$props.id()', 'items')}${body}\n<style>\n${repeat(3, () => rule(2))}</style>`;
}

const inputs = collect(svelte, dirs).filter(({ name }) => name.endsWith('.svelte'));
const whole = inputs.length;
const templates = inputs.filter(({ name }) => name.includes('/tests/css/'));
for (let i = 0; i < mixed; i += 1) {
	const [a, b] = [templates[pick(templates.length)], templates[pick(templates.length)]];
	const css = b.source.slice(b.content, b.source.indexOf('</style', b.content));
	const end = a.source.indexOf('</style', a.content);
	inputs.push({ name: `mix ${i}`, source: a.source.slice(0, a.content) + (i % 2 ? mutate(css, pick) : css) + a.source.slice(end) });
}
for (let i = 0; i < generated; i += 1) inputs.push({ name: `generated ${i}`, source: generate() });

function expected(input) {
	const { css, snippet_renderers, elements } = analyze(input.source);
	if (!css.ast) return;
	const at = byte_offsets(input.source);
	const start = (node) => at(node.start);
	input.renderers = [...snippet_renderers].map(([node, resolved]) => `${start(node)}:${resolved ? [...node.metadata.snippets].map(start).join() : '*'}`).join(';');
	const used = [];
	const scoped = [];
	visit(css.ast, (node) => {
		if (node.type === 'ComplexSelector' && node.metadata.used) used.push(start(node));
		if (node.type === 'RelativeSelector' && node.metadata.scoped) scoped.push(start(node));
	});
	return { used, scoped, elements: elements.filter((element) => element.metadata.scoped).map(start) };
}

const counts = { same: 0, different: 0, 'our parser fails': 0, 'Svelte crashes, we give an error': 0, 'error in Svelte, left out': 0 };
const reasons = {};
const compared = inputs.filter((input) => {
	input.theirs = attempt(() => expected(input));
	const { value, error, crash } = input.theirs;
	if (!value && !error && !crash) return;
	if (error) counts['error in Svelte, left out'] += 1;
	if (error || crash) reasons[error?.code ?? `${crash}`] = (reasons[error?.code ?? `${crash}`] ?? 0) + 1;
	return !error;
});
const results = await run('css-prune', compared, ({ renderers }) => `0 0 ${renderers ?? ''}`);
let shown = 0;
let matches = 0;
compared.forEach((input, i) => {
	const ours = results[i];
	const { value, crash } = input.theirs;
	const [a, b] = [ours, value].map((part) => JSON.stringify(['used', 'scoped', 'elements'].map((key) => part?.[key]?.sort((a, b) => a - b))));
	const known = ours.error && ours.error.code !== 'css_unsupported';
	const kind = crash ? (ours.error ? 'Svelte crashes, we give an error' : 'different') : known ? 'our parser fails' : a === b && !ours.error ? 'same' : 'different';
	counts[kind] += 1;
	if (kind === 'same') matches += value.elements.length;
	if (kind !== 'different' && kind !== 'our parser fails' || shown >= show) return;
	shown += 1;
	console.log(`${kind}: ${input.name}\n${input.source.length < 5000 ? input.source : ''}`);
	console.log(`  renderers: ${input.renderers}\n  ours:   ${ours.error ? JSON.stringify(ours.error) : a}\n  svelte: ${crash ?? b}`);
});
console.log(`${whole} components, ${mixed} mixed, ${generated} generated, ${matches} elements with a class`, counts);
if (show > 1) console.log(reasons);
process.exitCode = counts.different || !counts.same || !matches ? 1 : 0;
