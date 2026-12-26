// The development server: hot reload, and errors at their place. In a file of its own, because a build
// in the same process turns hot reload off.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import * as compiler from 'blood-runes';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { BLOOD_VERSION } from '../../npm/src/programs.js';

const root = import.meta.dirname;
let browser;

before(async () => void (browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined })));
after(() => browser?.close());

/** Runs `job` with a development server that has components of its own. */
async function develop(files, job, options = {}) {
	const folder = await mkdtemp(join(root, 'dev-'));
	const write = async (name, text) => writeFile(join(folder, name), text);
	for (const name in files) await write(name, files[name]);
	const { svelte } = await import('@sveltejs/vite-plugin-svelte');
	const { blood } = await import('blood-runes/vite');
	await write('index.html', '<!doctype html><link rel="icon" href="data:," /><body><script type="module">import { mount } from "svelte"; import App from "./App.svelte"; mount(App, { target: document.body });</script></body>');
	const messages = [];
	const customLogger = { info: (text) => messages.push(text), warn: (text) => messages.push(text), warnOnce: (text) => messages.push(text), error: (text) => messages.push(text), clearScreen() {}, hasErrorLogged: () => false, hasWarned: false };
	const server = await createServer({ root: folder, configFile: false, cacheDir: join(folder, '.vite'), customLogger, server: { port: 0, fs: { allow: [join(root, '../..')] } }, plugins: [blood(options), svelte({ compiler, configFile: false })] });
	await server.listen();
	const page = await browser.newPage();
	page.setDefaultTimeout(10_000);
	try {
		await job({ page, messages, write, url: server.resolvedUrls.local[0] });
	} finally {
		await page.close();
		await server.close();
		await rm(folder, { recursive: true, force: true });
	}
}

/** The text of Vite's error message, which is in a shadow tree. */
const overlay = (page) => page.locator('vite-error-overlay').evaluate((node) => node.shadowRoot.querySelector('.window').innerText);

const counter = await readFile(join(root, 'src/Counter.svelte'), 'utf8');

test('hot reload, and errors at their place', () => develop({ 'App.svelte': counter }, async (dev) => {
	const { page } = dev;
	// The first build with a toolchain compiles Blood's standard library too.
	await page.goto(dev.url, { timeout: 90_000 });
	await page.getByText('0 doubled is 0').click();
	await page.getByText('1 doubled is 2').waitFor();
	await page.evaluate(() => (window.same_page = true));

	await dev.write('App.svelte', counter.replace('count * 2', 'count * 3'));
	await page.getByText('0 doubled is 0').click();
	await page.getByText('1 doubled is 3').waitFor();
	assert.equal(await page.evaluate(() => window.same_page), true, dev.messages.join('\n'));

	// a type error in the script, which only Blood finds
	await dev.write('App.svelte', counter.replace('count * 2', '"two"'));
	await page.locator('vite-error-overlay').waitFor();
	const shown = await overlay(page);
	assert.match(shown, /type_mismatch: expected `i64`, found `str`/);
	assert.match(shown, /App\.svelte:3:28/);
	assert.match(shown, /3 \| {4}let double: i64 = \$derived\("two"\)\n +\| +\^/);

	// and one in the template
	await dev.write('App.svelte', counter.replace('{double}', '{double.nothing()}'));
	await page.locator('vite-error-overlay').getByText(/App\.svelte:8:\d+/).first().waitFor();
	assert.match(await overlay(page), /no method `\.nothing`/);

	await dev.write('App.svelte', counter);
	await page.getByText('0 doubled is 0').waitFor();
}));

test('no toolchain', async () => {
	// The last three are where Windows has the home folder and programs.
	const { PATH, HOME, BLOOD_CC, USERPROFILE, LOCALAPPDATA, ProgramFiles } = process.env;
	const usual = Object.fromEntries(Object.entries({ PATH, HOME, USERPROFILE, LOCALAPPDATA, ProgramFiles }).filter(([, value]) => value));
	delete process.env.BLOOD_CC;
	for (const name in usual) process.env[name] = '/nowhere';
	try {
		await develop({ 'App.svelte': counter }, async ({ page, url }) => {
			await page.goto(url);
			await page.locator('vite-error-overlay').waitFor();
			assert.match(await overlay(page), new RegExp(`need Blood ${BLOOD_VERSION.replaceAll('.', '\\.')}, and there is no \`blood\` on the PATH or in ~/\\.blood`));
		});
	} finally {
		Object.assign(process.env, { ...usual, ...(BLOOD_CC && { BLOOD_CC }) });
	}
});
