#!/usr/bin/env node
// Starts the native program, which is in a package of its own for each platform.
'use strict';
const fs = require('node:fs');

const platform = `${process.platform}-${process.arch}`;
const name = `@blood-runes/cli-${platform}`;
/** What starts programs that need glibc. Without it the system only says that the program doesn't exist. */
const LOADERS = { 'linux-x64': '/lib64/ld-linux-x86-64.so.2', 'linux-arm64': '/lib/ld-linux-aarch64.so.1' };

function fail(message) {
	console.error(`runes: ${message}`);
	process.exit(1);
}

function find() {
	const packages = Object.keys(require('../package.json').optionalDependencies ?? {});
	if (!packages.includes(name)) {
		fail(`there is no build for ${platform}, only for ${packages.map((other) => other.replace('@blood-runes/cli-', '')).join(', ')}.`);
	}
	if (LOADERS[platform] && !fs.existsSync(LOADERS[platform])) fail('this needs a Linux with glibc 2.28 or newer, so not Alpine.');
	try {
		return require.resolve(`${name}/runes${process.platform === 'win32' ? '.exe' : ''}`);
	} catch {
		fail(`the package ${name} is missing. Install again without \`--omit=optional\`, and on this kind of machine if node_modules comes from another one.`);
	}
}

const file = find();
const args = process.argv.slice(2);

function can_start() {
	try {
		fs.accessSync(file, fs.constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

// Node aborts if the program can't be started, instead of saying why.
if (process.platform !== 'win32' && process.execve && can_start()) {
	// The program takes the place of Node, so signals and the exit code need no help. Node would warn that
	// this function is new.
	process.emitWarning = () => {};
	process.execve(file, [file, ...args], process.env);
}

function start() {
	try {
		return require('node:child_process').spawn(file, args, { stdio: 'inherit' });
	} catch (error) {
		// Windows can say at once that it won't start a file.
		fail(`${file} can't be started: ${error.message}`);
	}
}

const child = start();
// It decides what a signal means. One from the keyboard reaches it without us.
process.on('SIGINT', () => {});
for (const signal of ['SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('error', (error) => fail(`${file} can't be started: ${error.message}`));
child.on('exit', (code, signal) => {
	if (!signal) process.exit(code);
	process.removeAllListeners(signal);
	process.kill(process.pid, signal);
});
