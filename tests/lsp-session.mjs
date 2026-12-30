// What `runes lsp` does besides answering about components: scripts next to them, configs that change, projects
// without a tsconfig or TypeScript, and editors that can do less.
// usage: node tests/lsp-session.mjs. Needs out/runes, `npm ci --prefix tests/lsp --ignore-scripts` and the same
// for tests/check.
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

/** Formatting follows the project, whatever the editor would like. */
async function formatting() {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'runes-lsp-format-'));
	const write = (name, text) => fs.writeFileSync(path.join(folder, name), text);
	write('package.json', '{}');
	write('.prettierrc', '{ "semi": false }');
	write('.prettierignore', 'Ignored.svelte\n');
	const source = '<p>🙂</p>\n<script>\n  let a = 1;\n  let   b = "🙂" ;\n</script>\n\n<p>a</p>\n';
	for (const name of ['A.svelte', 'Ignored.svelte']) write(name, source);
	write('Broken.svelte', '{#if}');
	write('Right.svelte', '<p>a</p>\n');
	const client = await open(folder, ['A.svelte', 'Ignored.svelte', 'Broken.svelte', 'Right.svelte']);
	const ask = (name) => client.request('textDocument/formatting', { textDocument: { uri: uri(path.join(folder, name)) }, options: { tabSize: 8, insertSpaces: false } });
	/** The text after edits, whose positions count UTF-16 units as JavaScript does. */
	const after = (text, edits) => {
		const at = ({ line, character }) => text.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0) + character;
		for (const { range, newText } of edits) text = text.slice(0, at(range.start)) + newText + text.slice(at(range.end));
		return text;
	};
	check('formatting follows the config', after(source, await ask('A.svelte')), '<script>\n  let a = 1\n  let b = "🙂"\n</script>\n\n<p>🙂</p>\n\n<p>a</p>\n');
	const small = '<script>\n  let a = 1\n  let   b = 2\n</script>\n';
	client.notify('textDocument/didChange', { textDocument: { uri: uri(path.join(folder, 'A.svelte')), version: 2 }, contentChanges: [{ text: small }] });
	check('and touches only the lines that change', await ask('A.svelte'), [{ range: { start: { line: 2, character: 0 }, end: { line: 3, character: 0 } }, newText: '  let b = 2\n' }]);
	check('nothing changes in files that are ignored, broken or right', [await ask('Ignored.svelte'), await ask('Broken.svelte'), await ask('Right.svelte')], [[], [], []]);
	write('.prettierrc', '{ "plugins": ["prettier-plugin-tailwindcss"] }');
	check('a plugin that we lack is a message', (await ask('A.svelte').catch((error) => error.message)).includes('prettier-plugin-tailwindcss'), true);
	await client.stop();
	fs.rmSync(folder, { recursive: true });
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

/** What `runes lint` finds, and what can be done about it. */
async function linter() {
	const folder = copy('lint');
	const write = (name, text) => fs.writeFileSync(path.join(folder, name), text);
	const text = '<script lang="ts">\n\tlet { html, items }: { html: string; items: string[] } = $props();\n\tif (!!html) {}\n\tlet fixed = "é 😀"; debugger;\n</script>\n\n<div\n\ttitle="a"\n\tclass={"b"}\n>\n\t{@html html}\n</div>\n{#each items as item}<p>{item + fixed}</p>{/each}\n';
	const module = 'export function f(a: any) {\n\tvar b = a;\n\treturn b;\n}\n';
	write('src/L.svelte', text);
	write('src/m.svelte.ts', module);
	const client = await open(folder, ['src/L.svelte', 'src/m.svelte.ts']);
	const found = (name) => (client.diagnostics.get(uri(path.join(folder, name)))?.diagnostics ?? []).filter((item) => item.source === 'runes lint');
	const settle = async (name, codes) => {
		for (let i = 0; i < 400 && JSON.stringify(found(name).map((item) => item.code)) !== JSON.stringify(codes); i++) await sleep(20);
		return found(name).map((item) => item.code);
	};
	await client.request('textDocument/hover', client.at('src/L.svelte', 'html'));
	check('without a config, nothing is linted', found('src/L.svelte'), []);
	const config = (more) => {
		write('runes-lint.json', JSON.stringify({ extends: ['eslint:recommended', 'typescript-eslint:recommended', 'recommended'], ...more }));
		client.notify('workspace/didChangeWatchedFiles', { changes: [{ uri: uri(path.join(folder, 'runes-lint.json')), type: 1 }] });
	};
	config({});
	const codes = ['no-extra-boolean-cast', 'no-empty', 'no-debugger', 'svelte/no-useless-mustaches', 'svelte/no-at-html-tags', 'svelte/require-each-key'];
	check('with one it is', await settle('src/L.svelte', codes), codes);
	check('and so are modules', await settle('src/m.svelte.ts', ['@typescript-eslint/no-explicit-any', 'no-var']), ['@typescript-eslint/no-explicit-any', 'no-var']);
	const first = found('src/L.svelte')[2];
	check('a finding has its place and its page', [first.range, first.severity, first.codeDescription.href], [{ start: { line: 3, character: 21 }, end: { line: 3, character: 30 } }, 1, 'https://eslint.org/docs/latest/rules/no-debugger']);
	/** The text after each of the actions for a finding. */
	const actions = async (name, code, source, only) => {
		const item = found(name).find((item) => item.code === code);
		const range = item?.range ?? { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
		const list = await client.request('textDocument/codeAction', { textDocument: { uri: uri(path.join(folder, name)) }, range, context: { diagnostics: item ? [item] : [], ...(only && { only }) } });
		const offset = ({ line, character }) => source.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0) + character;
		return Object.fromEntries((list ?? []).filter((action) => action.edit).map((action) => {
			let result = source;
			for (const edit of Object.values(action.edit.changes)[0].toSorted((a, b) => offset(b.range.start) - offset(a.range.start))) result = result.slice(0, offset(edit.range.start)) + edit.newText + result.slice(offset(edit.range.end));
			return [action.title, result];
		}));
	};
	const cast = text.replace('!!html', 'html');
	check('a fix, and a comment in the script', await actions('src/L.svelte', codes[0], text), { 'Fix no-extra-boolean-cast': cast, 'Disable no-extra-boolean-cast for this line': text.replace('\tif', '\t// eslint-disable-next-line no-extra-boolean-cast\n\tif') });
	const suggested = await actions('src/L.svelte', codes[1], text);
	check('a suggestion', Object.keys(suggested), ['Add comment inside empty block statement.', 'Disable no-empty for this line']);
	check('a comment in the template', await actions('src/L.svelte', codes[4], text), { 'Disable svelte/no-at-html-tags for this line': text.replace('\t{@html', '\t<!-- eslint-disable-next-line svelte/no-at-html-tags -->\n\t{@html') });
	const around = await actions('src/L.svelte', codes[3], text);
	check('comments around an element, as there can be none in its tag', around, { 'Fix svelte/no-useless-mustaches': text.replace('{"b"}', '"b"'), 'Disable svelte/no-useless-mustaches for this element': text.replace('<div', '<!-- eslint-disable svelte/no-useless-mustaches -->\n<div').replace('</div>', '</div>\n<!-- eslint-enable svelte/no-useless-mustaches -->') });
	check('all fixes at once', await actions('src/L.svelte', '', text, ['source.fixAll']), { 'Fix all problems of runes lint': cast.replace('{"b"}', '"b"') });
	check('a fix in a module', (await actions('src/m.svelte.ts', 'no-var', module))['Fix no-var'], module.replace('var', 'let'));
	config({ rules: { 'no-debugger': 'off', 'no-empty': 'warn', nope: 'error' } });
	const left = codes.filter((code) => code !== 'no-debugger');
	check('a config that changed', [await settle('src/L.svelte', left), found('src/L.svelte').map((item) => item.severity)], [left, [1, 2, 1, 1, 1]]);
	check('a rule that does not exist here is named', client.log.filter((message) => /don't exist here.*nope/.test(message)).length, 1);
	// The quotes and the directive together would be a mistake, so that repair isn't offered.
	const twice = text.replace('class={"b"}', 'class="{html ? \'on\' : \'\'}" class:on={items}');
	config({ rules: { 'svelte/prefer-class-directive': 'error' } });
	client.notify('textDocument/didChange', { textDocument: { uri: uri(path.join(folder, 'src/L.svelte')), version: 2 }, contentChanges: [{ text: twice }] });
	await settle('src/L.svelte', [...codes.filter((code) => !code.includes('mustaches')).toSpliced(3, 0, 'svelte/prefer-class-directive')]);
	check('a repair that breaks the component is not offered', Object.keys(await actions('src/L.svelte', 'svelte/prefer-class-directive', twice)), ['Disable svelte/prefer-class-directive for this element']);
	write('runes-lint.json', '{ "rules": 1 }');
	client.notify('workspace/didChangeWatchedFiles', { changes: [] });
	check('a broken config', [await settle('src/L.svelte', []), client.log.filter((message) => message.includes('runes-lint.json')).length], [[], 1]);
	client.notify('textDocument/didClose', { textDocument: { uri: uri(path.join(folder, 'src/m.svelte.ts')) } });
	check('a closed module has no problems', await settle('src/m.svelte.ts', []), []);
	await client.stop();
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
	check('but they keep their names', refused, 'textDocument/rename: JavaScript or another file can use this name, and it isn\'t certain that all its uses can be found. "Find references" lists those that are known. Change them by hand.');
	await client.stop();
}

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
	const crossing = 'JavaScript or another file can use this name, and it isn\'t certain that all its uses can be found. "Find references" lists those that are known. Change them by hand.';
	check('a name in Blood', await rename('src/Typed.svelte', 'value'), { 'Typed.svelte': ['let { points, size = 10, value: other = $bindable(0), onpick, row }: {', '<button onclick={() => other += size}>{other} {points.len()}</button>'] });
	check('a prop, from its type', await rename('src/Typed.svelte', 'size: i64'), crossing);
	check('a prop, from a parent', await rename('src/Parent.svelte', 'size='), crossing);
	check('a prop, from a parent with Blood', await rename('src/Host.svelte', 'points'), crossing);
	check('a name in a parent with Blood', await rename('src/Host.svelte', 'size', 1), { 'Host.svelte': ['let other = $state(1)', '<Typed points={[]} size={other} onpick={(a, b) => other += 1} /><Typed bind:size={other} />'] });
	check('no rename for a field of a struct in a prop', await rename('src/Typed.svelte', 'x: i64'), crossing);
	check('and none from a parent', await rename('src/Parent.svelte', 'x: 1'), crossing);
	check('a component in Blood', await rename('src/Host.svelte', 'Typed points', 0, 'Card'), { 'Host.svelte': ["import Card from './Typed.svelte'", '<Card points={[]} {size} onpick={(a, b) => size += 1} /><Card bind:size />'] });
	check('a prop of a component with TypeScript', await rename('src/Uses.svelte', 'start='), crossing);
	check('and from there', await rename('src/Counter.svelte', 'start'), crossing);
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
 * Names that can be used outside of a component's Blood code. TypeScript doesn't see some of these uses, and nobody
 * would say that they are lost, so none of these names changes, wherever a rename starts.
 */
async function crossing() {
	const folder = path.join(root, `tests/check/.crossing-${process.pid}`);
	const child = '<script lang="blood">\n\tlet { size = 1, on = false }: { size: i64, on: bool } = $props()\n</script>\n\n{size}{on}\n';
	const blood = (code, tags) => `<script lang="blood">\n\t${code}\n</script>\n\n${tags}\n`;
	const typed = (code, tags, lang = ' lang="ts"') => `<script${lang}>\n\t${code}\n</script>\n\n${tags}\n`;
	const from_child = "import Child from './Child.svelte';";
	// What there is next to Child.svelte, and where the rename starts
	const cases = {
		'a field that JSON has': [{ 'Saved.svelte': blood('@derive(std.Json)\n\tstruct Saved { theme: str }\n\tlet one: Saved = $state(Saved { theme: "a" })\n\tlet text: str = $derived(std.json.encode(one))', '<p data-saved={text}>a</p>') }, 'Saved.svelte', 'theme: str'],
		'a field that JSON has, of a type with `priv`': [{ 'Saved.svelte': blood('@derive(std.Json) priv struct Saved { theme: str }\n\tlet one: Saved = $state(Saved { theme: "a" })', '{std.json.encode(one)}') }, 'Saved.svelte', 'theme: str'],
		'a field for a callback that nobody calls': [{ 'Call.svelte': blood('struct Item { key: i64 }\n\tlet { pick }: { pick: (Vec<Item>) -> () } = $props()\n\tlet all: Vec<Item> = $state([Item { key: 1 }])', '{all[0].key}') }, 'Call.svelte', 'key: i64'],
		'a snippet that a module script exports': [{ 'Row.svelte': `<script module>\n\texport { row };\n</script>\n\n${blood('let a = $state(1)', '{#snippet row()}b{/snippet}{@render row()}{a}')}` }, 'Row.svelte', 'row()'],
		'a variant that a text has': [{ 'Way.svelte': blood('@derive(Copy, Show)\n\tenum Way { Up, Down }\n\tlet way: Way = $state(.Up)', '{"$way"}') }, 'Way.svelte', 'Up, Down', 'Top'],
		'a child with typed rest props': [{ 'Rest.svelte': typed('let { on, ...rest }: { on: boolean; size?: number } = $props();', '{on}{rest.size}'), 'Page.svelte': blood("import Rest from './Rest.svelte'", '<Rest on={true} size={3} />') }, 'Page.svelte', 'size'],
		'a child behind a wrapper with rest props': [{ 'Wrap.svelte': typed(`${from_child}\n\tlet { ...rest }: { size?: number; on?: boolean } = $props();`, '<Child {...rest} />'), 'Page.svelte': blood("import Wrap from './Wrap.svelte'", '<Wrap size={3} />') }, 'Page.svelte', 'size'],
		'a file in a hidden folder': [{ '../.storybook/preview.ts': "import Child from '../src/Child.svelte';\nexport default { component: Child, args: { size: 3 } };\n" }, 'Child.svelte', 'size: i64'],
		'a package with built types': [{ '../packages/ui/package.json': '{"name":"@acme/ui","types":"dist/index.d.ts"}', '../packages/ui/dist/index.d.ts': "export { default as Child } from '../../../src/Child.svelte';\n", 'P.svelte': typed("import { Child } from '@acme/ui';", '<Child size={3} />') }, 'Child.svelte', 'size: i64'],
		'a pattern with a group': [{ 'all.ts': "export const all = (import.meta as any).glob('./(app)/*.svelte');\n" }, 'Child.svelte', 'size: i64'],
		'a path with a query': [{ 'P.svelte': typed("import Child from './Child.svelte?x';", '<Child size={3} />', '') }, 'Child.svelte', 'size: i64'],
		'a page of another tool': [{ 'post.svx': `<script>\n\timport It from '$lib/Child.svelte';\n</script>\n\n<It size={3} />\n` }, 'Child.svelte', 'size: i64'],
		'import() over several lines': [{ 'late.js': "export const late = (name) => import(\n\t`./${\n\t\tname\n\t}.svelte`\n);\n" }, 'Child.svelte', 'size: i64'],
		'a prop with a name of its own inside': [{}, 'Child.svelte', 'on: bool'],
		'a snippet for a component': [{ 'Page.svelte': blood("import Child from './Child.svelte'", '<Child>{#snippet row(n: i64)}{n}{/snippet}</Child>') }, 'Page.svelte', 'row'],
		'the type of the props': [{ 'Props.svelte': blood('struct Props { a: i64 }\n\tlet { a }: Props = $props()\n\tfn twice(p: Props) -> i64 { p.a * 2 }', '{a}') }, 'Props.svelte', 'a * 2'],
		'a field for a function': [{ 'Send.svelte': blood("import { send } from './send'\n\tstruct Item { id: i64 }\n\tlet one: Item = $state(Item { id: 1 })", '<button onclick={() => send(one)}>a</button>'), 'send.ts': 'export const send = (item: { id: number }) => item.id;\n' }, 'Send.svelte', 'id: i64'],
		'a function that Blood calls': [{ 'Send.svelte': blood("import { send } from './send'", '<button onclick={() => send(1)}>a</button>'), 'send.ts': 'export const send = (id: number) => id;\n' }, 'send.ts', 'send'],
		'a prop that Blood gives': [{ 'Plain.svelte': typed('let { size }: { size: number } = $props();', '{size}'), 'Page.svelte': blood("import Plain from './Plain.svelte'", '<Plain size={3} />') }, 'Plain.svelte', 'size: number']
	};
	const options = { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true, allowJs: true, types: [], paths: { '$lib/*': ['./src/*'], '@acme/ui': ['./packages/ui/dist/index.d.ts'] } };
	const crosses = (answer) => (typeof answer === 'string' && answer.startsWith('JavaScript or another file can use this name') ? 'refused' : answer);
	const write = (project, files) => {
		for (const [file, text] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(path.join(project, 'src', file)), { recursive: true });
			fs.writeFileSync(path.join(project, 'src', file), text);
		}
	};
	const rename = (client, at, newName = 'other') => client.request('textDocument/rename', { ...at, newName }).catch((error) => error.message.replace('textDocument/rename: ', ''));
	const names = Object.keys(cases);
	await Promise.all(Array.from({ length: 4 }, async (_, worker) => {
		for (const [index, name] of names.entries()) {
			if (index % 4 !== worker) continue;
			const [files, start, word, newName] = cases[name];
			const project = path.join(folder, String(index));
			write(project, { '../tsconfig.json': JSON.stringify({ compilerOptions: options, include: ['src'] }), 'Child.svelte': child, ...files });
			const client = await open(project, [`src/${start}`], ['--scripts']);
			check(name, crosses(await rename(client, client.at(`src/${start}`, word), newName)), 'refused');
			await client.stop();
		}
	}));

	// Inside of a component, with everything that can go wrong there
	const project = path.join(folder, 'inside');
	const own = '<script lang="blood">\n\t@derive(Copy, Eq)\n\tstruct Item { id: i64 }\n\tstruct Other { id: i64 }\n\tfn Item.next(item: Item) -> Item { Item { id: item.id + 1 } }\n\tlet list: Vec<Item> = $state([Item { id: 1 }])\n\tlet other: Other = $state(Other { id: 2 })\n</script>\n\n{list[0].next().id}<input type="number" bind:value={list[0].id} /><input type="number" bind:value={other.id} />\n';
	write(project, { '../tsconfig.json': JSON.stringify({ compilerOptions: options, include: ['src'] }), 'Own.svelte': own });
	const count = (answer) => (typeof answer === 'string' ? answer : Object.values(answer.changes).map((edits) => edits.length));
	const client = await open(project, ['src/Own.svelte']);
	check('a field that another type has too', count(await rename(client, client.at('src/Own.svelte', 'id: i64'))), [6]);
	check('a function of a type', count(await rename(client, client.at('src/Own.svelte', 'next(item'))), [2]);
	check('a function that gets a name of Blood', count(await rename(client, client.at('src/Own.svelte', 'next(item'), 'clone')).startsWith('With the name `clone`, Blood refuses the code: '), true);
	const words = '<script lang="blood">\n\tconst URL: i64 = 3\n\tstruct Opts { URL: str }\n\tlet o: Opts = $state(Opts { URL: "a" })\n\tfn label(price: i64) -> str { let price = price * 2; "$price€ $price…" }\n\tstruct Task { description: str }\n\tstruct Tag { description: str }\n\tlet task: Task = $state(Task { description: "a" })\n\tlet tag: Tag = $state(Tag { description: "b" })\n</script>\n\n{task.description}{tag.description}{o.URL}{URL}{label(3)}\n';
	client.open('src/Words.svelte', words);
	const at = (word) => ({ textDocument: { uri: uri(path.join(project, 'src/Words.svelte')) }, position: { line: words.slice(0, words.indexOf(word)).split('\n').length - 1, character: words.indexOf(word) - words.lastIndexOf('\n', words.indexOf(word)) - 1 } });
	check('a constant with the name of a field', count(await rename(client, at('URL: i64'), 'LINK')), [2]);
	check('a long name that two types have', count(await rename(client, at('description: str'))), [3]);
	check('a name with a sign behind it in a text', count(await rename(client, at('price = price'))), [3]);
	check('and how a rename of it begins', (await client.request('textDocument/prepareRename', at('price€'))).placeholder, 'price');
	check('a place without a name', await rename(client, client.at('src/Own.svelte', '\n\n')), null);
	// Programs of components that nobody has open any more
	const programs = path.join(root, 'tests/check/node_modules/.runes/blood/component/src');
	const [old, recent] = ['c0old.blood', 'c0recent.blood'].map((name) => path.join(programs, name));
	for (const file of [old, recent]) fs.writeFileSync(file, 'namespace component.c0old\n');
	fs.utimesSync(old, new Date(Date.now() - 2 * 86400e3), new Date(Date.now() - 2 * 86400e3));
	client.notify('textDocument/didChange', { textDocument: { uri: uri(path.join(project, 'src/Own.svelte')), version: 2 }, contentChanges: [{ text: own.replace('id: 2', 'id: "a"') }] });
	await client.settle('src/Own.svelte', ['type_mismatch']);
	check('no rename of a field while Blood has an error', await rename(client, client.at('src/Own.svelte', 'id: i64')), 'The Blood code has an error, so it isn\'t clear which uses of this name are meant. Correct that first.');
	await client.stop();
	const without = await open(project, ['src/Own.svelte'], ['--blood', path.join(folder, 'none')]);
	check('no rename of a field without Blood', await rename(without, without.at('src/Own.svelte', 'id: i64')), "Only Blood can tell which uses of this name are meant, and it isn't there.");
	check('other names need none', count(await rename(without, without.at('src/Own.svelte', 'list'), 'items')), [3]);
	await without.stop();
	check('programs older than a day are gone', [old, recent].map((file) => fs.existsSync(file)), [false, true]);
	fs.rmSync(recent);
	// A Blood that never answers. Windows has no such script.
	if (process.platform !== 'win32') {
		const silent = path.join(folder, 'silent');
		fs.writeFileSync(silent, '#!/bin/sh\nexec sleep 1000\n', { mode: 0o755 });
		const late = await open(project, ['src/Own.svelte'], ['--blood', silent]);
		const started = performance.now();
		const answer = await rename(late, late.at('src/Own.svelte', 'id: i64'));
		check('a Blood that never answers', [answer, performance.now() - started < 20000], ['Blood takes too long to say which uses of this name are meant.', true]);
		const stopping = performance.now();
		await late.stop();
		check('and the server still ends', performance.now() - stopping < 3000, true);
	}
	fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
}

// Two halves, because each server has a TypeScript of its own.
await Promise.all([blood(), imports(), tags(), scripts(), configs()]);
await Promise.all([names(), tools(), code(), poor(), endings()]);
await Promise.all([renames(), loose(), explanations(), linter(), formatting()]);
await Promise.all([bloodNames(), crossing()]);
await overflow();
process.exit(failed ? 1 : 0);
