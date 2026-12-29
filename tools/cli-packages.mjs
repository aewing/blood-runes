// Packs the npm packages of the `runes` command: @blood-runes/cli, which starts it, and one for each
// platform with the program. They get the version of npm/package.json.
// usage: node tools/cli-packages.mjs OUT                      @blood-runes/cli
//        node tools/cli-packages.mjs OUT --known              the same, without platforms whose names npm doesn't have yet
//        node tools/cli-packages.mjs OUT PLATFORM PROGRAM     the package of a platform. For Linux it has two programs:
//                                                             the second is the static one with musl
//        node tools/cli-packages.mjs OUT --placeholders       all of them without content, to claim their names on npm
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(import.meta.url), '../..');
/** Named as Node names them. */
const PLATFORMS = {
	'linux-x64': { os: ['linux'], cpu: ['x64'] },
	'linux-arm64': { os: ['linux'], cpu: ['arm64'] },
	'darwin-arm64': { os: ['darwin'], cpu: ['arm64'] },
	'darwin-x64': { os: ['darwin'], cpu: ['x64'] },
	'win32-x64': { os: ['win32'], cpu: ['x64'] }
};

const [out, platform, program, static_program] = process.argv.slice(2);
const is_known = platform === undefined || platform === '--known' || platform === '--placeholders' || (platform in PLATFORMS && program && platform.startsWith('linux') === Boolean(static_program));
if (!out || !is_known) {
	console.error(`usage: node tools/cli-packages.mjs OUT [--known | --placeholders | PLATFORM PROGRAM [STATIC_PROGRAM]]\nplatforms: ${Object.keys(PLATFORMS).join(', ')}`);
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
	// On Windows npm is a script, which only a shell can start.
	const name = execFileSync(`npm pack --silent --pack-destination "${path.resolve(out)}"`, { cwd: folder, encoding: 'utf8', shell: true }).trim();
	fs.rmSync(folder, { recursive: true });
	console.log(path.join(out, name));
}

/** Whether npm has a package. One that it lacks would keep Yarn 1 from installing anything. */
async function is_on_npm(name) {
	const { status } = await fetch(`https://registry.npmjs.org/${name}`);
	if (status !== 200 && status !== 404) throw new Error(`npm answered ${status} for ${name}`);
	if (status === 404) console.error(`::warning::npm has no ${name} yet, so ${main.name} is packed without it. CONTRIBUTING.md says how to add it`);
	return status === 200;
}

const NOTICES = { LICENSE: 'LICENSE', 'THIRD_PARTY_NOTICES.md': 'THIRD_PARTY_NOTICES.md' };

if (platform === '--placeholders') {
	const description = 'Has nothing yet. The first release is on its way';
	for (const name of [main.name, ...Object.keys(PLATFORMS).map(name_for)]) {
		pack({ name, version: '0.0.0', description, homepage, bugs, license, repository, publishConfig }, { LICENSE: 'LICENSE' });
	}
} else if (platform in PLATFORMS) {
	const programs = { [platform.startsWith('win32') ? 'runes.exe' : 'runes']: path.resolve(program) };
	if (static_program) programs['runes-musl'] = path.resolve(static_program);
	const manifest = {
		name: name_for(platform),
		version,
		description: `The program of ${main.name} for ${platform}`,
		homepage,
		bugs,
		license,
		repository,
		...PLATFORMS[platform],
		files: [...Object.keys(programs), 'THIRD_PARTY_NOTICES.md'],
		// Yarn would keep it in an archive, and nothing can start it there.
		preferUnplugged: true,
		publishConfig
	};
	pack(manifest, { ...NOTICES, ...programs });
} else {
	const names = [];
	for (const name of Object.keys(PLATFORMS).map(name_for)) if (platform !== '--known' || (await is_on_npm(name))) names.push(name);
	const optionalDependencies = Object.fromEntries(names.map((name) => [name, version]));
	const { name, ...rest } = main;
	pack({ name, version, ...rest, files: [...main.files, 'THIRD_PARTY_NOTICES.md'], optionalDependencies }, { ...NOTICES, bin: 'npm/cli/bin', 'README.md': 'npm/cli/README.md' });
}
