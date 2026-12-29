// What `runes lsp` does besides answering about components: scripts next to them, configs that change, projects
// without a tsconfig or TypeScript, and editors that can do less.
// usage: node tests/lsp-session.mjs. Needs out/runes, `npm ci --prefix tests/lsp --ignore-scripts` and the same
// for tests/check.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bridge, place } from '../tools/bridge.mjs';
import { Client } from './lsp-client.mjs';
import { descendants } from './processes.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const runes = path.join(root, 'out/runes');
const app = path.join(root, 'tests/lsp/app');
const uri = (file) => pathToFileURL(file).href;
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

let failed = false;
function check(name, actual, expected) {
	const [a, b] = [actual, expected].map((value) => JSON.stringify(value, null, 1));
	console.log(`${a === b ? 'right' : 'WRONG'}: ${name}`);
	if (a === b) return;
	failed = true;
	console.log(`expected: ${b}\nactual: ${a}`);
}

/** A server with some files open. */
async function open(folder, files, options = [], settings = {}) {
	const client = new Client(runes, ['lsp', ...options], { cwd: folder, ...settings });
	client.capabilities = (await client.start(settings.start)).capabilities;
	client.text = (name) => fs.readFileSync(path.join(folder, name), 'utf8');
	client.at = (name, word, nth = 0) => {
		let at = -1;
		for (let i = 0; i <= nth; i++) at = client.text(name).indexOf(word, at + 1);
		const before = client.text(name).slice(0, at);
		return { textDocument: { uri: uri(path.join(folder, name)) }, position: { line: before.split('\n').length - 1, character: at - before.lastIndexOf('\n') - 1 } };
	};
	client.problems = (name) => (client.diagnostics.get(uri(path.join(folder, name)))?.diagnostics ?? []).filter((item) => item.severity <= 2).map((item) => item.code);
	/** Waits for problems that fit, and gives those that are there in the end. */
	client.settle = async (name, codes) => {
		const wanted = JSON.stringify(codes);
		for (let i = 0; i < 400 && JSON.stringify(client.problems(name)) !== wanted; i++) await sleep(20);
		return client.problems(name);
	};
	client.open = (name, text = client.text(name)) => client.notify('textDocument/didOpen', { textDocument: { uri: uri(path.join(folder, name)), languageId: name.endsWith('.svelte') ? 'svelte' : 'typescript', version: 1, text } });
	client.names = (list) => [...new Set((list ?? []).map((item) => path.relative(folder, fileURLToPath(item.uri ?? item.targetUri)).replaceAll('\\', '/')))].sort();
	for (const file of files) client.open(file);
	return client;
}

async function scripts() {
	const client = await open(app, ['src/main.ts', 'src/App.svelte']);
	const ask = (method, name, word, nth, more) => client.request(`textDocument/${method}`, { ...client.at(name, word, nth), ...more });
	check('a script finds its component', client.names(await ask('definition', 'src/main.ts', 'Row')), ['src/lib/Row.svelte']);
	check('a script finds only the components that use something', client.names(await ask('references', 'src/main.ts', 'make', 0, { context: { includeDeclaration: true } })), ['src/App.svelte', 'src/Plain.svelte']);
	check('hovers in scripts are left to others', await ask('hover', 'src/main.ts', 'make'), null);
	const edit = await ask('rename', 'src/lib/shapes.ts', 'make(', 0, { newName: 'create' });
	check('a rename of what a script exports reaches components', Object.keys(edit.changes).map((address) => path.basename(address)).sort(), ['App.svelte', 'Plain.svelte', 'main.ts', 'shapes.ts']);
	const refused = await ask('rename', 'src/App.svelte', 'oninput', 0, { newName: 'x' }).catch((error) => error.message);
	check('names of packages stay', refused, "textDocument/rename: This name belongs to a package, so it can't be changed.");
	const name = await ask('prepareRename', 'src/App.svelte', '$total');
	check('the name of a store is without its $', [name.placeholder, name.range.end.character - name.range.start.character], ['total', 5]);
	const marks = await ask('documentHighlight', 'src/App.svelte', '$total');
	check('a store is marked where it is used', marks.map((mark) => mark.range.start.line + 1).sort(), [15, 20, 4]);
	client.notify('textDocument/didOpen', { textDocument: { uri: uri(path.join(app, 'src/lib/shapes.ts')), languageId: 'typescript', version: 1, text: client.text('src/lib/shapes.ts').replace('name: string;', 'title: string;') } });
	check('unsaved scripts count in components', await client.settle('src/App.svelte', [2339, 2339, 2339, 2551]).then((codes) => codes.filter((code) => typeof code === 'number').length > 0), true);
	check('problems of scripts are left to others', client.diagnostics.has(uri(path.join(app, 'src/lib/shapes.ts'))), false);
	check('an unknown request is refused', await client.request('textDocument/codeLens', {}).catch((error) => error.code), -32601);
	check('it ends with 0', await client.stop(), 0);

	const all = await open(path.join(root, 'tests/check/app'), ['src/lib/numbers.ts'], ['--scripts']);
	check('with --scripts, their problems are shown', await all.settle('src/lib/numbers.ts', [2322, 2339]), [2322, 2339]);
	check('with --scripts, hovers are answered', (await all.request('textDocument/hover', all.at('src/lib/numbers.ts', 'area')))?.contents.value.includes('area'), true);
	await all.stop();
}

/** Completions with an import, and the component after accepting them. */
async function imports() {
	const client = await open(app, []);
	const cases = [
		['a name in the script', '<script lang="ts">\n\tlet a = 1;\n\toutl|\n</script>\n', 'outline', /^<script lang="ts">\n+\s+import \{ outline \} from "\.\/lib\/shapes";\n[^]*outline\n<\/script>\n$/],
		['a name in the template', '<script lang="ts">\n\tlet a = 1;\n</script>\n\n<p>{a}{outl|}</p>\n', 'outline', /^<script lang="ts">\n+\s+import \{ outline \} from "\.\/lib\/shapes";\n[^]*<p>\{a\}\{outline\}<\/p>\n$/],
		['a component', '<script lang="ts">\n\tlet a = 1;\n</script>\n\n<Ro| />\n', 'Row', /^<script lang="ts">\n+\s+import Row from "\.\/lib\/Row\.svelte";\n[^]*<Row \/>\n$/],
		['a component where there is no script', '<Ro| />\n', 'Row', /^<script lang="ts">\n\timport Row from "\.\/lib\/Row\.svelte";\n<\/script>\n\n<Row \/>\n$/]
	];
	for (const [i, [name, marked, label, expected]] of cases.entries()) {
		const address = uri(path.join(app, `src/New${i}.svelte`));
		const cursor = marked.indexOf('|');
		const text = marked.replace('|', '');
		const before = text.slice(0, cursor);
		client.notify('textDocument/didOpen', { textDocument: { uri: address, languageId: 'svelte', version: 1, text } });
		const list = await client.request('textDocument/completion', { textDocument: { uri: address }, position: { line: before.split('\n').length - 1, character: cursor - before.lastIndexOf('\n') - 1 } });
		const item = await client.request('completionItem/resolve', list.items.find((item) => item.label === label));
		const offset = ({ line, character }) => text.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0) + character;
		let result = before.replace(/\w*$/, label) + text.slice(cursor);
		for (const edit of item.additionalTextEdits) result = result.slice(0, offset(edit.range.start)) + edit.newText + result.slice(offset(edit.range.end));
		check(`${name} is imported`, expected.test(result) || result, true);
	}
	await client.stop();
}

/** Tags that someone is typing: which props are offered. */
async function tags() {
	const client = await open(app, []);
	const script = '<script lang="ts">\n\timport Row from "./lib/Row.svelte";\n\tconst shape = { name: "", size: 1 };\n</script>\n\n';
	const cases = [
		['at the end of the file', '<Row |', ['children', 'label', 'onpick', 'open', 'shape']],
		['with a letter', '<Row sh|', ['children', 'label', 'onpick', 'open', 'shape']],
		['in front of other elements', '<div>\n\t<Row {shape} |\n\t<p>{shape.name}</p>\n</div>\n', ['children', 'label', 'onpick', 'open']],
		['with an end', '<Row {shape} | />', ['children', 'label', 'onpick', 'open']]
	];
	for (const [i, [name, marked, expected]] of cases.entries()) {
		const address = uri(path.join(app, `src/Tag${i}.svelte`));
		const text = script + marked.replace('|', '');
		const before = (script + marked).split('|')[0];
		client.notify('textDocument/didOpen', { textDocument: { uri: address, languageId: 'svelte', version: 1, text } });
		const list = await client.request('textDocument/completion', { textDocument: { uri: address }, position: { line: before.split('\n').length - 1, character: before.length - before.lastIndexOf('\n') - 1 } });
		check(`props ${name}`, (list?.items ?? []).map((item) => item.label.replace('?', '')).sort().slice(0, 8), expected);
	}
	await client.stop();
}

/** Opens a text with a `^` in it, and asks for completions there. */
let opened = 0;
async function complete(client, folder, marked, isKept = false) {
	const address = uri(path.join(folder, `src/Typed${opened++}.svelte`));
	const text = marked.replace('^', '');
	const before = marked.split('^')[0];
	client.notify('textDocument/didOpen', { textDocument: { uri: address, languageId: 'svelte', version: 1, text } });
	const list = await client.request('textDocument/completion', { textDocument: { uri: address }, position: { line: before.split('\n').length - 1, character: before.length - before.lastIndexOf('\n') - 1 } });
	if (!isKept) client.notify('textDocument/didClose', { textDocument: { uri: address } });
	return { text, items: list?.items ?? [], labels: (list?.items ?? []).map((item) => item.label) };
}

/** The text after accepting a completion, in an editor that has places for the cursor. */
const accept = ({ text, items }, label) => {
	const item = items.find((item) => item.label === label);
	if (!item) return `${label} is not there`;
	const lines = text.split('\n');
	const { start, end } = item.textEdit.range;
	lines[start.line] = lines[start.line].slice(0, start.character) + item.textEdit.newText + lines[start.line].slice(end.character);
	return lines[start.line].trim();
};

/** Attributes, directives, elements and styles. */
async function names() {
	const client = await open(app, []);
	const script = '<script lang="ts">\n\timport Row from "./lib/Row.svelte";\n\timport Old from "./lib/Old.svelte";\n\tlet ok = $state(true);\n\tfunction act(node: HTMLElement) {}\n</script>\n\n';
	const all = await Promise.all(
		[
			['an attribute in front of others', '<p ti^ class="a"></p>', 'title', 'title class="a"', ['children', 'bind', 'Row']],
			['an attribute behind others', '<p class="a" ti^></p>', 'title', '<p class="a" title></p>', ['act', 'globalThis']],
			['bind: on an element', '<input bind:^>', 'bind:value', '<input bind:value>', ['bind:type', 'class:', 'value']],
			['bind: on a component', '<Row bind:o^ />', 'bind:open', '<Row bind:open />', ['ok', 'class:']],
			['class: with the classes of the styles', '<p class:^></p>\n<style>\n\t.big { color: red }\n</style>', 'big', '<p class:big></p>', ['title']],
			['class with the classes of the styles', '<p class="a b^"></p>\n<style>\n\t.big { color: red }\n</style>', 'big', '<p class="a big"></p>', ['title']],
			['style:', '<p style:col^></p>', 'color', '<p style:color></p>', ['title', 'red']],
			['use: with nothing', '<p use:^></p>', 'act', '<p use:act></p>', ['globalThis']],
			['on: on an element', '<p on:^></p>', 'on:click', '<p on:click></p>', ['onclick']],
			['modifiers', '<p on:click|^></p>', 'once', '<p on:click|once></p>', ['title']],
			['on: with events of a component', '<Old on:^ />', 'on:pick', '<Old on:pick />', ['on:click']],
			['let: with values of a slot', '<Old let:^ />', 'let:double', '<Old let:double />', ['ok']],
			['elements', '<bu^', 'button', '<button', ['globalThis', 'ok', 'shapes']],
			['components of the script', '<R^', 'Row', '<Row', ['globalThis', 'ok']],
			['the end of an element', '<div>\n\t<br><p>a</^\n</div>', 'p', '<br><p>a</p>', ['div', 'br']],
			['a property', '<style>\n\tp { dis^ }\n</style>', 'display', 'p { display: $1; }', ['red', 'p']],
			['a value', '<style>\n\tp { display: ^; }\n</style>', 'flex', 'p { display: flex; }', ['color', 'red']],
			['a colour', '<style>\n\tp { color: re^; }\n</style>', 'red', 'p { color: red; }', ['flex']],
			['a selector', '<b class="big"></b>\n<style>\n\t.^ { color: red }\n</style>', '.big', '.big { color: red }', ['p', 'color']],
			['a pseudo-class', '<style>\n\tp:ho^ { color: red }\n</style>', ':hover', 'p:hover { color: red }', ['p', 'color']],
			['a style attribute', '<p style="wid^"></p>', 'width', '<p style="width: $1;"></p>', ['title']]
		].map(async ([name, marked, label, expected, others]) => {
			const found = await complete(client, app, script + marked);
			return () => check(`completes ${name}`, [accept(found, label), others.filter((other) => found.labels.includes(other))], [expected.startsWith('title class') ? `<p ${expected}></p>` : expected, []]);
		})
	);
	for (const compare of all) compare();
	await client.stop();
}

/** Explanations next to completions, and colours. tests/lsp-official.mjs compares hovers with the official server. */
async function explanations() {
	const client = await open(app, ['src/Styled.svelte', 'src/App.svelte']);
	const ask = async (file, word, nth) => (await client.request('textDocument/hover', client.at(file, word, nth)))?.contents.value;
	const about = async (marked, label) => {
		const item = (await complete(client, app, marked, true)).items.find((item) => item.label === label);
		return item ? (await client.request('completionItem/resolve', item)).documentation?.value : `${label} is not there`;
	};
	const page = (text) => /\(https:\S+\/(\S+)\)$/.exec(text ?? '')?.[1];
	const pages = [];
	for (const input of [['<bu^', 'button'], ['<p ti^></p>', 'title'], ['<img sr^>', 'srcset'], ['<style>\n\tp { dis^ }\n</style>', 'display'], ['<style>\n\tp:ho^ {}\n</style>', ':hover'], ['<style>\n\tp::be^ {}\n</style>', '::before'], ['<style>\n\t@me^\n</style>', '@media'], ['<svelte:w^', 'window']]) pages.push(await about(...input));
	check('completions have explanations', [pages[2]?.includes('set of possible image sources'), ...pages.map(page)], [true, 'button', 'title', undefined, 'display', ':hover', '::before', '@media', 'svelte-window']);
	const list = await client.request('textDocument/completion', client.at('src/App.svelte', 'make(', 0));
	check('and a completion of TypeScript keeps its own', (await client.request('completionItem/resolve', list.items.find((item) => item.label === 'make'))).detail?.includes('make(') ?? false, true);
	const title = await ask('src/Styled.svelte', 'title="Name"');
	check('an attribute has its type and what it is', [title.startsWith('```typescript\n(property) title?: string'), page(title)], [true, 'title']);
	check('a variable of the styles has its value', await ask('src/Styled.svelte', '--accent', 1), '```css\n--accent: #ff3e00;\n```');
	check('a directive is explained', page(await ask('src/App.svelte', 'use:')), 'use');
	const document = { textDocument: client.at('src/Styled.svelte', 'a').textDocument };
	const white = (await client.request('textDocument/documentColor', document)).find((item) => item.color.red === 1 && item.color.green === 1);
	const ways = await client.request('textDocument/colorPresentation', { ...document, ...white });
	check('a colour can be written in every way', ways.map((item) => item.label), ['#ffffff', 'rgb(255, 255, 255)', 'hsl(0, 0%, 100%)', 'hwb(0 100% 0%)', 'lab(100% 0 0)', 'lch(100% 0 0)', 'oklab(100% 0 0)', 'oklch(100% 0 0)']);
	await client.stop();
	// Without Blood and TypeScript these are the same.
	const other = await open(path.join(root, 'tests/check/blood'), ['src/Typed.svelte'], ['--blood', path.join(root, 'none')]);
	check('and an attribute of a component with Blood', page((await other.request('textDocument/hover', other.at('src/Typed.svelte', 'onclick')))?.contents.value) ?? 'its type', 'its type');
	check('an element of a component with Blood', page((await other.request('textDocument/hover', other.at('src/Typed.svelte', 'button')))?.contents.value), 'button');
	await other.stop();
}

/** What can be done about a warning, and tags that change together. */
async function tools() {
	const client = await open(app, []);
	const address = uri(path.join(app, 'src/Tools.svelte'));
	const text = '<script lang="ts">\n\tlet { a } = $props();\n\tlet first = a;\n</script>\n\n<div>\n\t{#if a}\n\t\t<img src="a.png">\n\t{/if}\n\t{first}\n</div >\n\n<style>\n\t.gone { color: red }\n</style>\n';
	const lines = text.split('\n');
	client.notify('textDocument/didOpen', { textDocument: { uri: address, languageId: 'svelte', version: 1, text } });
	const problems = await client.settle('src/Tools.svelte', ['state_referenced_locally', 'a11y_missing_attribute', 'css_unused_selector']);
	const { diagnostics } = client.diagnostics.get(address);
	const fixes = async (code) => {
		const item = diagnostics.find((item) => item.code === code);
		const actions = await client.request('textDocument/codeAction', { textDocument: { uri: address }, range: item.range, context: { diagnostics: [item] } });
		return actions.filter((action) => action.title.startsWith('Ignore')).map((action) => Object.values(action.edit.changes)[0].map((edit) => [edit.range.start.line + 1, edit.newText]));
	};
	check('the warnings are there', problems.toSorted(), ['a11y_missing_attribute', 'css_unused_selector', 'state_referenced_locally']);
	check('a warning in the template can be ignored', await fixes('a11y_missing_attribute'), [[[8, '<!-- svelte-ignore a11y_missing_attribute -->\n\t\t']]]);
	check('and one in the script', await fixes('state_referenced_locally'), [[[3, '// svelte-ignore state_referenced_locally\n\t']]]);
	check('but not one in the styles', await fixes('css_unused_selector'), []);
	const at = (line, character) => ({ textDocument: { uri: address }, position: { line, character } });
	const spans = (list) => list.map(({ start, end }) => lines[start.line].slice(start.character, end.character) + start.line);
	check('tags are linked', spans((await client.request('textDocument/linkedEditingRange', at(5, 2))).ranges), ['div5', 'div10']);
	check('an element without an end is not', await client.request('textDocument/linkedEditingRange', at(7, 4)), null);
	const edit = await client.request('textDocument/rename', { ...at(10, 3), newName: 'section' });
	check('a rename changes both tags', edit.changes[address].map((item) => [item.range.start.line, item.newText]), [[5, 'section'], [10, 'section']]);
	check('and starts with the name of the tag', (await client.request('textDocument/prepareRename', at(10, 3))).placeholder, 'div');
	client.notify('textDocument/didChange', { textDocument: { uri: address, version: 2 }, contentChanges: [{ text: text.replace('let first = a', 'let first = ') }] });
	const outline = await client.request('textDocument/documentSymbol', { textDocument: { uri: address } });
	check('the outline stays while the script is broken', outline.map((item) => item.name), ['script', 'div', 'style']);
	await client.stop();

	const flat = await open(app, ['src/App.svelte'], [], { start: { capabilities: { textDocument: {} } } });
	const list = await flat.request('textDocument/documentSymbol', { textDocument: { uri: uri(path.join(app, 'src/App.svelte')) } });
	check('an editor without a tree gets a flat outline', list.every((item) => item.location && !item.children) && list.length > 10, true);
	await flat.stop();
}

/** Renames that reach what is hard to see, or don't happen. Each gives the text afterwards, or why not. */
async function renames() {
	const client = await open(app, []);
	const rename = async (marked, newName = 'other') => {
		const address = uri(path.join(app, `src/Rename${opened++}.svelte`));
		const text = marked.replace('^', '');
		const before = marked.split('^')[0];
		client.notify('textDocument/didOpen', { textDocument: { uri: address, languageId: 'svelte', version: 1, text } });
		const result = await client.request('textDocument/rename', { textDocument: { uri: address }, position: { line: before.split('\n').length - 1, character: before.length - before.lastIndexOf('\n') - 1 }, newName }).catch((error) => error.message);
		client.notify('textDocument/didClose', { textDocument: { uri: address } });
		if (typeof result === 'string') return result;
		const lines = text.split('\n');
		for (const { range, newText } of Object.values(result.changes)[0].toSorted((a, b) => b.range.start.character - a.range.start.character)) lines[range.start.line] = lines[range.start.line].slice(0, range.start.character) + newText + lines[range.start.line].slice(range.end.character);
		return lines.join('\n');
	};
	const script = '<script lang="ts">\n\tlet ^count = 1;\n</script>\n';
	for (const [name, template] of [['an end too many', '<p>{count}</p></div>'], ['a lone brace', '<p>{count}</p>{'], ['an attribute twice', '<p a="1" a="2">{count}</p>'], ['a brace that stays open', '<div a={count b=1>']]) {
		check(`no rename with ${name}`, /has a syntax error, so not every use of this name can be found/.test(await rename(script + template)), true);
	}
	const store = (name) => `<script lang="ts">\n\timport { writable } from "svelte/store";\n\tconst ${name} = writable(1);\n\tconst a = 'US $total'; // $total\n\tconst b = \`\${$${name.replace('^', '')}} $total\`;\n</script>\n<!-- $total -->\n<p title="is $total">Costs $total, {$${name.replace('^', '')}}</p>\n<style lang="scss">\n\t$total: 3px;\n</style>\n`;
	check('a rename of a store leaves texts, comments and styles', await rename(store('^total')), store('other'));
	check('a name that is exported as another', await rename('<script>\n\tlet ^className = "";\n\texport { className as class };\n</script>\n<p class={className}></p>'), '<script>\n\tlet other = "";\n\texport { other as class };\n</script>\n<p class={other}></p>');
	check('a name that is exported', await rename('<script lang="ts">\n\tfunction ^go() {}\n\texport { go };\n</script>\n<p>{go()}</p>'), '<script lang="ts">\n\tfunction other() {}\n\texport { other as go };\n</script>\n<p>{other()}</p>');
	check('a name inside of a function is another one', await rename('<script lang="ts">\n\tlet a = 1;\n\tfunction f(^a: number) { return a; }\n\texport { a };\n</script>'), '<script lang="ts">\n\tlet a = 1;\n\tfunction f(other: number) { return other; }\n\texport { a };\n</script>');
	const [kid, parent] = ['Kid', 'Parent'].map((name) => uri(path.join(app, `src/${name}.svelte`)));
	client.notify('textDocument/didOpen', { textDocument: { uri: kid, languageId: 'svelte', version: 1, text: '<script lang="ts">\n\tfunction go() {}\n\texport { go };\n</script>\n<p>{go()}</p>\n' } });
	client.notify('textDocument/didOpen', { textDocument: { uri: parent, languageId: 'svelte', version: 1, text: '<script lang="ts">\n\timport Kid from "./Kid.svelte";\n\tlet kid: Kid;\n\tfunction f() { kid.go(); }\n</script>\n<Kid bind:this={kid} />\n' } });
	const outside = await client.request('textDocument/rename', { textDocument: { uri: parent }, position: { line: 3, character: 21 }, newName: 'other' });
	check('a rename from a parent keeps the name inside', Object.values(outside.changes).map((edits) => edits.map((edit) => edit.newText)).sort(), [['go as other'], ['other']]);
	const broken = uri(path.join(app, 'src/Broken.svelte'));
	client.notify('textDocument/didOpen', { textDocument: { uri: broken, languageId: 'svelte', version: 1, text: '<script lang="ts">\n\timport { outline } from "./lib/shapes";\n</script>\n<p>{outline}</p></div>\n' } });
	client.open('src/lib/shapes.ts');
	check('no rename from a script if a component is broken', await client.request('textDocument/rename', { ...client.at('src/lib/shapes.ts', 'outline'), newName: 'other' }).catch((error) => error.message.includes('Broken.svelte has a syntax error')), true);
	const other = uri(path.join(app, 'src/Other.svelte'));
	client.notify('textDocument/didOpen', { textDocument: { uri: other, languageId: 'svelte', version: 1, text: '<script lang="ts">\n\tlet count = 1;\n\tlet size = 2;\n</script>\n<p>{count}</p></div>\n' } });
	check('a broken component does not matter for a local name', await rename('<script lang="ts">\n\tlet ^count = 1;\n</script>\n<p>{count}</p>'), '<script lang="ts">\n\tlet other = 1;\n</script>\n<p>{other}</p>');
	for (const [name, marked] of [['a prop', '<script lang="ts">\n\tlet { ^size }: { size: number } = $props();\n</script>\n{size}'], ['an exported function', '<script lang="ts">\n\texport function ^size() {}\n</script>'], ['a prop in legacy mode', '<script>\n\texport let ^size = 1;\n</script>']]) check(`but it does for ${name}`, /Other\.svelte has a syntax error/.test(await rename(marked)), true);
	check('a place behind the end of the text', (await client.request('textDocument/completion', { textDocument: { uri: broken }, position: { line: 2147483647, character: 5 } })) !== undefined, true);
	await client.stop();
}

/** TypeScript dies while the server has a lot to tell it. */
async function overflow() {
	const client = await open(app, []);
	const text = `<script lang="ts">\n${'\tlet a = "a long line of text";\n'.repeat(2700)}</script>\n`;
	for (let i = 0; i < 25; i++) client.notify('textDocument/didOpen', { textDocument: { uri: uri(path.join(app, `src/Big${i}.svelte`)), languageId: 'svelte', version: 1, text } });
	let typescript;
	for (let i = 0; i < 200 && !typescript; i++) {
		[typescript] = (await descendants(client.child.pid)).filter(({ line }) => /--lsp/.test(line));
		if (!typescript) await sleep(5);
	}
	process.kill(typescript.id, 'SIGKILL');
	const code = await Promise.race([client.stop(), sleep(20000).then(() => 'still running')]);
	check('it ends although TypeScript is gone and has not read everything', code, 0);
}

/** A component without a project opens first, and then one that has TypeScript. */
async function loose() {
	const client = await open(app, []);
	// Nobody has saved this one.
	client.notify('textDocument/didOpen', { textDocument: { uri: uri(path.join(os.tmpdir(), 'runes-not-saved/Loose.svelte')), languageId: 'svelte', version: 1, text: '<p>a</p>\n' } });
	client.open('src/App.svelte');
	check('a file outside of a project does not turn types off', Boolean((await client.request('textDocument/hover', client.at('src/App.svelte', 'shapes')))?.contents), true);
	await client.stop();
}

/** Code in Blood, which Blood's own language server checks. */
async function code() {
	check('the server has the bridge of this repository', fs.readFileSync(place, 'utf8') === bridge(), true);
	const folder = path.join(root, 'tests/check/blood');
	const client = await open(folder, ['src/Typed.svelte']);
	const address = uri(path.join(folder, 'src/Typed.svelte'));
	const text = client.text('src/Typed.svelte');
	let version = 1;
	/** Changes the text, and gives the problems of Blood in it. */
	const change = async (from, to) => {
		const shown = client.next((message) => message.method === 'textDocument/publishDiagnostics' && message.params.uri === address && message.params.version === version && message);
		version++;
		client.notify('textDocument/didChange', { textDocument: { uri: address, version }, contentChanges: [{ text: text.replace(from, to) }] });
		await shown;
		return client.diagnostics.get(address).diagnostics.map((item) => `${item.range.start.line + 1}:${item.range.start.character + 1} ${item.source} ${item.code}: ${item.message}`);
	};
	const ask = async (method, word) => client.request(`textDocument/${method}`, client.at('src/Typed.svelte', word));
	const say = (hover) => hover?.contents.value.replace(/```blood\n|\n```/g, '');
	check('a prop in Blood has its type', say(await ask('hover', 'points.')), '(prop) points: Vec<Point>');
	check('and leads to where it is defined', (await ask('definition', 'points.')).range.start, { line: 2, character: 7 });
	check('a function of Blood has its type', say(await ask('hover', 'len()')), 'fn std.Vec.len<T: ?Discard>(v: std.Vec<T>) -> u64');
	check('no problems', await change('', ''), []);
	check('a method that does not exist', await change('points.len()', 'points.length()'), ['11:48 blood dot_call: no method `.length` on `std.Vec<Point>`']);
	check('a wrong type', await change('value += size', 'value += "a"'), ['11:24 blood type_mismatch: expected `i64`, found `str`']);
	check('an unknown type', await change('points: Vec<Point>', 'points: Vec<Pont>'), ['3:8 blood unbound_name: Pont is not bound; did you mean Point?']);
	// A program that Blood can't read must not hide what is wrong in another one.
	const other = uri(path.join(folder, 'src/Counter.svelte'));
	const broken = await change('points.len()', 'points.');
	check('a dot without a name is a problem', broken.length, 1);
	client.notify('textDocument/didOpen', { textDocument: { uri: other, languageId: 'svelte', version: 1, text: '<script lang="blood">\n\tlet count = $state(0)\n</script>\n\n<p>{count.nothing()}</p>\n' } });
	check('but not for other components', await client.settle('src/Counter.svelte', ['dot_call']), ['dot_call']);
	check('and it goes away', await change('', ''), []);
	const inside = async (...change) => complete(client, folder, text.replace(...change));
	const members = await inside('points.len()', 'points[0].^');
	check('fields after a dot', members.items.map((item) => `${item.label}: ${item.detail}`), ['x: i64', 'label: Option<str>']);
	const methods = await inside('points.len()', 'points.le^');
	check('methods after a dot', accept(methods, 'len').includes('{points.len()}') && accept(methods, 'push').includes('{points.push($1)}') && !methods.labels.includes('into_str'), true);
	const unclosed = await inside('</button>', '</button>\n<p>{points[0].^</p>');
	check('and where the brace is open', unclosed.labels, ['x', 'label']);
	const own = await inside('value += size', '{ let step = 2; ^ }');
	check('names of the script and of the code around', ['points', 'value', 'Point', 'onpick', 'step', 'match'].filter((name) => !own.labels.includes(name)), []);
	const attributes = await inside('<button ', '<button ^ ');
	check('attributes of an element in a component with Blood', ['title', 'onclick', 'disabled', 'class:'].filter((name) => !attributes.labels.includes(name)), []);
	check('it ends with 0', await client.stop(), 0);

	const without = await open(folder, ['src/Typed.svelte'], ['--blood', path.join(folder, 'none')]);
	for (let i = 0; i < 200 && !without.log.length; i++) await sleep(20);
	check('without Blood there is a message', without.log.map((message) => message.split('.')[0]), ['Types in Blood code are not checked any more']);
	check('and names keep their types', say(await without.request('textDocument/hover', without.at('src/Typed.svelte', 'points.'))), '(prop) points: Vec<Point>');
	check('and it ends as well', await without.stop(), 0);
}

/** A copy of a project that can be changed. The packages are found from there. */
function copy(name) {
	const folder = path.join(root, `tests/lsp/.session-${name}`);
	fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
	fs.mkdirSync(path.join(folder, 'src'), { recursive: true });
	fs.writeFileSync(path.join(folder, 'tsconfig.json'), '{\n\t// strict\n\t"compilerOptions": { "strict": true, "module": "esnext", "moduleResolution": "bundler", "target": "esnext", "types": [] }\n}\n');
	return folder;
}

async function configs() {
	const folder = copy('configs');
	const write = (name, text) => fs.writeFileSync(path.join(folder, name), text);
	write('src/A.svelte', '<script lang="ts">\n\tlet { a }: { a: string | null } = $props();\n\tfunction f(b) { return b; }\n</script>\n\n<img src={f(a)}>\n');
	const client = await open(folder, ['src/A.svelte']);
	const changed = (name) => client.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: uri(path.join(folder, name)), type: 2 }] });
	check('the problems at first', await client.settle('src/A.svelte', ['a11y_missing_attribute', 7006]), ['a11y_missing_attribute', 7006]);
	write('svelte.config.js', "export default { compilerOptions: { warningFilter: (warning) => !warning.code.startsWith('a11y') } };\n");
	changed('svelte.config.js');
	check('a new Svelte config', await client.settle('src/A.svelte', [7006]), [7006]);
	write('tsconfig.json', fs.readFileSync(path.join(folder, 'tsconfig.json'), 'utf8').replace('"strict": true', '"strict": false'));
	changed('tsconfig.json');
	check('a tsconfig that changed', await client.settle('src/A.svelte', []), []);
	write('src/B.svelte', '<script lang="ts">\n\tlet { n }: { n: number } = $props();\n</script>\n\n{n}\n');
	changed('src/B.svelte');
	client.notify('textDocument/didChange', { textDocument: { uri: uri(path.join(folder, 'src/A.svelte')), version: 2 }, contentChanges: [{ text: '<script lang="ts">\n\timport B from "./B.svelte";\n</script>\n\n<B n="1" />\n' }] });
	check('a component that is new on the disk', await client.settle('src/A.svelte', [2322]), [2322]);
	client.notify('textDocument/didClose', { textDocument: { uri: uri(path.join(folder, 'src/A.svelte')) } });
	check('a closed component has no problems', await client.settle('src/A.svelte', []), []);
	await client.stop();

	write('src/A.svelte', '<img src="a.png">\n<p autofocus></p>\n');
	fs.rmSync(path.join(folder, 'svelte.config.js'));
	const strict = await open(folder, ['src/A.svelte'], ['--stdio', '--compiler-warnings', 'a11y_missing_attribute:ignore,a11y_autofocus:error']);
	await strict.settle('src/A.svelte', ['a11y_autofocus']);
	check('warnings that are ignored or raised', (strict.diagnostics.get(uri(path.join(folder, 'src/A.svelte')))?.diagnostics ?? []).map((item) => [item.code, item.severity]), [['a11y_autofocus', 1]]);
	await strict.stop();
	fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
}

async function poor() {
	// The editor knows nothing but the basics.
	const folder = copy('poor');
	fs.rmSync(path.join(folder, 'tsconfig.json'));
	fs.writeFileSync(path.join(folder, 'src/A b[1].svelte'), '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n<img src={n}>\n{#if}\n');
	const basic = await open(app, ['src/App.svelte'], [], { start: { capabilities: { workspace: undefined, textDocument: undefined } } });
	check('an editor with few abilities gets answers', Boolean((await basic.request('textDocument/hover', basic.at('src/App.svelte', 'shapes')))?.contents), true);
	await basic.stop();

	const bare = await open(folder, ['src/A b[1].svelte']);
	check('a name with spaces and brackets, and no tsconfig', (await bare.settle('src/A b[1].svelte', ['block_unclosed'])).filter((code) => typeof code === 'string').length, 1);
	await bare.stop();
	fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });

	const alone = fs.mkdtempSync(path.join(os.tmpdir(), 'runes-lsp-'));
	fs.cpSync(path.join(root, 'tests/lsp/node_modules/svelte/package.json'), path.join(alone, 'node_modules/svelte/package.json'));
	fs.writeFileSync(path.join(alone, 'tsconfig.json'), '{}');
	fs.writeFileSync(path.join(alone, 'A.svelte'), '<img src="a.png">\n');
	const without = await open(alone, ['A.svelte']);
	check('without TypeScript there is what the compiler says', await without.settle('A.svelte', ['a11y_missing_attribute']), ['a11y_missing_attribute']);
	check('and a message why', without.log.some((message) => message.includes('npm install --save-dev tsrs')), true);
	check('elements are explained as well', (await without.request('textDocument/hover', without.at('A.svelte', 'img')))?.contents.value.split('.')[0], 'An img element represents an image');
	check('other requests get an empty answer', await without.request('textDocument/definition', without.at('A.svelte', 'img')), null);
	check('it ends as well', await without.stop(), 0);
	fs.rmSync(alone, { recursive: true, force: true, maxRetries: 10 });
}

async function endings() {
	const client = await open(app, ['src/App.svelte']);
	await client.request('textDocument/hover', client.at('src/App.svelte', 'shapes'));
	const [{ id: typescript }] = await descendants(client.child.pid);
	process.kill(typescript, 'SIGKILL');
	for (let i = 0; i < 200 && !client.log.some((message) => message.includes('Types are not checked any more')); i++) await sleep(20);
	check('it goes on if TypeScript is killed', [client.log.filter((message) => message.includes('Types are not checked any more')).length, await client.request('textDocument/hover', client.at('src/App.svelte', 'shapes'))], [1, null]);
	client.child.stdin.end();
	check('it ends when the editor is gone', await Promise.race([client.closed, sleep(5000).then(() => 'still running')]), 1);
}

async function blood() {
	const client = await open(path.join(root, 'tests/check/blood'), ['src/Parent.svelte', 'src/Typed.svelte']);
	const place = async (method, word, more) => {
		const found = await client.request(`textDocument/${method}`, { ...client.at('src/Parent.svelte', word), ...more });
		return found.map((item) => `${path.basename(fileURLToPath(item.uri ?? item.targetUri))}:${(item.range ?? item.targetSelectionRange).start.line + 1}`).sort();
	};
	check('a component with Blood is found', await place('definition', 'Typed'), ['Typed.svelte:1']);
	check('and so are its props', await place('definition', 'size='), ['Typed.svelte:3']);
	check('and where others use them', (await place('references', 'size=', { context: { includeDeclaration: true } })).includes('Typed.svelte:3'), true);
	client.notify('textDocument/didChange', { textDocument: { uri: uri(path.join(root, 'tests/check/blood/src/Typed.svelte')), version: 2 }, contentChanges: [{ text: `${client.text('src/Typed.svelte')}{#` }] });
	const blocks = await client.request('textDocument/completion', { ...client.at('src/Typed.svelte', 'nothing'), position: { line: 12, character: 2 } });
	const block = blocks.items.find((item) => item.label === 'each');
	const { documentation, ...rest } = await client.request('completionItem/resolve', block);
	check('blocks are completed, and explained', [rest, documentation.value.split('.')[0]], [block, 'Shows content for each item of a list']);
	const refused = await client.request('textDocument/rename', { ...client.at('src/Parent.svelte', 'size='), newName: 'x' }).catch((error) => error.message);
	check('no rename while one is broken', refused, 'textDocument/rename: Typed.svelte has a syntax error, so not every use of this name can be found. Correct that first.');
	await client.stop();
}

/** Renames and references of names in components with Blood. */
async function bloodNames() {
	const client = await open(path.join(root, 'tests/check/blood'), ['src/Parent.svelte', 'src/Typed.svelte']);
	// Another component with Blood, which TypeScript can't look into
	const host = '<script lang="blood">\n\timport Typed from \'./Typed.svelte\'\n\tlet size = $state(1)\n</script>\n<Typed points={[]} {size} onpick={(a, b) => size += 1} /><Typed bind:size />\n';
	client.open('src/Host.svelte', host);
	const script = '<script lang="ts">\n\texport let start: number;\n</script>\n{start}\n';
	client.open('src/Counter.svelte', script);
	client.open('src/Uses.svelte', '<script lang="blood">\n\timport Counter from \'./Counter.svelte\'\n</script>\n<Counter start={1} />\n');
	const texts = { 'src/Host.svelte': host, 'src/Counter.svelte': script, 'src/Uses.svelte': '<script lang="blood">\n\timport Counter from \'./Counter.svelte\'\n</script>\n<Counter start={1} />\n' };
	const read = client.text;
	client.text = (name) => texts[name] ?? read(name);
	const file = (address) => path.basename(fileURLToPath(address));
	/** The lines that a rename changes, or why there is none. */
	const rename = async (name, word, nth = 0, newName = 'other') => {
		const edit = await client.request('textDocument/rename', { ...client.at(name, word, nth), newName }).catch((error) => error.message.replace('textDocument/rename: ', ''));
		if (typeof edit !== 'object' || !edit) return edit;
		const changed = {};
		for (const [address, edits] of Object.entries(edit.changes ?? Object.fromEntries(edit.documentChanges.map((change) => [change.textDocument.uri, change.edits])))) {
			const before = client.text(`src/${file(address)}`).split('\n');
			const lines = [...before];
			for (const { range, newText } of edits.toSorted((a, b) => b.range.start.line - a.range.start.line || b.range.start.character - a.range.start.character)) lines[range.start.line] = lines[range.start.line].slice(0, range.start.character) + newText + lines[range.start.line].slice(range.end.character);
			changed[file(address)] = lines.filter((line, i) => line !== before[i]).map((line) => line.trim());
		}
		return Object.fromEntries(Object.entries(changed).sort());
	};
	const prop = {
		'Host.svelte': ['<Typed points={[]} other={size} onpick={(a, b) => size += 1} /><Typed bind:other={size} />'],
		'Parent.svelte': ["<Typed points={[{ x: '1' }]} other=\"3\" onpick={(point) => point.y} />", '<Typed points={[]} bind:other={value} onpick={() => {}}>{#snippet row(point, i)}{point.label.length} {i.foo}{/snippet}</Typed>'],
		'Typed.svelte': ['let { points, other: size = 10, value = $bindable(0), onpick, row }: {', 'other: i64']
	};
	check('a name in Blood', await rename('src/Typed.svelte', 'value'), { 'Typed.svelte': ['let { points, size = 10, value: other = $bindable(0), onpick, row }: {', '<button onclick={() => other += size}>{other} {points.len()}</button>'] });
	check('a prop, from its type', await rename('src/Typed.svelte', 'size: i64'), prop);
	check('a prop, from a parent', await rename('src/Parent.svelte', 'size='), prop);
	check('a prop, from a parent with Blood', Object.keys(await rename('src/Host.svelte', 'points')), ['Host.svelte', 'Parent.svelte', 'Typed.svelte']);
	check('a name in a parent with Blood', await rename('src/Host.svelte', 'size', 1), { 'Host.svelte': ['let other = $state(1)', '<Typed points={[]} size={other} onpick={(a, b) => other += 1} /><Typed bind:size={other} />'] });
	// Others give objects with this field, and nothing ties their names to it.
	const crossing = "`Point` goes to or comes from JavaScript, where `x` is also the name of a property. Who uses that can't be found for certain.";
	check('no rename for a field of a struct in a prop', await rename('src/Typed.svelte', 'x: i64'), crossing);
	check('and none from a parent', await rename('src/Parent.svelte', 'x: 1'), '`x` at Parent.svelte:6 can be a field, and `Point` in Typed.svelte also has one with that name, whose values go to JavaScript or come from there. Nothing shows whether they are the same, so change both by hand.');
	check('a component in Blood', await rename('src/Host.svelte', 'Typed points', 0, 'Card'), { 'Host.svelte': ["import Card from './Typed.svelte'", '<Card points={[]} {size} onpick={(a, b) => size += 1} /><Card bind:size />'] });
	check('a prop of a component with TypeScript', (await rename('src/Uses.svelte', 'start='))['Uses.svelte'], ['<Counter other={1} />']);
	check('and from there', (await rename('src/Counter.svelte', 'start'))['Uses.svelte'], ['<Counter other={1} />']);
	check('a name that is taken', await rename('src/Typed.svelte', 'size = 10', 0, 'points'), "With this name the component doesn't work: `points` is already defined");
	const places = async (method, name, word) => (await client.request(`textDocument/${method}`, { ...client.at(name, word), context: { includeDeclaration: true } })).map((item) => `${item.uri ? file(item.uri) : ''}:${item.range.start.line + 1}`).sort();
	const uses = ['Host.svelte:5', 'Host.svelte:5', 'Parent.svelte:7', 'Parent.svelte:8', 'Typed.svelte:11', 'Typed.svelte:3'];
	check('references of a prop in Blood', await places('references', 'src/Typed.svelte', 'size = 10'), uses);
	check('references of a name in Blood', await places('references', 'src/Host.svelte', 'size = '), ['Host.svelte:3', 'Host.svelte:5', 'Host.svelte:5', 'Host.svelte:5']);
	check('highlights in Blood', await places('documentHighlight', 'src/Typed.svelte', 'value'), [':11', ':11', ':3']);
	check('and a prop in a parent with Blood', (await client.request('textDocument/prepareRename', client.at('src/Host.svelte', 'points'))).placeholder, 'points');
	check('a rename begins with the name', (await client.request('textDocument/prepareRename', client.at('src/Typed.svelte', 'value'))).placeholder, 'value');
	await client.stop();
}

/**
 * Renames that can't be right everywhere, and what looks like a use and is none. tests/blood-names.mjs renames
 * everything in tests/check/names. Here is what it is like while something is broken or can't be known.
 */
async function doubts() {
	const folder = path.join(root, 'tests/check/names');
	const client = await open(folder, ['src/lib/Row.svelte', 'src/lib/Card.svelte', 'src/lib/Local.svelte', 'src/parents/Barrel.svelte']);
	const file = (address) => path.relative(path.join(folder, 'src'), fileURLToPath(address)).replaceAll('\\', '/');
	const rename = async (name, word, nth = 0, newName = 'other') => {
		const edit = await client.request('textDocument/rename', { ...client.at(name, word, nth), newName }).catch((error) => error.message.replace('textDocument/rename: ', ''));
		return typeof edit === 'string' || !edit ? edit : (edit.documentChanges?.map((change) => [change.textDocument.uri, change.edits]) ?? Object.entries(edit.changes)).filter(([, edits]) => edits.length).map(([address, edits]) => `${file(address)} ${edits.length}`).sort();
	};
	check('a local name of a TypeScript child stays there', await rename('src/lib/Local.svelte', 'size: number'), ['lib/Local.svelte 2']);
	check('and the variable of a default', await rename('src/lib/Local.svelte', 'fallback'), ['lib/Local.svelte 2']);
	check('and a nested field is no prop', await rename('src/lib/Local.svelte', 'deep: number'), ['lib/Local.svelte 3', 'parents/Typed.svelte 1']);
	check('the field of a type of its own', await rename('src/lib/Row.svelte', 'key: str'), ['lib/Row.svelte 4']);
	check('and one that ranges have as well', await rename('src/lib/Row.svelte', 'end: u64', 1), ['lib/Row.svelte 5']);
	check('a variant that `Option` has as well', await rename('src/lib/Row.svelte', 'None, Less', 0, 'Other'), ['lib/Row.svelte 2']);
	check('references of a field', (await client.request('textDocument/references', { ...client.at('src/lib/Row.svelte', 'key: str'), context: { includeDeclaration: true } })).map((item) => item.range.start.line + 1), [3, 14, 28, 28]);
	for (const [name, word] of [['src/lib/Local.svelte', '\n'], ['src/lib/Row.svelte', '\n\n'], ['src/lib/Local.svelte', '= $props']]) await rename(name, word);
	check('renames where no name is', client.ended, undefined);
	check('children are what is between the tags', await rename('src/lib/Row.svelte', 'children: Option'), "`children` is what stands between the tags of a component, so this prop can't have another name, and no other one can have this name.");
	check('also for a component with TypeScript', await rename('src/lib/types.ts', 'children'), "`children` is what stands between the tags of a component, so this prop can't have another name, and no other one can have this name.");
	check('and no prop becomes them', (await rename('src/lib/types.ts', 'footer', 0, 'children')).startsWith('`children` is what stands'), true);
	check('a word of JavaScript', await rename('src/parents/Barrel.svelte', 'log', 0, 'new'), '`new` means something in JavaScript, which the component is compiled to.');
	check('a snippet for a component', await rename('src/parents/Barrel.svelte', 'row(word'), ['lib/Row.svelte 2', 'parents/Barrel.svelte 1', 'parents/Typed.svelte 1']);
	// A type that a component with TypeScript has for what one with Blood gives it
	client.open('src/lib/List.svelte', '<script lang="ts">\n\timport type { Entry } from \'./tools\';\n\tlet { entries }: { entries: Entry[] } = $props();\n</script>\n\n{#each entries as entry}{entry.id}{/each}\n');
	client.open('src/parents/Gives.svelte', '<script lang="blood">\n\timport List from \'../lib/List.svelte\'\n\tstruct Entry { id: i64, title: str }\n\tlet all: Vec<Entry> = $state([])\n</script>\n\n<List entries={all} />\n');
	check('a field that a parent with Blood fills', await rename('src/lib/tools.ts', 'id: number'), '`id` at tools.ts:2 can be a field, and `Item` in Row.svelte also has one with that name, whose values go to JavaScript or come from there. Nothing shows whether they are the same, so change both by hand.');
	// Props that SvelteKit passes, in a file whose address can be written in two ways
	client.open('src/parents/+page.svelte', '<script lang="blood">\n\tlet { data }: { data: str } = $props()\n</script>\n\n{data}\n');
	client.open('src/parents/+layout.svelte', '<script lang="ts">\n\tlet { data }: { data: string } = $props();\n</script>\n\n{data}\n');
	const page = (await client.request('textDocument/rename', { textDocument: { uri: uri(path.join(folder, 'src/parents/+page.svelte')) }, position: { line: 4, character: 1 }, newName: 'other' })).changes;
	check('a name of a page is changed once', Object.values(page).map((edits) => edits.map((edit) => edit.newText)), [['data: other', 'other']]);
	for (const name of ['+page', '+layout']) check(`but the prop of ${name}.svelte stays`, await client.request('textDocument/rename', { textDocument: { uri: uri(path.join(folder, `src/parents/${name}.svelte`)) }, position: { line: 1, character: 17 }, newName: 'other' }).catch((error) => error.message), "textDocument/rename: SvelteKit gives this component its props, so they can't have other names.");
	// Broken components, open or not
	const broken = path.join(folder, 'src/parents/Broken.svelte');
	client.open('src/parents/Broken.svelte', '<script lang="blood">\n\timport Row from \'../lib/Row.svelte\'\n\tlet size = $state(\n</script>\n\n<Row {size} />\n');
	const reason = "Broken.svelte has a syntax error, so not every use of this name can be found. Correct that first.";
	check('no rename while a parent with Blood is broken', await rename('src/lib/Row.svelte', 'size: i64'), reason);
	check('but one of a name that it does not have', await rename('src/lib/Row.svelte', 'onpick: '), ['lib/Row.svelte 2', 'parents/Barrel.svelte 2', 'parents/Star.svelte 1', 'parents/Typed.svelte 1']);
	check('and one inside of a component', await rename('src/lib/Local.svelte', 'size: number'), ['lib/Local.svelte 2']);
	client.notify('textDocument/didChange', { textDocument: { uri: uri(broken), version: 2 }, contentChanges: [{ text: '<script lang="ts">\n\timport Row from \'../lib/Row.svelte\';\n</script>\n\n<Row size={1 />\n' }] });
	check('and while one with TypeScript is', await rename('src/lib/Row.svelte', 'size: i64'), reason);
	client.notify('textDocument/didClose', { textDocument: { uri: uri(broken) } });
	// The plain script next to Blood
	const texts = {};
	const read = client.text;
	client.text = (name) => texts[name] ?? read(name);
	client.open('src/parents/Module.svelte', texts['src/parents/Module.svelte'] = '<script module>\n\timport { total } from \'../lib/tools\';\n\texport const twice = total * 2;\n\tconst own = total;\n</script>\n\n<script lang="blood">\n\tlet a = $state(1)\n</script>\n\n{a}\n');
	check('an import of a module script', (await rename('src/lib/tools.ts', 'total')).includes('parents/Module.svelte 3'), true);
	check('its own names', await rename('src/parents/Module.svelte', 'own'), ['parents/Module.svelte 1']);
	check('but not those that it exports', await rename('src/parents/Module.svelte', 'twice'), "Module.svelte: The `<script module>` exports this name, and who imports it isn't known.");
	client.notify('textDocument/didChange', { textDocument: { uri: uri(path.join(folder, 'src/lib/Row.svelte')), version: 2 }, contentChanges: [{ text: client.text('src/lib/Row.svelte').replace('range.end +', '"a" +') }] });
	await client.settle('src/lib/Row.svelte', ['type_mismatch']);
	check('no rename of a field while Blood has an error', await rename('src/lib/Row.svelte', 'key: str'), 'The Blood code has an error, so it isn\'t clear which uses of this name are meant. Correct that first.');
	await client.stop();

	const without = await open(folder, ['src/lib/Row.svelte'], ['--blood', path.join(folder, 'none')]);
	check('no rename of a field without Blood', await without.request('textDocument/rename', { ...without.at('src/lib/Row.svelte', 'key: str'), newName: 'other' }).catch((error) => error.message), "textDocument/rename: Only Blood can tell which uses of this name are meant, and it isn't there.");
	check('other names need none', Object.values((await without.request('textDocument/rename', { ...without.at('src/lib/Row.svelte', 'turn()'), newName: 'other' })).changes)[0].length, 2);
	await without.stop();
}

/** Renames that a use could get lost in: projects that aren't open, and a Blood that can't help. */
async function lost() {
	const folder = path.join(root, `tests/check/.lost-${process.pid}`);
	const options = { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true, types: [] };
	const child = '<script lang="blood">\n\tlet { size, wide = 1 }: { size: i64, wide: i64 } = $props()\n</script>\n\n{size}{wide}\n';
	const parent = (from) => `<script lang="blood">\n\timport Child from '${from}'\n\tlet n = $state(1)\n</script>\n\n<Child size={4} /><Child size={n} />\n`;
	const typed = (from, rest = '') => `<script lang="ts">\n\timport Child from '${from}';\n</script>\n\n<Child size={4} />${rest}\n`;
	const write = (files) => {
		for (const [name, content] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
			fs.writeFileSync(path.join(folder, name), content);
		}
	};
	const project = (paths = {}) => JSON.stringify({ compilerOptions: { ...options, paths }, include: ['src'] });
	write({
		'only/tsconfig.json': project(),
		'only/src/Child.svelte': child,
		'only/src/Parent.svelte': parent('./Child.svelte'),
		'packages/ui/tsconfig.json': project(),
		'packages/ui/src/Child.svelte': child,
		'packages/web/tsconfig.json': project({ '@acme/ui/*': ['../ui/src/*'] }),
		'packages/web/src/Blood.svelte': parent('@acme/ui/Child.svelte'),
		'packages/web/src/Typed.svelte': typed('@acme/ui/Child.svelte'),
		'objects/tsconfig.json': project(),
		'objects/src/Child.svelte': child,
		'objects/src/Spread.svelte': typed('./Child.svelte', '<Child size={1} {...all} />').replace('\n</script>', '\n\tconst all = { wide: 3 };\n</script>'),
		'objects/src/main.ts': "import { mount } from 'svelte';\nimport Child from './Child.svelte';\nmount(Child, { target: document.body, props: { size: 3 } });\n",
		'objects/src/Lost.svelte': parent('./Missing.svelte'),
		'passed/tsconfig.json': project(),
		'passed/src/Child.svelte': child,
		'passed/src/Passes.svelte': '<script lang="ts">\n\timport Child from \'./Child.svelte\';\n\ttype Props = { size: number };\n\tlet { size }: Props = $props();\n</script>\n\n<Child {size} />\n',
		'named/tsconfig.json': project(),
		'named/src/Child.svelte': child,
		'named/src/index.ts': "export { default as Child } from './Child.svelte';\n",
		'named/src/Spread.svelte': '<script lang="ts">\n\timport * as parts from \'./index\';\n\tconst all = { size: 3 };\n</script>\n\n<parts.Child {...all} />\n'
	});
	const rename = async (client, name, word, newName = 'other') => {
		const edit = await client.request('textDocument/rename', { ...client.at(name, word), newName }).catch((error) => error.message.replace('textDocument/rename: ', ''));
		return typeof edit === 'string' || !edit ? edit : (edit.documentChanges?.map((change) => [change.textDocument.uri, change.edits]) ?? Object.entries(edit.changes)).filter(([, edits]) => edits.length).map(([address, edits]) => `${path.relative(folder, fileURLToPath(address)).replaceAll('\\', '/')} ${edits.length}`).sort();
	};
	const both = ['only/src/Child.svelte 2', 'only/src/Parent.svelte 2'];
	for (const [name, word] of [['only/src/Child.svelte', 'size: i64'], ['only/src/Parent.svelte', 'size={4}']]) {
		const client = await open(folder, [name]);
		check(`a project with only Blood, from ${path.basename(name)}`, await rename(client, name, word), both);
		await client.stop();
	}
	const all = ['packages/ui/src/Child.svelte 2', 'packages/web/src/Blood.svelte 2', 'packages/web/src/Typed.svelte 1'];
	for (const [name, word] of [['packages/ui/src/Child.svelte', 'size: i64'], ['packages/web/src/Typed.svelte', 'size={4}']]) {
		const client = await open(folder, [name]);
		check(`a package that another project uses, from ${path.basename(name)}`, await rename(client, name, word), all);
		check('and again, without the files that were only open for it', await rename(client, name, word), all);
		await client.stop();
	}
	const objects = await open(folder, ['objects/src/Child.svelte', 'objects/src/Lost.svelte']);
	const mounted = await rename(objects, 'objects/src/Child.svelte', 'size: i64');
	check('props in an object', mounted, 'Spread.svelte:6 has `{...}` on this component, so it isn\'t certain which props Child.svelte gets there. Change this name by hand.');
	objects.open('objects/src/Spread.svelte');
	check('and from the object', await rename(objects, 'objects/src/Spread.svelte', 'wide: 3'), 'Spread.svelte:6 has `{...}` on this component, so it isn\'t certain which props Child.svelte gets there. Change this name by hand.');
	check('props in `{...all}`', await rename(objects, 'objects/src/Child.svelte', 'wide: i64'), 'Spread.svelte:6 has `{...}` on this component, so it isn\'t certain which props Child.svelte gets there. Change this name by hand.');
	check('a prop of a component that isn\'t there', await rename(objects, 'objects/src/Lost.svelte', 'size={4}'), 'The component that gets this doesn\'t name such a prop, so it isn\'t certain what else has to change. Change it by hand.');
	await objects.stop();
	const passes = await open(path.join(folder, 'passed'), ['src/Passes.svelte']);
	check('a prop that goes on as one with the same name', await rename(passes, 'src/Passes.svelte', 'size: number'), ['passed/src/Passes.svelte 2']);
	await passes.stop();
	// A variable can hold any component, so this one stands in the way of all renames of such a prop.
	write({
		'held/tsconfig.json': project(),
		'held/src/Child.svelte': child,
		'held/src/Spread.svelte': '<script lang="ts">\n\timport Child from \'./Child.svelte\';\n\tconst Held = Child;\n\tconst all = { size: 3 };\n</script>\n\n<Held {...all} />\n'
	});
	for (const [name, how, reason] of [['named', 'behind a dot', 'has `{...}` on this component'], ['held', 'in a variable', 'uses this component as a value']]) {
		const client = await open(path.join(folder, name), ['src/Child.svelte']);
		check(`props in an object for a component ${how}`, await rename(client, 'src/Child.svelte', 'size: i64'), `Spread.svelte:${name === 'held' ? 3 : 6} ${reason}, so it isn't certain which props Child.svelte gets there. Change this name by hand.`);
		await client.stop();
	}
	fs.rmSync(path.join(folder, 'held'), { recursive: true });

	// Code that is fine for the trial, but not with the new name
	const names = path.join(root, 'tests/check/blood');
	const own = '<script lang="blood">\n\tstruct Item { id: i64 }\n\tfn Item.next(item: Item) -> Item { Item { id: item.id + 1 } }\n\tlet list: Vec<Item> = $state([Item { id: 1 }])\n</script>\n\n{list[0].next().id}\n';
	// Programs of components that nobody has open any more
	const programs = path.join(root, 'tests/check/node_modules/.runes/blood/component/src');
	const [old, recent] = ['c0old.blood', 'c0recent.blood'].map((name) => path.join(programs, name));
	fs.mkdirSync(programs, { recursive: true });
	for (const file of [old, recent]) fs.writeFileSync(file, 'namespace component.c0old\n');
	fs.utimesSync(old, new Date(Date.now() - 2 * 86400e3), new Date(Date.now() - 2 * 86400e3));
	const client = await open(names, []);
	client.text = () => own;
	client.open('src/Own.svelte');
	check('a function that gets a name of Blood', (await rename(client, 'src/Own.svelte', 'next(item', 'clone')).startsWith('With the name `clone`, Blood refuses the code: '), true);
	check('and one that gets another', (await rename(client, 'src/Own.svelte', 'next(item'))[0].endsWith('src/Own.svelte 2'), true);
	check('programs older than a day are gone', [old, recent].map((file) => fs.existsSync(file)), [false, true]);
	fs.rmSync(recent);
	const twice = '<script lang="blood">\n\tstruct A { name: str }\n\tstruct B { name: str }\n\tlet a: A = $state(A { name: "x" })\n\tlet b: B = $state(B { name: "y" })\n</script>\n\n<input bind:value={a.name} /><input bind:value={b.name} />{a.name}{b.name}\n';
	client.text = () => twice;
	client.open('src/Twice.svelte');
	check('a field that another type has, both in `bind:value`', (await rename(client, 'src/Twice.svelte', 'name: str'))[0].endsWith('src/Twice.svelte 4'), true);
	await client.stop();
	// Words in the text of a component that can't be read
	write({ 'only/src/Text.svelte': '<p>the size of the cart {#if</p>\n' });
	const plain = await open(folder, ['only/src/Child.svelte']);
	check('a broken component with the name in its text', await rename(plain, 'only/src/Child.svelte', 'size: i64'), both);
	write({ 'only/src/Text.svelte': '<p>{size} of the cart {#if</p>\n' });
	plain.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: uri(path.join(folder, 'only/src/Text.svelte')), type: 2 }] });
	check('and in its code', await rename(plain, 'only/src/Child.svelte', 'size: i64'), 'Text.svelte has a syntax error, so not every use of this name can be found. Correct that first.');
	await plain.stop();

	// A Blood that never answers. Windows has no such script.
	if (process.platform !== 'win32') {
		const silent = path.join(folder, 'silent');
		fs.writeFileSync(silent, '#!/bin/sh\nexec sleep 1000\n', { mode: 0o755 });
		const late = await open(folder, ['only/src/Child.svelte'], ['--blood', silent]);
		late.text = () => own;
		late.open('only/src/Own.svelte');
		const started = performance.now();
		const answer = await rename(late, 'only/src/Own.svelte', 'id: i64');
		check('a Blood that never answers', [answer, performance.now() - started < 20000], ['Blood takes too long to say which uses of this name are meant.', true]);
		const stopping = performance.now();
		await late.stop();
		check('and the server still ends', performance.now() - stopping < 3000, true);
		// The same for a TypeScript that stops in the middle
		const frozen = await open(folder, ['only/src/Child.svelte']);
		await rename(frozen, 'only/src/Child.svelte', 'size: i64');
		const [typescript] = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,args='], { encoding: 'utf8' }).split('\n').map((line) => /^ *(\d+) +(\d+) (.*)/.exec(line)).filter((found) => Number(found?.[2]) === frozen.child.pid && !/blood(\.exe)? (lsp|map)/.test(found[3])).map((found) => Number(found[1]));
		process.kill(typescript, 'SIGSTOP');
		const asked = performance.now();
		const nothing = await rename(frozen, 'only/src/Child.svelte', 'size: i64');
		check('a TypeScript that never answers', [nothing, performance.now() - asked < 20000], ['TypeScript takes too long to say what uses this name.', true]);
		process.kill(typescript, 'SIGCONT');
		check('and later there are answers again', await rename(frozen, 'only/src/Child.svelte', 'size: i64'), 'Text.svelte has a syntax error, so not every use of this name can be found. Correct that first.');
		await frozen.stop();
	}
	fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
}

/** Uses of a component with Blood that nobody can follow: the rename is refused, and names the file and line. */
async function border() {
	const folder = path.join(root, `tests/check/.border-${process.pid}`);
	const child = '<script lang="blood">\n\tlet { size = 1, on = false }: { size: i64, on: bool } = $props()\n</script>\n\n{size}{on}\n';
	const blood = (code, tags) => `<script lang="blood">\n\t${code}\n</script>\n\n${tags}\n`;
	const typed = (code, tags, lang = ' lang="ts"') => `<script${lang}>\n\timport Child from './Child.svelte';\n\t${code}\n</script>\n\n${tags}\n`;
	const user = blood('import Show from \'./Show.svelte\'\n\timport { save } from \'./user\'\n\tstruct User { id: i64, name: Option<str> }\n\tlet user: User = $state(User { id: 1, name: .None })\n\t$effect { save(user) }', '<Show {user} />');
	const page = blood("import Child from './Child.svelte'", '<Child size={3} /><Child size={4} />');
	// What is there besides Child.svelte, where the rename starts, and the result: the files that change, or the place that is named.
	const cases = {
		'a plain tag': [{ 'P.svelte': typed('', '<Child size={3} />') }, 'Child.svelte', 'size: i64', ['Child.svelte 2', 'P.svelte 1']],
		'an alias of an index.ts': [{ 'index.ts': "export { default as One } from './Child.svelte';\n", 'P.svelte': typed("import { One as Two } from './index';\n\timport * as all from './index';", '<Two size={3} /><all.One size={3} />') }, 'Child.svelte', 'size: i64', ['Child.svelte 2', 'P.svelte 2']],
		'a spread from another file': [{ 'defaults.ts': 'export const defaults = { size: 3 };\n', 'P.svelte': typed("import { defaults } from './defaults';", '<Child {...defaults} />') }, 'Child.svelte', 'size: i64', 'P.svelte:6'],
		'and from there': [{ 'defaults.ts': 'export const defaults = { size: 3 };\n', 'P.svelte': typed("import { defaults } from './defaults';", '<Child {...defaults} />') }, 'defaults.ts', 'size', 'P.svelte:6'],
		'and from a module as a whole': [{ 'defaults.ts': 'export const size = 3;\n', 'P.svelte': typed("import * as defaults from './defaults';", '<Child {...defaults} />') }, 'defaults.ts', 'size', 'P.svelte:6'],
		'a wrapper with rest props': [{ 'W.svelte': typed('let { a, ...rest }: { a: number; [key: string]: any } = $props();', '{a}<Child {...rest} />'), 'P.svelte': typed("import W from './W.svelte';", '<W a={1} size={3} />') }, 'Child.svelte', 'size: i64', 'W.svelte:6'],
		'a wrapper from Svelte 4': [{ 'W.svelte': typed('export let a = 1;', '{a}<Child {...$$restProps} />') }, 'Child.svelte', 'size: i64', 'W.svelte:6'],
		'a list of components': [{ 'P.svelte': typed('const tabs = [{ view: Child, props: { size: 3 } }];', '{#each tabs as tab}<tab.view {...tab.props} />{/each}') }, 'Child.svelte', 'size: i64', 'P.svelte:3'],
		mount: [{ 'main.ts': "import { mount as start } from 'svelte';\nimport Child from './Child.svelte';\nimport { props } from './props';\nstart<any, any>(Child, { target: document.body, props });\n", 'props.ts': 'export const props = { size: 3 };\n' }, 'Child.svelte', 'size: i64', 'main.ts:4'],
		'a function of its own': [{ 'P.svelte': typed("import { open } from './open';\n\topen(Child, { size: 3 });", ''), 'open.ts': "import type { Component } from 'svelte';\nexport function open(what: Component<any>, props: Record<string, unknown>) {\n\treturn [what, props];\n}\n" }, 'Child.svelte', 'size: i64', 'P.svelte:4'],
		'a story': [{ 'Child.stories.ts': "import Child from './Child.svelte';\nexport default { component: Child, args: { size: 3 } };\n" }, 'Child.svelte', 'size: i64', 'Child.stories.ts:2'],
		'a registry': [{ 'registry.ts': "import type { Component } from 'svelte';\nimport One from './Child.svelte';\nexport const all: Record<string, Component<any>> = { one: One };\n" }, 'Child.svelte', 'size: i64', 'registry.ts:3'],
		'another type': [{ 'P.svelte': `<script lang="ts">\n\timport type { Component } from 'svelte';\n\timport C from './Child.svelte';\n\tconst Child: Component<any> = C;\n</script>\n\n<Child size={3} />\n` }, 'Child.svelte', 'size: i64', 'P.svelte:4'],
		'the type of the component': [{ 'P.svelte': typed("import type { ComponentProps } from 'svelte';\n\tconst all: ComponentProps<typeof Child> = { size: 3 };", '{all.size}') }, 'Child.svelte', 'size: i64', 'P.svelte:4'],
		'a declaration of the module': [{ 'ui.d.ts': "declare module 'ui/Child.svelte' {\n\tconst it: import('svelte').Component<any>;\n\texport default it;\n}\n", 'P.svelte': "<script lang=\"ts\">\n\timport Child from 'ui/Child.svelte';\n</script>\n\n<Child size={3} />\n" }, 'Child.svelte', 'size: i64', /ui\.d\.ts:1|P\.svelte:2/],
		'import() of a script without types': [{ 'late.js': "export const late = () => import('./Child.svelte').then((it) => it.default);\n" }, 'Child.svelte', 'size: i64', 'late.js:1'],
		'import() with a name made up': [{ 'late.js': 'export const late = (name) => import(`./${name}.svelte`);\n' }, 'Child.svelte', 'size: i64', 'late.js'],
		'import.meta.glob': [{ 'late.ts': "export const all = (import.meta as any).glob('./*.svelte');\n" }, 'Child.svelte', 'size: i64', 'late.ts:1'],
		'an index.ts as a value': [{ 'index.ts': "export { default as One } from './Child.svelte';\n", 'P.svelte': "<script lang=\"ts\">\n\timport * as all from './index';\n\tconst list = Object.values(all) as any[];\n</script>\n\n{#each list as It}<It size={3} />{/each}\n" }, 'Child.svelte', 'size: i64', 'P.svelte:3'],
		'a page of another tool': [{ 'post.svx': "<script>\n\timport Child from './Child.svelte';\n</script>\n\n<Child size={3} />\n" }, 'Child.svelte', 'size: i64', 'post.svx:2'],
		'a README': [{ 'README.md': '# Child\n\n`<Child size={3} />` in a page.\n' }, 'Child.svelte', 'size: i64', ['Child.svelte 2']],
		'svelte:component': [{ 'P.svelte': typed('', '<svelte:component this={Child} size={3} />') }, 'Child.svelte', 'size: i64', 'P.svelte:6'],
		'an index.ts with a default': [{ 'one/index.ts': "export { default } from '../Child.svelte';\n", 'P.svelte': "<script lang=\"ts\">\n\timport One from './one';\n</script>\n\n<One size={3} />\n" }, 'Child.svelte', 'size: i64', 'index.ts:1'],
		'new, as in Svelte 4': [{ 'main.js': "import Child from './Child.svelte';\nnew Child({ target: document.body, props: { size: 3 } });\n" }, 'Child.svelte', 'size: i64', 'main.js:2'],
		'typeof import()': [{ 'P.ts': "export type Props = Parameters<(typeof import('./Child.svelte'))['default']>[1];\nexport const props: Props = { size: 3 };\n" }, 'Child.svelte', 'size: i64', 'P.ts:1'],
		'a script without types for the checker': [{ 'P.svelte': typed('', '<Child size={3} /><Child bind:size={n} />', '').replace('\n\t\n', '\n\t// @ts-nocheck\n\tlet n = $state(1);\n') }, 'Child.svelte', 'size: i64', ['Child.svelte 2', 'P.svelte 2']],
		'a page outside of the tsconfig.json': [{ '../other/P.svelte': "<script>\n\timport Child from '../src/Child.svelte';\n</script>\n\n<Child size={3} />\n" }, 'Child.svelte', 'size: i64', 'P.svelte:2'],
		'a component of the same name in another folder': [{ 'two/Child.svelte': child, 'two/P.svelte': typed('', '<Child size={3} />'), 'P.svelte': "<script lang=\"ts\">\n\timport Child from 'ui/two/Child.svelte';\n</script>\n\n<Child size={3} />\n" }, 'Child.svelte', 'size: i64', ['Child.svelte 2']],
		'a name that is there already': [{ 'P.svelte': typed('', '<Child size={3} {...{}} />') }, 'Child.svelte', 'size: i64', 'P.svelte:6'],
		// Components without Blood that take anything, from a page with Blood
		'all props as one': [{ 'Child.svelte': '<script lang="ts">\n\tlet props: Record<string, unknown> = $props();\n</script>\n\n{props.size}\n', 'Page.svelte': page }, 'Page.svelte', 'size', 'by hand'],
		'all props as one, from a page without Blood': [{ 'Child.svelte': '<script lang="ts">\n\tlet props: Record<string, unknown> = $props();\n</script>\n\n{props.size}\n', 'Page.svelte': page, 'P.svelte': typed('', '<Child size={3} />') }, 'P.svelte', 'size', 'by hand'],
		'all props without types': [{ 'Child.svelte': '<script>\n\tlet props = $props();\n</script>\n\n{props.size}\n', 'Page.svelte': page }, 'Page.svelte', 'size', 'by hand'],
		'a rest with any name': [{ 'Child.svelte': '<script lang="ts">\n\tlet { on, ...rest }: { on?: boolean; [key: string]: unknown } = $props();\n</script>\n\n{on}{rest.size}\n', 'Page.svelte': page }, 'Page.svelte', 'size', 'by hand'],
		'a prop next to such a rest': [{ 'Child.svelte': '<script lang="ts">\n\tlet { size, ...rest }: { size?: number; [key: string]: unknown } = $props();\n</script>\n\n{size}{rest.on}\n', 'Page.svelte': page }, 'Page.svelte', 'size', ['Child.svelte 2', 'Page.svelte 2']],
		'props of JavaScript': [{ 'Child.svelte': '<script>\n\tlet { size } = $props();\n</script>\n\n{size}\n', 'Page.svelte': page }, 'Page.svelte', 'size', ['Child.svelte 1', 'Page.svelte 2']],
		// Fields that have a twin in Blood
		'a parameter that is a property': [{ 'User.svelte': user, 'Show.svelte': typed('let { user }: { user: { id: number; name?: string } } = $props();', '{user.name}'), 'user.ts': 'export class User {\n\tid = 1;\n\tconstructor(public name?: string) {}\n}\nexport const save = (user: User) => user;\n' }, 'user.ts', 'name', 'User.svelte'],
		'a property of a class': [{ 'User.svelte': user, 'Show.svelte': typed('let { user } = $props();', '{user.name}', ''), 'user.js': 'export class User {\n\tconstructor() {\n\t\tthis.id = 1;\n\t\tthis.name = "a";\n\t}\n}\nexport const save = (user) => user;\n' }, 'user.js', 'name', 'User.svelte'],
		'a type in a comment': [{ 'User.svelte': user, 'Show.svelte': typed('let { user } = $props();', '{user.name}', ''), 'user.js': '/**\n * @typedef {object} User\n * @property {number} id\n * @property {string} [name]\n */\n/** @param {User} user */\nexport const save = (user) => user.name;\n' }, 'user.js', 'name', 'User.svelte'],
		'a variable with the name of such a field': [{ 'User.svelte': user, 'Show.svelte': typed('let { user } = $props();', '{user.name}', ''), 'user.js': 'const name = 1;\nexport const save = (user) => [user, name];\n' }, 'user.js', 'name', ['user.js 2']]
	};
	const options = { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true, allowJs: true, types: [], paths: { 'ui/*': ['./src/*'] } };
	const names = Object.keys(cases);
	await Promise.all(Array.from({ length: 4 }, async (_, worker) => {
		for (const [index, name] of names.entries()) {
			if (index % 4 !== worker) continue;
			const [files, start, word, expected] = cases[name];
			const project = path.join(folder, String(index));
			fs.mkdirSync(path.join(project, 'src'), { recursive: true });
			fs.writeFileSync(path.join(project, 'tsconfig.json'), JSON.stringify({ compilerOptions: options, include: ['src'] }));
			for (const [file, text] of Object.entries({ 'Child.svelte': child, ...files })) {
				fs.mkdirSync(path.dirname(path.join(project, 'src', file)), { recursive: true });
				fs.writeFileSync(path.join(project, 'src', file), text);
			}
			const client = await open(project, [`src/${start}`], ['--scripts']);
			const edit = await client.request('textDocument/rename', { ...client.at(`src/${start}`, word), newName: 'width' }).catch((error) => error.message.replace('textDocument/rename: ', ''));
			const actual = typeof edit === 'string' || !edit ? edit : (edit.documentChanges?.map((change) => [change.textDocument.uri, change.edits]) ?? Object.entries(edit.changes)).filter(([, edits]) => edits.length).map(([address, edits]) => `${path.basename(fileURLToPath(address))} ${edits.length}`).sort();
			if (Array.isArray(expected)) check(name, actual, expected);
			else check(name, typeof actual === 'string' && (expected instanceof RegExp ? expected.test(actual) : actual.includes(expected)) ? expected.toString() : actual, expected.toString());
			await client.stop();
		}
	}));
	fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
}

/** Large and strange components. */
async function extremes() {
	const client = await open(path.join(root, 'tests/check/blood'), []);
	client.open('src/Deep.svelte', `<script lang="blood">\n\tlet a: i64 = ${'('.repeat(30000)}1${')'.repeat(30000)}\n</script>\n{a}\n`);
	check('30,000 brackets are an error', await client.settle('src/Deep.svelte', ['blood_invalid']), ['blood_invalid']);
	const rules = Array.from({ length: 30000 }, (_, i) => `.a${i} { color: red; }`).join('\n');
	const started = performance.now();
	client.open('src/Styles.svelte', `<p>a</p>\n<style>\n${rules}\n</style>\n`);
	await sleep(100);
	const hover = await client.request('textDocument/hover', { textDocument: { uri: uri(path.join(root, 'tests/check/blood/src/Styles.svelte')) }, position: { line: 20000, character: 1 } });
	check('a hover in a style with 30,000 rules', [hover.contents.value, performance.now() - started < 5000], ['Specificity: (0, 1, 0)', true]);
	await client.stop();
}

// Two halves, because each server has a TypeScript of its own.
await Promise.all([blood(), imports(), tags(), scripts(), configs()]);
await Promise.all([names(), tools(), code(), poor(), endings()]);
await Promise.all([renames(), loose(), explanations(), bloodNames()]);
await Promise.all([doubts(), extremes(), lost()]);
await Promise.all([border()]);
await overflow();
process.exit(failed ? 1 : 0);
