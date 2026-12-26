// Runs `suite.js` in VS Code, with the project in tests/check/blood.
// usage: npm test. Needs out/runes, and `npm ci --prefix tests/check --ignore-scripts`. VSCODE can name a program
// to use instead of downloading one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runTests } from '@vscode/test-electron';

const extension = path.dirname(import.meta.dirname);
const root = path.dirname(path.dirname(extension));
const user = fs.mkdtempSync(path.join(os.tmpdir(), 'runes-vscode-'));
fs.mkdirSync(path.join(user, 'User'));
let runes = path.join(root, 'out/runes');
if (process.platform === 'win32') {
	// As npm installs it.
	fs.writeFileSync(path.join(user, 'runes.cmd'), `@"${runes}.exe" %*\r\n`);
	runes = path.join(user, 'runes');
}
fs.writeFileSync(path.join(user, 'User/settings.json'), JSON.stringify({ 'runes.path': runes, 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'workbench.startupEditor': 'none', 'extensions.ignoreRecommendations': true, 'chat.disableAIFeatures': true, ...JSON.parse(process.env.VSCODE_SETTINGS ?? '{}') }));
try {
	await runTests({
		vscodeExecutablePath: process.env.VSCODE,
		extensionDevelopmentPath: extension,
		extensionTestsPath: path.join(import.meta.dirname, 'suite.js'),
		launchArgs: [path.join(root, process.env.PROJECT ?? 'tests/check/blood'), '--disable-workspace-trust', '--no-sandbox', '--disable-gpu', `--user-data-dir=${user}`, `--extensions-dir=${path.join(user, 'extensions')}`]
	});
} catch (error) {
	console.error(String(error));
	process.exitCode = 1;
} finally {
	// Windows keeps the folder for a moment after VS Code has closed. A program that stays behind keeps it for good.
	fs.rmSync(user, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
