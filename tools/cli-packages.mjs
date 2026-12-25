// Packs the npm packages of the `runes` command: @blood-runes/cli, which starts it, and one for each
// platform with the program. They get the version of npm/package.json.
// usage: node tools/cli-packages.mjs OUT                      @blood-runes/cli
//        node tools/cli-packages.mjs OUT PLATFORM PROGRAM     the package of a platform
//        node tools/cli-packages.mjs OUT --placeholders       all of them without content, to claim their names on npm
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(import.meta.url), '../..');
/** Named as Node names them. */
const PLATFORMS = {
	'linux-x64': { os: ['linux'], cpu: ['x64'], libc: ['glibc'] },
	'linux-arm64': { os: ['linux'], cpu: ['arm64'], libc: ['glibc'] },
	'darwin-arm64': { os: ['darwin'], cpu: ['arm64'] }
};

const [out, platform, program] = process.argv.slice(2);
const is_known = platform === undefined || platform === '--placeholders' || (platform in PLATFORMS && program);
if (!out || !is_known) {
	console.error(`usage: node tools/cli-packages.mjs OUT [--placeholders | PLATFORM PROGRAM]\nplatforms: ${Object.keys(PLATFORMS).join(', ')}`);
	process.exit(1);
}
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const { version } = read('npm/package.json');
const main = read('npm/cli/package.json');
const { homepage, bugs, license, repository, publishConfig } = main;
const name_for = (platform) => `${main.name}-${platform}`;

function pack(manifest, files) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'runes-pack-'));
	for (const [name, from] of Object.entries(files)) fs.cpSync(path.resolve(root, from), path.join(folder, name), { recursive: true });
	fs.writeFileSync(path.join(folder, 'package.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
	fs.mkdirSync(out, { recursive: true });
	const name = execFileSync('npm', ['pack', '--silent', '--pack-destination', path.resolve(out)], { cwd: folder, encoding: 'utf8' }).trim();
	fs.rmSync(folder, { recursive: true });
	console.log(path.join(out, name));
}

const NOTICES = { LICENSE: 'LICENSE', 'THIRD_PARTY_NOTICES.md': 'THIRD_PARTY_NOTICES.md' };

if (platform === '--placeholders') {
	const description = 'Has nothing yet. The first release is on its way';
	for (const name of [main.name, ...Object.keys(PLATFORMS).map(name_for)]) {
		pack({ name, version: '0.0.0', description, homepage, bugs, license, repository, publishConfig }, { LICENSE: 'LICENSE' });
	}
} else if (platform) {
	const manifest = {
		name: name_for(platform),
		version,
		description: `The program of ${main.name} for ${platform}`,
		homepage,
		bugs,
		license,
		repository,
		...PLATFORMS[platform],
		files: ['runes', 'THIRD_PARTY_NOTICES.md'],
		// Yarn would keep it in an archive, and nothing can start it there.
		preferUnplugged: true,
		publishConfig
	};
	pack(manifest, { ...NOTICES, runes: path.resolve(program) });
} else {
	const optionalDependencies = Object.fromEntries(Object.keys(PLATFORMS).map((platform) => [name_for(platform), version]));
	const { name, ...rest } = main;
	pack({ name, version, ...rest, files: [...main.files, 'THIRD_PARTY_NOTICES.md'], optionalDependencies }, { ...NOTICES, bin: 'npm/cli/bin', 'README.md': 'npm/cli/README.md' });
}
