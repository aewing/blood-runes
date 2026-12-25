// Server rendering and hydration, through Vite as in an app.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import * as compiler from 'blood-runes';
import { chromium } from 'playwright';
import { build, createServer } from 'vite';

const root = import.meta.dirname;
let browser;

before(async () => void (browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined })));
after(() => browser?.close());

const entry = `
	import { render as svelte_render } from 'svelte/server';
	import Page from ${JSON.stringify(join(root, 'src/Page.svelte'))};
	export const render = (props) => svelte_render(Page, { props });
`;

test('server rendering without the package, and hydration', async () => {
	const out = await mkdtemp(join(tmpdir(), 'blood-runes-'));
	try {
		await build({
			root,
			build: { ssr: true, outDir: out, emptyOutDir: true, rollupOptions: { input: 'virtual:entry', output: { entryFileNames: 'entry.mjs' } } },
			ssr: { noExternal: true },
			plugins: [{ name: 'entry', resolveId: (id) => (id === 'virtual:entry' ? id : undefined), load: (id) => (id === 'virtual:entry' ? entry : undefined) }]
		});
		const code = await readFile(join(out, 'entry.mjs'), 'utf8');
		// a server that only has what the app needs to run doesn't have it
		assert.doesNotMatch(code, /from ['"]blood-runes/);
		const { render } = await import(pathToFileURL(join(out, 'entry.mjs')));
		const { body, head } = render({ title: 'Hello' });
		const plain = body.replace(/<!--.*?-->/g, '');
		assert.match(plain, /<h1 class="svelte-\w+">Hello<\/h1>/);
		assert.match(plain, /<li>0: one &amp; &lt;two> <button>x<\/button><\/li><li>1: three/);
		assert.match(plain, /<p id="open">open<\/p>/);
		assert.match(plain, /value="one &amp; &lt;two>"/);
		assert.match(plain, /0 doubled is 0/);
		assert.throws(() => render({}).body, /Page\.svelte expected the prop `title` to be str/);
		// nothing stays behind
		for (let i = 0; i < 2000; i++) assert.ok(render({ title: 'x'.repeat(1000) }).body);

		const server = await createServer({ root, server: { port: 0 } });
		await server.listen();
		try {
			const page = await browser.newPage();
	page.setDefaultTimeout(10_000);
			const problems = [];
			page.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(message.text()));
			page.on('pageerror', (error) => problems.push(error.message));
			await page.goto(server.resolvedUrls.local[0]);
			await page.waitForSelector('[data-ready]', { state: 'attached' });
			await page.evaluate(
				async ([body, head]) => {
					document.head.insertAdjacentHTML('beforeend', head);
					document.body.innerHTML = body;
					window.kept = [...document.querySelectorAll('li, h1, input, button')];
					await window.hydrate_page();
				},
				[body, head]
			);
			await page.locator('li button').first().click();
			assert.deepEqual(await page.locator('li').allInnerTexts(), ['0: three x']);
			assert.equal(await page.evaluate(() => window.kept.filter((node) => node.isConnected).length), 5);
			await page.getByText('0 doubled').click();
			assert.equal(await page.getByText('1 doubled is 2').count(), 1);
			assert.deepEqual(problems, []);
		} finally {
			await server.close();
		}
	} finally {
		await rm(out, { recursive: true, force: true });
	}
});

test('without the plugin', async () => {
	const vite = await import('vite');
	const { svelte } = await import('@sveltejs/vite-plugin-svelte');
	await assert.rejects(
		vite.build({ root, configFile: false, logLevel: 'silent', build: { write: false }, plugins: [svelte({ compiler, configFile: false })] }),
		/blood-runes:/
	);
});
