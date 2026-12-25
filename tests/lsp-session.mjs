// What `runes lsp` does besides answering about components: scripts next to them, configs that change, projects
// without a tsconfig or TypeScript, and editors that can do less.
// usage: node tests/lsp-session.mjs. Needs out/runes, `npm ci --prefix tests/lsp --ignore-scripts` and the same
// for tests/check.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from './lsp-client.mjs';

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
	client.names = (list) => [...new Set((list ?? []).map((item) => path.relative(folder, fileURLToPath(item.uri ?? item.targetUri))))].sort();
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
	check('an unknown request is refused', await client.request('textDocument/foldingRange', {}).catch((error) => error.code), -32601);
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

/** A copy of a project that can be changed. The packages are found from there. */
function copy(name) {
	const folder = path.join(root, `tests/lsp/.session-${name}`);
	fs.rmSync(folder, { recursive: true, force: true });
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
	fs.rmSync(folder, { recursive: true, force: true });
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
	fs.rmSync(folder, { recursive: true, force: true });

	const alone = fs.mkdtempSync(path.join(os.tmpdir(), 'runes-lsp-'));
	fs.cpSync(path.join(root, 'tests/lsp/node_modules/svelte/package.json'), path.join(alone, 'node_modules/svelte/package.json'));
	fs.writeFileSync(path.join(alone, 'tsconfig.json'), '{}');
	fs.writeFileSync(path.join(alone, 'A.svelte'), '<img src="a.png">\n');
	const without = await open(alone, ['A.svelte']);
	check('without TypeScript there is what the compiler says', await without.settle('A.svelte', ['a11y_missing_attribute']), ['a11y_missing_attribute']);
	check('and a message why', without.log.some((message) => message.includes('npm install --save-dev tsrs')), true);
	check('other requests get an empty answer', await without.request('textDocument/hover', without.at('A.svelte', 'img')), null);
	check('it ends as well', await without.stop(), 0);
	fs.rmSync(alone, { recursive: true, force: true });
}

async function endings() {
	const client = await open(app, ['src/App.svelte']);
	await client.request('textDocument/hover', client.at('src/App.svelte', 'shapes'));
	const children = () => spawnSync('ps', ['-eo', 'pid,ppid,args'], { encoding: 'utf8' }).stdout.split('\n').filter((line) => line.trim().split(/\s+/)[1] === String(client.child.pid));
	const [typescript] = children().map((line) => Number(line.trim().split(/\s+/)[0]));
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
	check('blocks are completed, and have no more details', await client.request('completionItem/resolve', block), block);
	const refused = await client.request('textDocument/rename', { ...client.at('src/Parent.svelte', 'size='), newName: 'x' }).catch((error) => error.message);
	check('but they keep their names', refused, 'textDocument/rename: This name belongs to a component with Blood, and can only be changed there.');
	check('scripts in Blood have no hovers', await client.request('textDocument/hover', client.at('src/Typed.svelte', 'points')), null);
	await client.stop();
}

await Promise.all([blood(), imports(), tags(), scripts(), configs(), poor(), endings()]);
process.exit(failed ? 1 : 0);
