// Writes components with random elements, roles, `aria-` attributes and handlers, for a comparison
// of the accessibility warnings.
// usage: node tests/a11y-inputs.mjs SVELTE_PACKAGE OUT [--files N] [--seed N]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name, value) => {
	const at = args.indexOf(name);
	return at < 0 ? value : args.splice(at, 2)[1];
};
const files = +option('--files', 200);
let seed = +option('--seed', 1);
const [svelte, out] = args;
const require = createRequire(path.join(path.resolve(svelte), 'package.json'));
const { aria, roles, elementRoles } = require('aria-query');
const { elementAXObjects } = require('axobject-query');

const random = (n) => {
	seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
	return (seed >>> 8) % n;
};
const pick = (list) => list[random(list.length)];
const patterns = [...elementRoles.keys(), ...elementAXObjects.keys()];
const names = [...new Set(patterns.map(({ name }) => name)), 'video', 'audio', 'label', 'figure', 'figcaption', 'marquee', 'blink', 'iframe', 'div', 'span', 'button', 'a']
	.filter((name) => /^[a-z0-9]+$/.test(name) && !['script', 'style', 'html', 'head', 'body', 'title', 'slot', 'option', 'optgroup'].includes(name));
const empty = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr', 'keygen']);
// Text and most elements would be an error in these.
const strict = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup', 'select', 'datalist', 'menuitem']);
const role_names = roles.keys();
const values = ['', 'true', 'false', 'mixed', '0', '1.5', '-1', 'x', 'page', 'polite', 'copy move', 'additions  text', ' 2 ', '1e3', 'TRUE', 'é'];
const events = ['click', 'keydown', 'keyup', 'mouseover', 'mouseout', 'focus', 'blur', 'focusin', 'focusout', 'drag', 'touchstart', 'load', 'pointerdown'];
const quote = (value) => (random(8) === 0 ? '{value}' : random(20) === 0 ? null : `"${value}"`);

function attribute() {
	const make = pick([
		() => ['role', quote(random(6) ? pick(role_names) : pick(['Button', 'none button', 'nope link', 'buton', ' ', 'BUTTON é', 'widget main']))],
		() => ['role', quote(pick(role_names))],
		() => [random(12) ? pick(aria.keys()) : pick(['aria-labeledby', 'aria-foo', 'ARIA-hidden', 'aria-']), quote(pick(values))],
		() => [`on${pick(events)}`, '{handler}'],
		() => [`on${pick(events)}`, '{() => {}}'],
		() => [pick(['tabindex', 'contenteditable', 'accesskey', 'autofocus', 'scope', 'disabled', 'inert', 'title', 'id', 'name', 'popover']), quote(pick(values))],
		() => [pick(['href', 'xlink:href']), quote(pick(['#', '', '/a', 'javascript:void(0)', ' JavaScript:x', 'xjavascript:']))],
		() => ['autocomplete', quote(pick(['', 'on', 'section-a shipping name', 'home tel', 'name webauthn', 'tel  webauthn', 'billing', 'work', 'section-x', 'Email', 'x', ' off ']))],
		() => ['alt', quote(pick(['', 'a photo', 'photograph', 'Image of x', 'my_picture', 'cat']))],
		() => [pick(['autoplay', 'muted', 'src', 'for', 'list', 'kind']), pick([null, '""', '"captions"', '{true}', '{false}', "{''}", '{value}'])]
	]);
	const pattern = pick(patterns).attributes?.[0];
	if (pattern && random(3) === 0) return [pattern.name, pattern.value === undefined ? null : `"${pattern.value}"`];
	return make();
}

function element(depth) {
	const base = pick(names);
	if (depth && /^(t[dhr]|tbody|thead|tfoot|col|colgroup|caption|table|select|h\d|p|a|button|form|label|li|dt|dd|figcaption|main)$/.test(base)) return element(depth);
	const pattern = random(2) ? pick(patterns.filter(({ name }) => name === base).concat({})) : {};
	const attributes = new Map((pattern.attributes ?? []).filter(({ constraints }) => !constraints?.includes('undefined')).map(({ name, value }) => [name, value === undefined ? null : `"${value}"`]));
	for (let n = random(5); n > 0; n--) {
		const [name, value] = attribute();
		if (![...attributes.keys()].some((known) => known.toLowerCase() === name.toLowerCase())) attributes.set(name, value);
	}
	let text = [...attributes].map(([name, value]) => ` ${name}${value === null ? '' : `=${value}`}`).join('');
	if (random(15) === 0) text += ' {...rest}';
	if (random(25) === 0) text += ' bind:innerHTML={value} contenteditable';
	const name = random(25) === 0 ? 'svelte:element' : base;
	if (name !== base) text += ` this="${base}"`;
	else if (empty.has(name)) return `<${name}${text}>`;
	const inside = depth > 2 || strict.has(name) ? '' : pick([() => '', () => 'text', () => '&nbsp;', () => '{value}', () => element(depth + 1), () => element(depth + 1), () => ` ${element(depth + 1)}${element(depth + 1)} x`, () => '<Thing />', () => '<img alt="x">', () => '<!-- c -->', () => '{#if value}<input>{/if}'])();
	return `<${name}${text}>${inside}</${name}>`;
}

fs.mkdirSync(out, { recursive: true });
for (let i = 0; i < files; i++) {
	// Each element is in a block of its own, where a wrong place for it is only a warning.
	const elements = Array.from({ length: 12 }, () => `{#if value}${element(0)}{/if}`);
	fs.writeFileSync(path.join(out, `${i}.svelte`), `<script>\n\timport Thing from './Thing.svelte';\n\tlet { ...rest } = $props();\n\tlet value = $state();\n\tfunction handler() {}\n</script>\n\n${elements.join('\n')}\n`);
}
