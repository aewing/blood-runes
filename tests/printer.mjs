// Compares our JavaScript parser and printer with acorn and esrap, as Svelte uses them.
// usage: node tests/printer.mjs SVELTE_PACKAGE (DIR | FILE | @LIST)... [--show N]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runPhase } from './phase.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const at = args.indexOf('--show');
const show = at < 0 ? 1 : Number(args.splice(at, 2)[1]);
const [svelte, ...dirs] = args;
const require = createRequire(path.join(fs.realpathSync(svelte), 'package.json'));
const load = (name) => import(pathToFileURL(require.resolve(name)));
const acorn = await load('acorn');
const { print } = await load('esrap');
const ts = (await load('esrap/languages/ts')).default;

function* walk(dir) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const file = path.join(dir, entry.name);
		if (entry.isDirectory()) yield* walk(file);
		else if (/\.m?js$/.test(entry.name)) yield file;
	}
}

function expected(source) {
	const comments = [];
	const ast = acorn.parse(source, {
		sourceType: 'module',
		ecmaVersion: 16,
		locations: true,
		onComment(block, value, start, end, from, to) {
			if (block && value.includes('\n')) {
				let a = start;
				while (a > 0 && source[a - 1] !== '\n') a -= 1;
				let b = a;
				while (/[ \t]/.test(source[b])) b += 1;
				value = value.replace(new RegExp(`^${source.slice(a, b)}`, 'gm'), '');
			}
			comments.push({ type: block ? 'Block' : 'Line', value, start, end, loc: { start: from, end: to } });
		}
	});
	return print(ast, ts({ comments })).code;
}

const out = path.join(root, 'out/printer');
const files = dirs.flatMap((dir) => (dir.startsWith('@') ? fs.readFileSync(dir.slice(1), 'utf8').trim().split('\n') : [dir])).flatMap((dir) => (fs.statSync(dir).isDirectory() ? [...walk(path.resolve(dir))] : [path.resolve(dir)]));
await runPhase('print', files, out);

const counts = { same: 0, different: 0, 'both reject': 0, 'only we reject': 0, 'only acorn rejects': 0 };
let shown = 0;
files.forEach((file, i) => {
	const source = fs.readFileSync(file, 'utf8');
	const ours = fs.existsSync(path.join(out, `${i}`)) ? fs.readFileSync(path.join(out, `${i}`), 'utf8') : null;
	let theirs = null;
	try {
		theirs = expected(source);
	} catch {}
	const result =
		ours === null
			? theirs === null ? 'both reject' : 'only we reject'
			: theirs === null ? 'only acorn rejects' : ours === theirs ? 'same' : 'different';
	counts[result] += 1;
	if (result === 'same' || result === 'both reject' || shown >= show) return;
	shown += 1;
	console.log(`${result}: ${file}`);
	if (result === 'only we reject') console.log(fs.readFileSync(path.join(out, `${i}.error`), 'utf8'));
	if (result !== 'different') return;
	const a = ours.split('\n');
	const b = theirs.split('\n');
	const line = b.findIndex((text, n) => text !== a[n]);
	const from = Math.max(0, line - 3);
	console.log(`  line ${line + 1}\n  ours:\n${a.slice(from, line + 4).join('\n')}\n  esrap:\n${b.slice(from, line + 4).join('\n')}`);
});
console.log(counts);
process.exitCode = counts.same + counts['both reject'] === files.length ? 0 : 1;
