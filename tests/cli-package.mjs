// Installs the npm packages of the `runes` command from files, and compares `npx runes` with the program
// itself: output, exit codes, and what signals do.
// usage: node tests/cli-package.mjs FOLDER    with the packages from tools/cli-packages.mjs
// Needs `npm ci --prefix tests/check --ignore-scripts`.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { descendants, isWindows, left_of, press_ctrl_c } from './processes.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const from = path.resolve(process.argv[2]);
const platform = `${process.platform}-${process.arch}`;
const packages = fs.readdirSync(from).filter((name) => /^blood-runes-cli-\d/.test(name) || name.startsWith(`blood-runes-cli-${platform}-`));
if (packages.length !== 2) throw new Error(`${from} should have two packages for ${platform}, and has ${packages.join(', ') || 'none'}`);

const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'runes-cli-')));
const { CLAUDECODE, FORCE_COLOR, NO_COLOR, CI, ...env } = process.env;
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
let failed = false;
function check(name, is_right, detail = '') {
	console.log(`${is_right ? 'right' : 'WRONG'}: ${name}`);
	if (is_right) return;
	failed = true;
	console.log(detail);
}

// A project of its own, with the packages that the check needs from tests/check.
fs.cpSync(path.join(root, 'tests/check/app'), folder, { recursive: true });
fs.writeFileSync(path.join(folder, 'package.json'), '{ "private": true, "type": "module" }\n');
// On Windows npm and npx are scripts, which only a shell can start.
const files = packages.map((name) => `"${path.join(from, name)}"`).join(' ');
const install = spawnSync(`npm install --save-dev --ignore-scripts --no-audit --no-fund ${files}`, { cwd: folder, encoding: 'utf8', shell: true });
check('installs without scripts', install.status === 0, install.stderr);
fs.cpSync(path.join(root, 'tests/check/node_modules'), path.join(folder, 'node_modules'), { recursive: true, verbatimSymlinks: true, filter: (file) => path.basename(file) !== '.package-lock.json' });

const programs = path.join(folder, `node_modules/@blood-runes/cli-${platform}`);
const program = path.join(programs, file_for_here());
const launcher = path.join(folder, 'node_modules/@blood-runes/cli/bin/runes.js');
const run = (command, args, more = {}) => spawnSync(command, args, { cwd: folder, env, encoding: 'utf8', ...more });
const launch = (args, more) => run(process.execPath, [launcher, ...args], more);
const lines = (text) => text.replace(/^\d+ /gm, '').trim().split('\n').sort().join('\n');

/** For Linux there are two. The other one is made useless, so that it shows if it is taken. */
function file_for_here() {
	if (process.platform !== 'linux') return isWindows ? 'runes.exe' : 'runes';
	const [, minor = 0] = /^2\.(\d+)/.exec(process.report.getReport().header.glibcVersionRuntime ?? '') ?? [];
	const [file, other] = minor >= 28 ? ['runes', 'runes-musl'] : ['runes-musl', 'runes'];
	fs.writeFileSync(path.join(programs, other), '#!/bin/sh\necho the wrong program\n');
	return file;
}

// Older versions of Node can't replace themselves by a program.
const old_node = path.join(folder, 'old-node.cjs');
fs.writeFileSync(old_node, 'process.execve = undefined;\n');
const NODES = { [`Node ${process.versions.node}`]: env, 'without execve': { ...env, NODE_OPTIONS: `--require ${old_node}` } };

const version = JSON.parse(fs.readFileSync(path.join(root, 'npm/package.json'), 'utf8')).version;
const npx = run('npx --no-install runes --version', [], { shell: true });
check('npx runes --version', npx.stdout.trimEnd() === version && npx.stderr === '' && npx.status === 0, JSON.stringify(npx));

// `tsrs` needs glibc 2.29, and the builds for Linux are on a system with 2.28.
const options = ['check', '--output', 'machine', '--typescript', 'typescript'];
const expected = run(program, options);
check('the program finds problems', expected.status === 1 && expected.stdout.includes(' ERROR '), expected.stdout + expected.stderr);
for (const [name, env] of Object.entries(NODES)) {
	const actual = launch(options, { env });
	check(`${name}: runes check`, lines(actual.stdout) === lines(expected.stdout) && actual.stderr === expected.stderr && actual.status === 1, `${actual.status}\n${actual.stdout}${actual.stderr}`);
	check(`${name}: exit code for wrong arguments`, launch(['check', '--no-such-option'], { env }).status === 2);

	// Windows has no signals. There Node ends the program at once when it is asked for SIGTERM.
	for (const [signal, code] of isWindows ? [['SIGTERM', 'SIGTERM'], ['Ctrl+C', 130]] : [['SIGTERM', 143], ['SIGHUP', 129]]) {
		const child = spawn(process.execPath, [launcher, ...options, '--watch'], { cwd: folder, env, windowsHide: true });
		let text = '';
		child.stdout.setEncoding('utf8').on('data', (part) => (text += part));
		const closed = new Promise((resolve) => child.on('exit', (code, signal) => resolve(code ?? signal)));
		for (let i = 0; i < 300 && !text.includes('COMPLETED'); i++) await sleep(100);
		const below = await descendants(child.pid);
		check(`${name}: --watch is at work`, below.length >= 2, below.map(({ line }) => line).join('\n'));
		if (signal === 'Ctrl+C') await press_ctrl_c(child);
		else child.kill(signal);
		const status = await Promise.race([closed, sleep(5000).then(() => 'still running')]);
		check(`${name}: --watch ends with ${signal}`, text.includes('COMPLETED') && status === code, `${status}\n${text}`);
		await sleep(200);
		const left = await left_of(below);
		check(`${name}: nothing stays behind`, left.length === 0, left.join('\n'));
	}
	const pipe = run('sh', ['-c', `"${process.execPath}" "${launcher}" ${options.join(' ')} | head -n 1`], { env, timeout: 30000 });
	check(`${name}: a reader that stops early`, pipe.status === 0, `${pipe.signal} ${pipe.stderr}`);
}

if (isWindows) fs.writeFileSync(program, 'no program');
else fs.chmodSync(program, 0o644);
const locked = launch(['--version']);
check('says why the program does not start', locked.status === 1 && locked.stderr.includes("can't be started"), locked.stderr);

fs.rmSync(path.dirname(program), { recursive: true });
const missing = launch(['--version']);
check('says which package is missing', missing.status === 1 && missing.stderr.includes(`@blood-runes/cli-${platform} is missing`), missing.stderr);

fs.rmSync(folder, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
