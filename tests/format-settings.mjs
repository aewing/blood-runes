// Gives small projects with all kinds of settings to Prettier and to `runes format`, and compares what they do.
// usage: npm ci --prefix tests/format --ignore-scripts && node tests/format-settings.mjs RUNES
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as prettier from './format/node_modules/prettier/index.mjs';
import * as svelte from './format/node_modules/prettier-plugin-svelte/plugin.js';

const runes = path.resolve(process.argv[2]);
const only = process.argv[3];

/** Every option changes something in here. */
const sample = `<style>
	a { color: 'red'; }
</style>
<script lang="ts">
	const a = { 'b': "c", d: [1, 2], 'e-f': (x) => x, };
	const g = {
		h: 1 };
	const long = [aaaaaaaaaaaaaaaaaaaaaaaaaaaa, bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb, ccccccccccccccccccc];
	const sum = aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa + bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb + ccccccccccccccccccc;
	function f(aaaaaaaaaaaaaaaaaaaaaaaaaaaa, bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb, ccccccccccccccccccc) {}
</script>
<A a={a} b="c" onclick={(event) => event.preventDefault()} class="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa">b<b> c </b></A>
<div>text that goes on and on, until it is longer than any line can be, so that it breaks somewhere</div><span> a </span>
`;

const json = (value) => JSON.stringify(value);
const file = 'src/lib/A.svelte';

/** Names, files, and what to expect where that isn't what Prettier does. */
const cases = [
	['nothing', {}],
	...Object.entries({
		printWidth: [40, 100, 1000], tabWidth: [4, 8], useTabs: [true], semi: [false], singleQuote: [true], quoteProps: ['consistent', 'preserve'], trailingComma: ['none', 'es5'], bracketSpacing: [false], bracketSameLine: [true], objectWrap: ['collapse'],
		arrowParens: ['avoid'], experimentalOperatorPosition: ['start'], singleAttributePerLine: [true], htmlWhitespaceSensitivity: ['ignore', 'strict'], requirePragma: [true], endOfLine: ['crlf', 'cr', 'auto'],
		svelteSortOrder: ['none', 'options-styles-scripts-markup'], svelteAllowShorthand: [false], svelteIndentScriptAndStyle: [false], unknownOption: [1], parser: ['svelte'],
	}).flatMap(([key, values]) => values.map((value) => [`${key}: ${value}`, { '.prettierrc': json({ [key]: value }) }])),
	['YAML', { '.prettierrc': '# ours\nprintWidth: 50 # narrow\nsemi: false\nsingleQuote: "true"\n'.replace('"true"', 'true') }],
	['YAML with lists', { '.prettierrc.yaml': '---\ntabWidth: 3\nplugins:\n  - prettier-plugin-svelte\noverrides:\n  - files: "*.svelte"\n    options:\n      printWidth: 60\n      parser: svelte\n  - files:\n    - \'src/**\'\n    - other\n    options: { semi: false, tabWidth: 5 }\n' }],
	['YAML over JSON lines', { '.prettierrc.yml': 'overrides: [\n  { files: ["*.svelte", b], # one\n    options: {useTabs: true} }\n]\nsemi: false\n' }],
	['JSON with tabs', { '.prettierrc': '{\n\t"useTabs": true,\n\t"overrides": [\n\t\t{ "files": "*.svelte", "options": { "singleQuote": true } }\n\t]\n}\n' }],
	['JSON5', { '.prettierrc.json5': "// ours\n{ semi: false, /* b */ 'printWidth': 60, }" }],
	['package.json', { 'package.json': json({ name: 'a', prettier: { semi: false } }) }],
	['package.json without settings', { 'package.json': json({ name: 'a' }), '.prettierrc.json': json({ tabWidth: 6 }) }],
	['package.json before .prettierrc', { 'package.json': json({ prettier: { semi: false } }), '.prettierrc': json({ tabWidth: 6 }) }],
	['.prettierrc before .prettierrc.json', { '.prettierrc.json': json({ semi: false }), '.prettierrc': json({ tabWidth: 6 }) }],
	['the closest config counts', { '.prettierrc': json({ semi: false }), 'src/.prettierrc': json({ tabWidth: 6 }) }],
	['a config of a package', { 'package.json': json({ prettier: '@a/config' }), 'node_modules/@a/config/package.json': json({ name: '@a/config', main: './index.json' }), 'node_modules/@a/config/index.json': json({ semi: false }) }, /./],
	['a config that is a program', { '.prettierrc.mjs': 'export default {}' }, /is a program/],
	['a package that is a program', { '.prettierrc': '"some-config"', 'node_modules/some-config/package.json': json({ main: 'index.js' }) }, /some-config, which is a program/],
	['TOML', { '.prettierrc.toml': 'semi = false' }, /is TOML/],
	['a plugin that changes components', { '.prettierrc': json({ plugins: ['prettier-plugin-svelte', 'prettier-plugin-tailwindcss'] }) }, /prettier-plugin-tailwindcss/],
	['a plugin that is a file', { '.prettierrc': json({ plugins: ['./mine.js'] }) }, /mine\.js/],
	['a value that is wrong', { '.prettierrc': json({ tabWidth: 'a' }) }, /tabWidth should be a whole number/],
	['a choice that is wrong', { '.prettierrc': json({ quoteProps: 'never' }) }, /quoteProps should be one of/],
	['a config with a mistake', { '.prettierrc': '{ "semi": false, "tabWidth" 3 }' }, /\.prettierrc:1: /],
	...[
		['*.svelte'], ['**/*.svelte'], ['src/*.svelte'], ['src/**/*.svelte'], ['src/**'], ['lib/*.svelte'], ['*.{svelte,ts}'], ['*.{js,ts}'], ['{src,lib}/**/A.*'], ['A.svelte'], ['./src/lib/A.svelte'], ['src/lib/?.svelte'], ['src/lib/[A-C].svelte'], ['src/lib/[!A-C].svelte'],
		['!*.ts'], ['!(B).svelte'], ['@(A|B).svelte'], ['+(A|B).svelte'], ['**/lib/**'], ['*'], ['**'], ['src'], ['*.ts', 'src/lib/*'],
	].map((files) => [`override for ${files}`, { '.prettierrc': json({ overrides: [{ files: files.length > 1 ? files : files[0], options: { semi: false } }] }) }]),
	['override with exclusions', { '.prettierrc': json({ overrides: [{ files: '*.svelte', excludeFiles: 'src/lib/**', options: { semi: false } }, { files: '**/*.svelte', excludeFiles: ['other'], options: { tabWidth: 6 } }] }) }],
	...Object.entries({
		'tabs': 'root = true\n[*]\nindent_style = tab\n',
		'spaces': '[*]\nindent_style = space\nindent_size = 4\nmax_line_length = 60\nend_of_line = crlf\n',
		'a size alone': '[*]\nindent_size = 4\n',
		'a tab width': '[*]\nindent_style=tab\ntab_width=8\nmax_line_length=70\n',
		'a size called tab': '[*]\nindent_size = tab\ntab_width = 3\n',
		'no limit': '[*]\nmax_line_length = off\n',
		'quotes': '[*]\nquote_type = single\n',
		'sections': '; ours\n[*.{js,svelte}]\nindent_size = 3\n[src/**.svelte]\nindent_size = 5\n[lib/*]\nindent_size = 6\n',
		'one name in braces': '[*.{svelte}]\nindent_size = 5\n',
		'a path': '[/src/lib/*]\nindent_size = 5\n',
		'no comments behind values': '[*]\nindent_size = 5 # five\n',
		'classes and groups': '[A.svelt[!a-d]]\nindent_size = 5\n[@(A|B).svelte]\nmax_line_length = 60\n[s**]\nquote_type = single\n',
		'unset': '[*]\nindent_style = unset\nindent_size = 5\n',
		'other files': '[*.md]\nindent_size = 5\n',
	}).map(([name, text]) => [`.editorconfig: ${name}`, { '.editorconfig': text }]),
	['.editorconfig further up', { '.editorconfig': '[*]\nindent_size = 5\nmax_line_length = 50\n', 'src/.editorconfig': '[*]\nindent_size = 3\n' }],
	['.editorconfig with root', { '.editorconfig': '[*]\nindent_size = 5\nmax_line_length = 50\n', 'src/.editorconfig': 'root = true\n[*]\nindent_size = 3\n' }],
	['.editorconfig and .prettierrc', { '.editorconfig': '[*]\nindent_size = 5\nmax_line_length = 50\n', '.prettierrc': json({ tabWidth: 3 }) }],
	...[
		'src', 'src/', '/src', '/lib', 'lib', 'lib/', '*.svelte', 'A.svelte', 'a.svelte', '/A.svelte', 'src/*.svelte', 'src/**/*.svelte', '**/lib', '**/A.svelte', 'src/lib/**', 'src/**', '*\n!src', '*.svelte\n!A.svelte', 'src/lib\n!src/lib/A.svelte', '# src\n\nother ', 'src/lib/A.svelte/', '[AB].svelte', 'src/li?', 'node_modules',
	].map((text) => [`.prettierignore: ${text.replaceAll('\n', ' ⏎ ')}`, { '.prettierignore': `${text}\n` }]),
	['.gitignore', { '.gitignore': 'lib\r\n' }],
	['lines that end in \\r\\n', { [file]: sample.replaceAll('\n', '\r\n') }],
	['lines that end in \\r\\n, kept', { [file]: sample.replaceAll('\n', '\r\n'), '.prettierrc': json({ endOfLine: 'auto' }) }],
	['.prettierignore with a byte order mark', { '.prettierignore': '\ufeffA.svelte\n' }],
	['a byte order mark', { [file]: `\ufeff${sample}` }],
	['a pragma that is there', { [file]: `<!-- @format -->\n${sample}`, '.prettierrc': json({ requirePragma: true }) }],
	['another pragma', { [file]: `<!-- @prettier -->\n${sample}`, '.prettierrc': json({ insertPragma: true }) }],
	['an ignored part', { [file]: `<!-- prettier-ignore -->\n<p   a = "b"  >c</p>\n${sample}` }],
];

/** What we do on purpose where Prettier fails, or changes a file again the next time. */
const differences = [
	['embeddedLanguageFormatting: off', { '.prettierrc': json({ embeddedLanguageFormatting: 'off' }) }, (text) => text.includes(`const a = { 'b': "c", d: [1, 2], 'e-f': (x) => x, };`)],
	['insertPragma', { '.prettierrc': json({ insertPragma: true }) }, (text) => /^<!-- @format -->\n<script lang="ts">[^]*<\/script>\n\n<A/.test(text)],
];

const home = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'runes-format-'));
let count = 0;
const failures = [];
try {
	for (const [name, files, refusal] of cases) {
		if (only && !name.includes(only)) continue;
		const folder = path.join(home, String(count++));
		const target = path.join(folder, file);
		for (const [place, text] of Object.entries({ '.git/HEAD': '', [file]: sample, ...files })) {
			fs.mkdirSync(path.dirname(path.join(folder, place)), { recursive: true });
			fs.writeFileSync(path.join(folder, place), text);
		}
		const source = fs.readFileSync(target, 'utf8');
		const input = ['format', '--stdin-filepath', file];
		const { status, stdout, stderr } = spawnSync(runes, input, { cwd: folder, input: source, encoding: 'utf8' });
		try {
			if (refusal && !refusal.test('.')) {
				assert.equal(status, 2, 'it should be refused');
				assert.match(stderr, refusal);
				assert.equal(spawnSync(runes, ['format', 'src'], { cwd: folder }).status, 2);
				assert.equal(fs.readFileSync(target, 'utf8'), source);
				continue;
			}
			const { ignored } = await prettier.getFileInfo(target, { ignorePath: ['.gitignore', '.prettierignore'].map((name) => path.join(folder, name)) });
			// Prettier's own function would run the program that a package can be.
			const { plugins, ...options } = refusal ? { semi: false } : ((await prettier.resolveConfig(target, { editorconfig: true, useCache: false })) ?? {});
			const expected = ignored ? source : await prettier.format(source, { ...options, parser: 'svelte', filepath: target, plugins: [svelte] });
			assert.equal(stderr, '');
			assert.equal(stdout, expected);
			// The same for a folder, first only looking.
			const check = spawnSync(runes, ['format', '--check', '.'], { cwd: folder, encoding: 'utf8' });
			assert.equal(check.status, ignored ? 0 : source === expected ? 0 : 1);
			spawnSync(runes, ['format', '.'], { cwd: folder });
			assert.equal(fs.readFileSync(target, 'utf8'), expected);
		} catch (error) {
			failures.push(name);
			console.log(`${name}: ${error.message.split('\n').slice(0, 24).join('\n')}\n`);
		}
	}
	for (const [name, files, isRight] of differences) {
		if (only && !name.includes(only)) continue;
		const folder = path.join(home, String(count++));
		fs.mkdirSync(folder);
		for (const [place, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, place), text);
		const run = (input) => spawnSync(runes, ['format', '--stdin-filepath', 'A.svelte'], { cwd: folder, input, encoding: 'utf8' }).stdout;
		const once = run(sample);
		if (isRight(once) && run(once) === once) continue;
		failures.push(name);
		console.log(`${name}: ${once}`);
	}
	if (!only) {
		// A file is replaced as a whole, but it stays executable, and a link stays one.
		count++;
		const folder = path.join(home, 'files');
		const real = path.join(folder, 'A.svelte');
		const link = path.join(folder, 'B.svelte');
		fs.mkdirSync(folder);
		fs.writeFileSync(real, sample, { mode: 0o755 });
		const windows = process.platform === 'win32';
		if (!windows) fs.symlinkSync('A.svelte', link);
		try {
			for (const name of windows ? ['A.svelte'] : ['A.svelte', 'B.svelte']) {
				fs.writeFileSync(real, sample);
				assert.equal(spawnSync(runes, ['format', name], { cwd: folder }).status, 0);
				assert.notEqual(fs.readFileSync(real, 'utf8'), sample);
			}
			if (!windows) {
				assert.equal(fs.statSync(real).mode & 0o777, 0o755);
				assert.ok(fs.lstatSync(link).isSymbolicLink());
			}
			assert.deepEqual(fs.readdirSync(folder), windows ? ['A.svelte'] : ['A.svelte', 'B.svelte']);
		} catch (error) {
			failures.push('files');
			console.log(`files: ${error.message}`);
		}
	}
} finally {
	fs.rmSync(home, { recursive: true });
}
console.log(`${count - failures.length} of ${count} as expected`);
process.exitCode = failures.length ? 1 : 0;
