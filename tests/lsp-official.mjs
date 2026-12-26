// Asks `runes lsp` and the official `svelte-language-server` the same things about every word of the
// components in tests/lsp/app, and compares the answers. It also compares the problems, above all in components
// with a syntax error, where `runes check` says nothing about types.
// usage: node tests/lsp-official.mjs [--typescript PACKAGE] [--timings] [--update]. Needs out/runes, and
// `npm ci --prefix tests/lsp --ignore-scripts`. Every difference has to be in tests/lsp/differences.txt, which
// `--update` writes. The answers of the official server stay in out/lsp, until the components or this script change.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from './lsp-client.mjs';

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const project = path.join(root, 'tests/lsp/app');
const typescripts = option('--typescript') ? [option('--typescript')] : ['tsrs', '@typescript/native'];
const out = path.join(root, 'out/lsp');
fs.mkdirSync(out, { recursive: true });

const files = fs.readdirSync(project, { recursive: true }).filter((name) => name.endsWith('.svelte')).sort();
const texts = new Map(files.map((name) => [name, fs.readFileSync(path.join(project, name), 'utf8')]));
const uri = (name) => pathToFileURL(path.join(project, name)).href;
const place = ({ line, character }) => `${line + 1}:${character + 1}`;
const name = (address) => {
	const file = path.relative(project, fileURLToPath(address));
	// The two have other versions of TypeScript, and with them of its library.
	return /\/lib\.[^/]*\.d\.ts$/.test(file) ? file.replace(/.*\//, '') : file.replace(/^.*node_modules\//, '');
};

const address = (item) => item.targetUri ?? item.uri;
const locations = (list) =>
	[list ?? []].flat().map((item) => {
		const file = name(address(item));
		// Without the position in packages, and without the one of a whole component: that is its first or second character.
		const start = place((item.targetSelectionRange ?? item.range).start);
		return !address(item).includes('/tests/lsp/app/') ? file : /^1:[12]$/.test(start) ? `${file}:start` : `${file}:${start}`;
	}).sort();
const edits = (edit) => {
	const list = edit?.documentChanges?.flatMap((change) => change.edits.map((item) => [change.textDocument.uri, item])) ?? Object.entries(edit?.changes ?? {}).flatMap(([address, items]) => items.map((item) => [address, item]));
	// Edits can differ and give the same text, so this has the lines as they are afterwards.
	const changed = new Map();
	for (const [address, item] of list) changed.set(address, [...(changed.get(address) ?? []), item]);
	return [...changed].flatMap(([address, items]) => {
		const file = name(address);
		if (!address.includes('/tests/lsp/app/')) return [`${file} changes`];
		const lines = fs.readFileSync(fileURLToPath(address), 'utf8').split('\n');
		const numbers = new Set(items.map((item) => item.range.start.line));
		for (const { range, newText } of items.sort((a, b) => b.range.start.line - a.range.start.line || b.range.start.character - a.range.start.character)) {
			const { line, character } = range.start;
			lines[line] = lines[line].slice(0, character) + newText + lines[line].slice(range.end.character);
		}
		return [...numbers].map((number) => `${file}:${number + 1} ${lines[number].trim()}`);
	}).sort();
};
const text = ({ contents } = { contents: '' }) => (Array.isArray(contents) ? contents.map((part) => part.value ?? part).join('\n') : (contents?.value ?? contents ?? ''));

/** TypeScript 7 writes some types in another way than TypeScript 6, which the official server has. */
const signature = (type) =>
	type
		.replace(/\nimport \w+$/, '').replace(/ \(\+\d+ overloads?\)/g, '').replace('(local function) ', 'function ')
		.replace(/^\(alias\) (?!const |let |var |type |interface |function |class |namespace )/, '(alias) function ')
		.replace(/import\('(.*?)'\)/g, 'import("$1")').split('\n(alias) ').sort().join('\n(alias) ').replace(/^\(alias\) |(?<=\n)\(alias\) /g, '').split('\n').sort().join(' ').replace(/\s+/g, ' ').trim();

const METHODS = {
	hover: { send: 'textDocument/hover', read: (result) => signature(/```typescript\n([^]*?)\n```/.exec(text(result ?? undefined))?.[1] ?? '') },
	// What a hover says besides the type: which page of MDN it leads to, and how much a selector weighs.
	explanation: { send: 'textDocument/hover', read: (result) => [...text(result ?? undefined).replaceAll('Web/CSS/Specificity', '').matchAll(/\(https:\/\/developer\.mozilla\.org\/docs\/(Web\/(?:CSS|HTML)\/Reference\/\S+)\)|(?<=: )\(\d+, \d+, \d+\)/g)].map((match) => match[1] ?? match[0]) },
	definition: { send: 'textDocument/definition', read: locations },
	references: { send: 'textDocument/references', more: { context: { includeDeclaration: true } }, read: (result) => locations((result ?? []).filter((item) => address(item).includes('/tests/lsp/app/'))) },
	rename: { send: 'textDocument/rename', more: { newName: 'other' }, read: edits },
	completion: { send: 'textDocument/completion', atEnd: true, read: (result, own) => (result?.items ?? result ?? []).map((item) => item.label.replace(/\.ts$/, '')).filter((label) => own.has(label.replace('?', ''))).sort() }
};

const symbols = (list, before = '') => (list ?? []).flatMap((item) => [`${place(item.range.start)} ${before}${item.name}`, ...symbols(item.children, `${before}${item.name} > `)]);

/** What is asked once about each component. */
const WHOLE = {
	outline: { send: 'textDocument/documentSymbol', read: (result) => symbols(result) },
	// The official server also folds what is in one line, and the lines that the end of something is in.
	folding: { send: 'textDocument/foldingRange', read: (result) => [...new Set(result.filter((item) => item.endLine > item.startLine).map((item) => `line ${item.startLine + 1}${item.kind ? ` ${item.kind}` : ''}`))] },
	colors: { send: 'textDocument/documentColor', read: (result) => result.map(({ range, color }) => `${place(range.start)}-${place(range.end)} ${[color.red, color.green, color.blue, color.alpha].map((part) => part.toFixed(2)).join(' ')}`) }
};

/** How the two write the colours of a component. The official server has its own numbers for `lab` and `oklab`: tests of `pkg/lsp` compare ours with the specification. */
async function presentations(client, file) {
	const document = { textDocument: { uri: uri(file) } };
	const colors = await client.request('textDocument/documentColor', document);
	const lists = await Promise.all(colors.map(({ color, range }) => client.request('textDocument/colorPresentation', { ...document, color, range })));
	return lists.flatMap((list, i) => list.map((item) => item.label).filter((label) => /^(#|rgb|hsl|hwb)/.test(label)).map((label) => `${place(colors[i].range.start)} ${label.replace(/0\.\d+/g, (part) => Number(part).toFixed(2))}`));
}

/** The words of a component, but not those in styles. */
function words(source) {
	const found = [];
	for (const match of source.matchAll(/[$\w]+/g)) {
		const before = source.slice(0, match.index);
		found.push({ word: match[0], line: before.split('\n').length - 1, character: match.index - before.lastIndexOf('\n') - 1 });
	}
	return found;
}

/** Components with problems. */
const DAMAGED = {
	'an open block': '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n{#if n}\n\t<p>{n.nothing}</p>\n',
	'an open element': '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n<div>\n\t<p>{n}\n</section>\n',
	'an expression without its end': '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n<p>{n.}</p>\n',
	'an attribute without its end': '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n<p class={n.}>{n}</p>\n',
	'a script that breaks off': '<script lang="ts">\n\tlet n: string = ;\n</script>\n\n<p>{n}</p>\n',
	'styles that break off': '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n<p>{n}</p>\n\n<style>\n\tp { color: red;\n</style>\n',
	'types and warnings': '<script lang="ts">\n\timport Row from "./lib/Row.svelte";\n\tlet n: string = 1;\n</script>\n\n<Row shape={n} />\n<img src={n}>\n',
	'names to import': '<script lang="ts">\n\timport { total } from "./lib/shapes";\n\tconst shape = make("a");\n\tlet count = 0;\n\tfunction add() {\n\t\tcount += 1;\n\t}\n</script>\n\n<div>\n\t<Row {shape} />\n\t<img src="a.png">\n\t<button onclick={add}>{$total} {count}</button>\n</div>\n'
};

/** The problems of one component after the other, without the hints. */
async function damage(client) {
	const answers = [];
	for (const [i, [title, text]] of Object.entries(DAMAGED).entries()) {
		const address = uri(`src/Damaged${i}.svelte`);
		client.notify('textDocument/didOpen', { textDocument: { uri: address, languageId: 'svelte', version: 1, text } });
		await client.next((message) => message.method === 'textDocument/publishDiagnostics' && message.params.uri === address);
		// The types can come later than the rest.
		await new Promise((resolve) => setTimeout(resolve, 1000));
		const problems = client.diagnostics.get(address).diagnostics.filter((item) => item.severity <= 2);
		answers.push([`problems ${title}`, problems.map((item) => `${place(item.range.start)}-${place(item.range.end)} ${item.severity === 1 ? 'error' : 'warning'} ${item.code}`).sort()]);
		if (title !== 'names to import') continue;
		for (const item of problems) {
			const actions = await client.request('textDocument/codeAction', { textDocument: { uri: address }, range: item.range, context: { diagnostics: [item], only: ['quickfix'] } });
			answers.push([`fixes ${item.code} at ${place(item.range.start)}`, actions.filter((action) => action.edit).map((action) => apply(text, Object.values(action.edit.changes ?? {})[0] ?? action.edit.documentChanges[0].edits)).sort()]);
		}
		const [organized] = await client.request('textDocument/codeAction', { textDocument: { uri: address }, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, context: { diagnostics: [], only: ['source.organizeImports'] } });
		answers.push(['fixes imports', organized ? apply(text, Object.values(organized.edit.changes ?? {})[0] ?? organized.edit.documentChanges[0]?.edits ?? []) : '']);
	}
	return answers;
}

/** The lines that are new in a text after some edits, without the space around them. */
function apply(text, edits) {
	const lines = text.split('\n');
	const offset = ({ line, character }) => lines.slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character;
	let result = text;
	for (const { range, newText } of edits.toReversed().sort((a, b) => offset(b.range.start) - offset(a.range.start))) result = result.slice(0, offset(range.start)) + newText + result.slice(offset(range.end));
	const after = result.split('\n').map((line) => line.trim()).filter(Boolean);
	const before = lines.map((line) => line.trim());
	return after.flatMap((line, i) => (before.includes(line) ? [] : [`${line} (before ${after[i + 1]})`])).join(', ') || `gone: ${before.filter((line) => line && !after.includes(line)).join(', ')}`;
}

async function ask(command, options, asked = files, hasDamage = true) {
	const started = performance.now();
	const client = new Client(command, options, { cwd: project });
	await client.start({ initializationOptions: { isTrusted: true } });
	for (const file of files) client.notify('textDocument/didOpen', { textDocument: { uri: uri(file), languageId: 'svelte', version: 1, text: texts.get(file) } });
	const answers = new Map();
	for (const file of asked) {
		// Out of the thousands of names in a completion, those that the components have as well. The others are
		// from the libraries, which differ between the versions of TypeScript.
		const own = new Set([...texts.values()].flatMap((source) => source.match(/[$\w]+/g)));
		for (const { word, line, character } of words(texts.get(file))) {
			for (const [method, { send, more, atEnd, read }] of Object.entries(METHODS)) {
				const position = { line, character: atEnd ? character + word.length : character };
				const result = await client.request(send, { textDocument: { uri: uri(file) }, position, ...more }).catch((error) => (error.code === -32601 ? Promise.reject(error) : null));
				answers.set(`${method} ${file}:${line + 1}:${character + 1} ${word}`, read(result, own));
			}
		}
		for (const [method, { send, read }] of Object.entries(WHOLE)) answers.set(`${method} ${file}`, read(await client.request(send, { textDocument: { uri: uri(file) } })));
		answers.set(`presentations ${file}`, await presentations(client, file));
	}
	if (hasDamage) for (const [key, value] of await damage(client)) answers.set(key, value);
	await client.stop();
	if (args.includes('--timings')) console.log(`${path.basename(command)} ${asked.join(' ')}: ${((performance.now() - started) / 1000).toFixed(1)} s`);
	return answers;
}

/** The official server takes most of the time, so there is one for each component and one for the damaged ones. */
async function askOfficial() {
	const inputs = fs.readdirSync(project, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)).sort();
	const hash = createHash('sha256');
	for (const file of [fileURLToPath(import.meta.url), path.join(root, 'tests/lsp/package-lock.json'), ...inputs]) hash.update(fs.readFileSync(file));
	const cache = path.join(out, `official-${hash.digest('hex').slice(0, 16)}.json`);
	if (fs.existsSync(cache)) return new Map(JSON.parse(fs.readFileSync(cache, 'utf8')));
	const server = path.join(root, 'tests/lsp/node_modules/svelte-language-server/bin/server.js');
	const parts = await Promise.all([[], ...files.map((file) => [file])].map((asked) => ask('node', [server, '--stdio'], asked, !asked.length)));
	const answers = parts.flatMap((part) => [...part]);
	fs.writeFileSync(cache, JSON.stringify(answers));
	return new Map(answers);
}

const expected = await askOfficial();
const ours = await Promise.all(typescripts.map((typescript) => ask(path.join(root, 'out/runes'), ['lsp', '--typescript', typescript])));
const known = path.join(root, 'tests/lsp/differences.txt');
let failed = false;
for (const [i, answers] of ours.entries()) {
	const label = typescripts[i];
	const report = [];
	for (const method of ['problems', 'fixes', ...Object.keys(WHOLE), 'presentations', ...Object.keys(METHODS)]) {
		const counts = { same: 0, more: 0, less: 0, other: 0, none: 0 };
		for (const [key, actual] of answers) {
			if (!key.startsWith(`${method} `)) continue;
			const [a, b] = [expected.get(key), actual].map((value) => [...new Set([value].flat())].filter(Boolean));
			const missing = a.filter((item) => !b.includes(item));
			const extra = b.filter((item) => !a.includes(item));
			const kind = !a.length && !b.length ? 'none' : !missing.length && !extra.length ? 'same' : !missing.length ? 'more' : !extra.length ? 'less' : 'other';
			counts[kind]++;
			if (!['same', 'none'].includes(kind)) report.push(`${kind} ${key}`, ...missing.map((item) => `  - ${item}`), ...extra.map((item) => `  + ${item}`));
		}
		console.log(`${label}, ${method}: ${Object.entries(counts).map(([kind, count]) => `${count} ${kind}`).join(', ')}`);
	}
	const found = `${report.join('\n')}\n`;
	fs.writeFileSync(path.join(out, `${label.replace(/.*\//, '')}.txt`), found);
	if (args.includes('--update')) fs.writeFileSync(known, found);
	const wanted = fs.existsSync(known) ? fs.readFileSync(known, 'utf8') : '';
	if (found === wanted) continue;
	failed = true;
	const [before, after] = [wanted, found].map((part) => part.split(/\n(?! )/));
	console.log(`${label}: the differences are not those in tests/lsp/differences.txt`);
	for (const entry of before.filter((item) => !after.includes(item)).slice(0, 20)) console.log(`gone: ${entry}`);
	for (const entry of after.filter((item) => !before.includes(item)).slice(0, 20)) console.log(`new: ${entry}`);
}
process.exit(failed ? 1 : 0);
