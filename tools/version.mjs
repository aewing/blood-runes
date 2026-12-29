// The version of our own packages. npm/package.json decides it, and this keeps the places that need a copy the same.
// usage: node tools/version.mjs            fails if a place has another version, or CHANGELOG.md doesn't have it
//        node tools/version.mjs VERSION    changes all of them, except CHANGELOG.md
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(import.meta.url), '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const SOURCE = 'npm/package.json';
/** The files that name the version, and what is in front of it. */
const PLACES = {
	[SOURCE]: /^(\t"version": ")([^"]+)/m,
	'pkg/cli/src/arguments.blood': /(@cli\.Command\(name: "runes", version: ")([^"]+)/,
	'site/package-lock.json': /("\.\.\/npm": \{\s+"name": "blood-runes",\s+"version": ")([^"]+)/,
	'tests/blood/package-lock.json': /("\.\.\/\.\.\/npm": \{\s+"name": "blood-runes",\s+"version": ")([^"]+)/,
	'DESIGN.md': /(^This is version )(\d+\.\d+\.\d+)/m
};
const manifests = execFileSync('git', ['ls-files', 'pkg/*/package.blood'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
for (const file of manifests) PLACES[file] = /(^ {4}version: ")([^"]+)/m;

const wanted = process.argv[2] ?? JSON.parse(read(SOURCE)).version;
if (!/^\d+\.\d+\.\d+$/.test(wanted)) {
	console.error(`not a version: ${wanted}`);
	process.exit(1);
}

const wrong = [];
for (const [file, place] of Object.entries(PLACES)) {
	const text = read(file);
	const found = place.exec(text)?.[2];
	if (found === wanted) continue;
	if (process.argv[2] && found) fs.writeFileSync(path.join(root, file), text.replace(place, `$1${wanted}`));
	else wrong.push(`${file} has ${found ?? 'no version'}`);
}
// `runes lsp` holds a copy of pkg/bridge
if (process.argv[2]) execFileSync(process.execPath, [path.join(root, 'tools/bridge.mjs')], { stdio: 'inherit' });
if (!read('CHANGELOG.md').split('\n').includes(`## ${wanted}`)) wrong.push(`CHANGELOG.md has no "## ${wanted}"`);
if (wrong.length > 0) {
	console.error(`The version is ${wanted}, but\n  ${wrong.join('\n  ')}`);
	process.exit(1);
}
