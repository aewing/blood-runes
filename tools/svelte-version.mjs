// The version of Svelte that we port. `peerDependencies` in npm/package.json decides it, tools/setup.sh
// reads it there, and this keeps the places that need a copy the same.
// usage: node tools/svelte-version.mjs            fails if a place names another version
//        node tools/svelte-version.mjs VERSION    changes all of them
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(import.meta.url), '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const SOURCE = 'npm/package.json';
/** Files that must name the version, and where. */
const REQUIRED = {
	[SOURCE]: /("svelte": ")([^"]+)()/g,
	'npm/src/index.js': /(VERSION = ')([^']+)()/g,
	'pkg/transform/src/transform.blood': /(SVELTE_VERSION: str = ")([^"]+)()/g,
	'bench/package.json': /("svelte": ")([^"]+)()/g,
	'site/package.json': /("svelte": ")([^"]+)()/g
};
/** What npm wrote for the two folders with a lockfile. */
const LOCKED = {
	bench: (packages) => [packages[''].dependencies.svelte, packages['node_modules/svelte'].version],
	site: (packages) => [packages[''].devDependencies.svelte, packages['node_modules/svelte'].version, packages['../npm'].peerDependencies.svelte]
};
/** Any other text that names a version of Svelte: after `svelte@`, "Svelte" or "version". */
const MENTION = /((?:\bsvelte(?:\/compiler)?`?[@ ]v?|\bversion ))(5\.\d+\.\d+)(?![\w.-])()/gi;
/** Which version a measurement was made with stays as it is. */
const HISTORY = ['Svelte 5.61.1 compiling 400 real components'];

const version = JSON.parse(read(SOURCE)).peerDependencies.svelte;
const wanted = process.argv[2] ?? version;
if (!/^5\.\d+\.\d+$/.test(wanted)) {
	console.error(`not a stable version of Svelte 5: ${wanted}`);
	process.exit(1);
}

const texts = execFileSync('git', ['ls-files', '*.md', '*.sh', '*.js', '*.mjs', '*.ts', '*.svelte', '*.blood', '*.yml'], { cwd: root, encoding: 'utf8' })
	.split('\n')
	.filter((file) => file && !(file in REQUIRED) && fs.existsSync(path.join(root, file)));
const places = [...Object.entries(REQUIRED), ...texts.map((file) => [file, MENTION])];
const problems = [];

for (const [file, pattern] of places) {
	let found = 0;
	const text = read(file);
	const changed = text.replace(pattern, (all, before, named, after, at) => {
		found++;
		if (named === wanted || HISTORY.some((known) => text.startsWith(known, at))) return all;
		problems.push(`${file}:${text.slice(0, at).split('\n').length} has ${named}`);
		return before + wanted + after;
	});
	if (file in REQUIRED && found !== 1) {
		console.error(`${file} should name the version once, and does ${found} times`);
		process.exit(1);
	}
	if (process.argv[2] && changed !== text) fs.writeFileSync(path.join(root, file), changed);
}

if (process.argv[2]) {
	for (const line of problems) console.log(`${line}, now ${wanted}`);
	for (const folder of Object.keys(LOCKED)) {
		execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: path.join(root, folder), stdio: 'inherit' });
	}
	problems.length = 0;
}
for (const [folder, versions] of Object.entries(LOCKED)) {
	const file = `${folder}/package-lock.json`;
	for (const named of versions(JSON.parse(read(file)).packages)) if (named !== wanted) problems.push(`${file} has ${named}`);
}
if (problems.length) {
	console.error(`${SOURCE} says Svelte ${wanted}, but:\n${problems.join('\n')}`);
	process.exit(1);
}
console.log(`Svelte ${wanted} everywhere`);
