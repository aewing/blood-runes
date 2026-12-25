// Makes a file that VS Code can install, with the version of the npm package and the licences of what is in it.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const here = import.meta.dirname;

const { metafile } = buildSync({ entryPoints: [path.join(here, 'src/extension.js')], absWorkingDir: here, bundle: true, platform: 'node', external: ['vscode'], mainFields: ['module', 'main'], metafile: true, write: false });
const packages = [...new Set(Object.keys(metafile.inputs).map((file) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(file)?.[1]).filter(Boolean))].sort();
const notices = packages.map((folder) => {
	const file = fs.readdirSync(path.join(here, folder)).find((name) => /^licen[cs]e/i.test(name));
	if (!file) throw new Error(`${folder} has no licence`);
	return `## ${folder.replace(/^.*node_modules\//, '')}\n\n${fs.readFileSync(path.join(here, folder, file), 'utf8').trim()}\n`;
});
// The grammar of Blood has its own part in the notices of the repository.
const own = fs.readFileSync(path.join(here, '../../THIRD_PARTY_NOTICES.md'), 'utf8');
const grammar = own.slice(own.lastIndexOf('\n## ', own.indexOf('blood.tmLanguage.json')) + 1);
const next = grammar.indexOf('\n## ', 4);
fs.writeFileSync(path.join(here, 'THIRD_PARTY_NOTICES.md'), `# Third-party notices\n\n${[next < 0 ? grammar : grammar.slice(0, next + 1), ...notices].join('\n')}`);

const { version } = require('../../npm/package.json');
const vsce = path.join(path.dirname(require.resolve('@vscode/vsce/package.json')), 'vsce');
const { status } = spawnSync(process.execPath, [vsce, 'package', version, '--no-dependencies', '--no-git-tag-version', '--no-update-package-json', '--out', `blood-runes-${version}.vsix`], { cwd: here, stdio: 'inherit' });
process.exit(status ?? 1);
