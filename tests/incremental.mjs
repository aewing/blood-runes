// Changes projects between runs of `runes check --incremental`. Each result has to be the one of a check
// that starts from nothing, whatever changed or was damaged.
// usage: node tests/incremental.mjs [PROJECT] [--edits N] [--seed N]
// Needs out/runes, and `npm ci --prefix tests/check --ignore-scripts`. With PROJECT it makes random changes
// to that one, and takes them back.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fixtures = path.join(root, 'tests/check');
const runes = path.join(root, 'out/runes');
const env = { ...process.env, CLAUDECODE: '', FORCE_COLOR: '', NO_COLOR: '', CI: '' };
const args = process.argv.slice(2);
const option = (name, or) => {
	const at = args.indexOf(name);
	return at < 0 ? or : Number(args.splice(at, 2)[1]);
};
const edits = option('--edits', 20);
let seed = option('--seed', 1);

const lines = (text) => text.replace(/^\d+ /gm, '').trim().split('\n').sort();
let failed = false;
function check(name, is_right, detail = '') {
	console.log(`${is_right ? 'right' : 'WRONG'}: ${name}`);
	if (is_right) return;
	failed = true;
	console.log(detail);
}

function run(folder, options) {
	return new Promise((resolve, reject) => {
		const started = performance.now();
		const child = spawn(runes, ['check', '--output', 'machine-verbose', ...options], { cwd: folder, env });
		let [text, notes] = ['', ''];
		child.stdout.setEncoding('utf8').on('data', (part) => (text += part));
		child.stderr.setEncoding('utf8').on('data', (part) => (notes += part));
		child.on('error', reject);
		child.on('close', (status) => resolve({ lines: lines(text), notes, status, milliseconds: Math.round(performance.now() - started) }));
	});
}

/** What only one of two results has. */
function difference(expected, actual) {
	const only = (some, others) => some.lines.filter((line) => !others.lines.includes(line));
	const found = [...only(expected, actual).map((line) => `- ${line}`), ...only(actual, expected).map((line) => `+ ${line}`)];
	if (expected.lines.length !== actual.lines.length) found.push(`${expected.lines.length} and ${actual.lines.length} lines`);
	if (expected.status !== actual.status) found.push(`exit ${expected.status} and ${actual.status}`);
	return found.join('\n');
}

/** Every file of the cache, which has a name for each kind. */
const cache = (at, ending) => {
	const home = at.path('node_modules/.runes');
	const names = fs.readdirSync(home).filter((name) => name.endsWith(ending));
	if (!names.length) throw new Error(`there is no ${ending} in ${home}`);
	return names.map((name) => path.join(home, name));
};
const damage = (ending, change) => (at) => {
	for (const file of cache(at, ending)) {
		const before = fs.readFileSync(file);
		const after = change(before);
		if (after.equals(before)) throw new Error(`the damage changes nothing in ${file}`);
		fs.writeFileSync(file, after);
	}
};
const replaced = (from, to) => (bytes) => Buffer.from(bytes.toString('latin1').replace(from, to), 'latin1');

/** The options that a project needs. */
const OPTIONS = { loose: ['--no-tsconfig', '--ignore', 'ignored'] };

/** The steps for each project. `new` is for those where nothing may be left of what was known, and `types` or
 * `components` if that goes for one of the two. */
const NEW = { new: 'types components' };
const STEPS = {
	app: [
		['nothing changed', () => {}],
		['an error in a component', (at) => at.write('src/New.svelte', '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n{n}\n<img src="a.png">\n')],
		['nothing changed, and there are more errors', () => {}],
		['a syntax error', (at) => at.write('src/New.svelte', '{#if a}\n')],
		['the component is gone', (at) => at.remove('src/New.svelte')],
		['a module that components import', (at) => at.edit('src/lib/numbers.ts', (text) => `${text}\nexport const wrong: number = '';\n`)],
		['the module as it was', (at) => at.restore('src/lib/numbers.ts')],
		['a component that others use is gone', (at) => at.remove('src/lib/Child.svelte')],
		['the component is back', (at) => at.restore('src/lib/Child.svelte')],
		['a package that is missing', (at) => at.write('src/uses.ts', "import { thing } from 'thing';\nexport const n: number = thing;\nexport const g: string = GLOBAL;\n")],
		['the package, with other types', (at) => {
			at.write('node_modules/thing/package.json', '{ "name": "thing", "version": "1.0.0", "types": "index.d.ts" }');
			at.write('node_modules/thing/index.d.ts', 'export const thing: string;\n');
		}],
		['an update of the package', (at) => at.write('node_modules/thing/index.d.ts', 'export const thing: number;\n')],
		['a global name', (at) => at.write('src/global.d.ts', 'declare const GLOBAL: number;\n')],
		['the global name has another type', (at) => at.write('src/global.d.ts', 'declare const GLOBAL: string;\n')],
		['the global name is gone', (at) => at.remove('src/global.d.ts')],
		['a module for components that a file declares', (at) => at.write('src/global.d.ts', "declare module 'thing' { export const more: number; }\ninterface Window { n: number }\n")],
		['a config of Svelte', (at) => at.write('svelte.config.js', 'export default { compilerOptions: { runes: true, accessors: true } };\n'), NEW],
		['no config of Svelte', (at) => at.remove('svelte.config.js'), NEW],
		['a config of Vite', (at) => at.write('vite.config.js', "import { svelte } from '@sveltejs/vite-plugin-svelte';\nexport default { plugins: [svelte({ compilerOptions: { runes: false } })] };\n"), NEW],
		['the tsconfig', (at) => at.edit('tsconfig.json', (text) => text.replace(/"strict":\s*true/, '"strict": false')), NEW],
		['a tsconfig that extends another', (at) => {
			at.write('base.json', '{ "compilerOptions": { "strict": true, "noUnusedLocals": true } }');
			at.edit('tsconfig.json', (text) => text.replace('{', '{ "extends": "./base.json",').replace(/"strict":\s*false,/, '').replace('"noUnusedLocals": true,', ''));
		}, NEW],
		['the one that it extends', (at) => at.write('base.json', '{ "compilerOptions": { "strict": false, "noUnusedLocals": false, "exactOptionalPropertyTypes": false } }')],
		// TypeScript compares the options that come of it with those in its build information.
		['a package with the tsconfig that it extends', (at) => {
			at.write('node_modules/shared/package.json', '{ "name": "shared", "version": "1.0.0" }');
			at.write('node_modules/shared/tsconfig.json', '{ "extends": "./more.json", "compilerOptions": { "strict": true } }');
			at.write('node_modules/shared/more.json', '{ "compilerOptions": { "noUnusedLocals": true } }');
			at.edit('tsconfig.json', (text) => text.replace('"./base.json"', '"shared/tsconfig.json"'));
		}, NEW],
		['fewer checks in the package', (at) => at.write('node_modules/shared/tsconfig.json', '{ "extends": "./more.json", "compilerOptions": { "strict": false } }')],
		['fewer checks in what that one extends', (at) => at.write('node_modules/shared/more.json', '{ "compilerOptions": { "noUnusedLocals": false } }')],
		['more checks in both', (at) => {
			at.write('node_modules/shared/tsconfig.json', '{ "extends": "./more.json", "compilerOptions": { "strict": true, "noImplicitReturns": true } }');
			at.write('node_modules/shared/more.json', '{ "compilerOptions": { "noUnusedLocals": true, "noUncheckedIndexedAccess": true, "exactOptionalPropertyTypes": true } }');
		}],
		['another library in the package', (at) => at.write('node_modules/shared/more.json', '{ "compilerOptions": { "noUnusedLocals": true, "lib": ["es2015"] } }')],
		['other modules in the package', (at) => {
			at.write('node_modules/shared/other.d.ts', 'export const thing: boolean;\n');
			at.write('node_modules/shared/more.json', '{ "compilerOptions": { "noUnusedLocals": true, "paths": { "thing": ["./other.d.ts"] } } }');
		}],
		['fewer files', (at) => at.edit('tsconfig.json', (text) => text.replace('"include": ["src"]', '"include": ["src/lib"]')), NEW],
		['all of them', (at) => at.edit('tsconfig.json', (text) => text.replace('"include": ["src/lib"]', '"include": ["src"]')), NEW],
		['a tsconfig that is broken', (at) => at.write('tsconfig.json', '{ "compilerOptions": '), NEW],
		['the configs as they were', (at) => {
			for (const name of ['tsconfig.json', 'svelte.config.js']) at.restore(name);
			for (const name of ['vite.config.js', 'base.json']) at.remove(name);
		}, NEW],
		['nothing changed since', () => {}],
		['other options for warnings', () => {}, { new: 'components', options: ['--compiler-warnings', 'css_unused_selector:error'] }],
		['no warnings of the compiler', () => {}, { new: 'components', options: ['--diagnostic-sources', 'js'] }],
		['an older Svelte', (at) => at.edit('node_modules/svelte/package.json', (text) => text.replace(/("version": )"[^"]+"/, '$1"5.20.0"')), NEW],
		['other types in Svelte', (at) => at.edit('node_modules/svelte/svelte-html.d.ts', (text) => text.replace(/\bsvelteHTML\b/, 'otherHTML'))],
		['the Svelte as it was', (at) => fs.cpSync(path.join(fixtures, 'node_modules/svelte'), at.path('node_modules/svelte'), { recursive: true }), NEW],
		['another TypeScript', () => {}, { new: 'types components', compiler: 'other' }],
		['the first one', () => {}, NEW],
		['build information that ends early', damage('.kept', (bytes) => bytes.subarray(0, bytes.length >> 1)), { new: 'types' }],
		['build information without the errors', damage('.kept', replaced(/"semanticDiagnosticsPerFile":\[/, '"semanticDiagnosticsPerFilX":[')), { new: 'types' }],
		['build information with a byte that flipped', damage('.kept', (bytes) => Buffer.from(bytes.map((byte, i) => (i === bytes.length >> 1 ? byte ^ 1 : byte)))), { new: 'types' }],
		['empty build information', damage('.kept', () => Buffer.alloc(0)), { new: 'types' }],
		['findings that end early', damage('.findings', (bytes) => bytes.subarray(0, bytes.length >> 1)), { new: 'components' }],
		['findings with another message', damage('.findings', replaced(/"message":"\w/, '"message":"X')), { new: 'components' }],
		['findings that are something else', damage('.findings', () => Buffer.from([0, 255, 10, 13, 10])), { new: 'components' }],
		['what a check left behind that was stopped', (at) => {
			for (const file of cache(at, '.kept')) fs.writeFileSync(file.replace(/\.kept$/, ''), '{ "version": ');
		}],
		['nothing of the cache', (at) => fs.rmSync(at.path('node_modules/.runes'), { recursive: true }), NEW]
	],
	references: [
		['nothing changed', () => {}],
		['a module of a referenced project', (at) => at.edit('lib/src/one.ts', (text) => `${text}\nexport const more: number = '';\n`)],
		['a component of the other one', (at) => at.edit('app/src/B.svelte', (text) => `${text}\n<img src="a.png">\n`)],
		['the module as it was', (at) => at.restore('lib/src/one.ts')],
		['the tsconfig of a referenced project', (at) => at.edit('lib/tsconfig.json', (text) => text.replace('"strict": true', '"strict": false')), NEW],
		['one project less', (at) => at.write('tsconfig.json', '{ "files": [], "references": [{ "path": "./lib" }] }'), NEW],
		// What is known about the second project still holds.
		['all of them', (at) => at.restore('tsconfig.json'), { new: 'components' }]
	],
	loose: [
		['a component without a tsconfig', (at) => at.write('other/New.svelte', '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n{n}\n')],
		['one that is left out', (at) => at.write('ignored/New.svelte', '{#if a}\n')],
		['a tsconfig that wants it', (at) => at.edit('tsconfig.json', (text) => text.replace('"src"', '"src", "other"')), NEW],
		['another tsconfig that is nearer', (at) => at.write('other/tsconfig.json', '{ "compilerOptions": { "module": "esnext", "moduleResolution": "bundler", "strict": false, "types": [] } }'), NEW],
		['the component is gone', (at) => at.remove('other/New.svelte')],
		['a module, which is not checked', (at) => at.edit('src/wrong.ts', (text) => `${text}export const more: number = '';\n`)]
	]
};

async function steps(project, compiler) {
	// In the same folder, because the packages are found from there.
	const folder = path.join(fixtures, `.incremental-${project}-${compiler}`);
	const original = path.join(fixtures, project);
	fs.rmSync(folder, { recursive: true, force: true });
	fs.cpSync(original, folder, { recursive: true, filter: (from) => !from.includes(`${path.sep}node_modules`) || !from.startsWith(original) });
	// A Svelte of its own can change.
	fs.cpSync(path.join(fixtures, 'node_modules/svelte'), path.join(folder, 'node_modules/svelte'), { recursive: true });
	const at = {
		path: (name) => path.join(folder, name),
		write: (name, text) => {
			fs.mkdirSync(path.dirname(at.path(name)), { recursive: true });
			fs.writeFileSync(at.path(name), text);
		},
		edit: (name, change) => {
			const before = fs.readFileSync(at.path(name), 'utf8');
			const after = change(before);
			if (after === before) throw new Error(`${name} didn't change`);
			fs.writeFileSync(at.path(name), after);
		},
		remove: (name) => fs.rmSync(at.path(name)),
		restore: (name) => fs.copyFileSync(path.join(original, name), at.path(name))
	};
	const other = compiler === 'tsrs' ? 'typescript' : 'tsrs';
	for (const [name, change, more = {}] of [['the first check', () => {}, NEW], ...STEPS[project]]) {
		change(at);
		const options = ['--typescript', more.compiler ? other : compiler, ...(OPTIONS[project] ?? []), ...(more.options ?? [])];
		const [expected, actual] = await Promise.all([run(folder, options), run(folder, [...options, '--incremental', '--timings'])]);
		const is_new = more.new ?? '';
		// A cache that nothing uses would pass everything else.
		const used = { types: actual.notes.includes('with what it knew'), components: /and knew [1-9]/.test(actual.notes) };
		const wrong = [difference(expected, actual)];
		for (const kind in used) if (used[kind] === is_new.includes(kind)) wrong.push(`the ${kind} were ${used[kind] ? 'known' : 'new'}: ${actual.notes}`);
		const detail = wrong.filter(Boolean).join('\n');
		check(`${project}, ${compiler}: ${name}`, detail === '', detail);
	}

	const options = ['--typescript', compiler, ...(OPTIONS[project] ?? [])];
	const [expected, ...several] = await Promise.all([run(folder, options), ...Array.from({ length: 3 }, () => run(folder, [...options, '--incremental']))]);
	check(`${project}, ${compiler}: three checks at once`, several.every((actual) => difference(expected, actual) === ''), several.map((actual) => difference(expected, actual)).join('\n'));
	const left = fs.readdirSync(at.path('node_modules/.runes')).filter((name) => name.endsWith('.tsbuildinfo'));
	// Projects with `composite` also have build information in a check without the option.
	if (project === 'app') check(`${project}, ${compiler}: nothing else stays in node_modules/.runes`, left.length === 0, left.join('\n'));
	fs.rmSync(folder, { recursive: true, force: true });
}

const random = (count) => {
	seed = (seed * 1103515245 + 12345) & 0x7fffffff;
	return Math.floor((seed / 0x80000000) * count);
};
const EDITS = {
	'without the file': () => undefined,
	'without a line': (text) => text.split('\n').filter((_, i, all) => i !== (seed % all.length)).join('\n'),
	'another name for an export': (text) => text.replace(/(export (?:type|interface|const|function|let) \w+)/, '$1X'),
	'another type': (text) => text.replace(/: string\b/, ': number'),
	'a prop that is required': (text) => text.replace('?:', ':'),
	'one more prop': (text) => text.replace(/(\n\s*)(\w+)\?: /, '$1more_$2?: string;$1$2?: '),
	'a statement': (text) => text.replace(/<script[^>]*>\n/, '$&\tconst unused: number = "";\n')
};

async function random_edits(folder) {
	const files = fs.readdirSync(path.join(folder, 'src'), { recursive: true }).filter((name) => /\.(svelte|ts)$/.test(name)).map((name) => path.join(folder, 'src', name));
	await run(folder, ['--incremental']);
	for (let i = 0; i < edits; i++) {
		const file = files[random(files.length)];
		const kind = Object.keys(EDITS)[random(Object.keys(EDITS).length)];
		const before = fs.readFileSync(file, 'utf8');
		const after = EDITS[kind](before);
		if (after === before) continue;
		try {
			if (after === undefined) fs.rmSync(file);
			else fs.writeFileSync(file, after);
			const expected = await run(folder, []);
			const actual = await run(folder, ['--incremental']);
			let detail = difference(expected, actual);
			// Some errors of TypeScript come and go in new checks as well.
			if (detail && difference(await run(folder, []), actual) === '') detail = '';
			check(`${path.relative(folder, file)}, ${kind}: ${expected.milliseconds} and ${actual.milliseconds} ms`, detail === '', detail);
		} finally {
			fs.writeFileSync(file, before);
		}
	}
}

if (args.length) await random_edits(path.resolve(args[0]));
else await Promise.all(Object.keys(STEPS).flatMap((project) => ['tsrs', 'typescript'].map((compiler) => steps(project, compiler))));
process.exit(failed ? 1 : 0);
