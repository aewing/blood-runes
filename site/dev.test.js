// The development server of SvelteKit with components in Blood: the first page from the server, hydration,
// and hot reload. In a file of its own, because a build in the same process turns hot reload off.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const example = join(import.meta.dirname, '../docs/examples/Counter.svelte');
const source = await readFile(example, 'utf8');
let server, browser;

before(async () => {
	server = await createServer({ root: import.meta.dirname, server: { port: 0 }, logLevel: 'error' });
	await server.listen();
	browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
});

after(async () => {
	await writeFile(example, source);
	await browser?.close();
	await server?.close();
});

test('a component with Blood is rendered, hydrated and replaced', async () => {
	const address = `http://localhost:${server.httpServer.address().port}/docs/blood-components/`;
	// The first build compiles Blood's standard library too.
	const answer = await fetch(address);
	assert.equal(answer.status, 200);
	assert.match((await answer.text()).replace(/<!--.*?-->/g, ''), /0 doubled is 0/);

	const page = await browser.newPage();
	page.setDefaultTimeout(60_000);
	const problems = [];
	page.on('pageerror', (error) => problems.push(error.message));
	// Vite can find more packages to bundle on a first visit, and then loads the page again
	do {
		await page.goto(address, { waitUntil: 'networkidle', timeout: 120_000 });
		await page.evaluate(() => (window.same_page = true));
		await page.waitForTimeout(2000);
	} while (!(await page.evaluate(() => window.same_page)));
	problems.length = 0;

	await page.getByText('0 doubled is 0').click();
	await page.getByText('1 doubled is 2').waitFor();
	await writeFile(example, source.replace('count * 2', 'count * 3'));
	await page.getByText('0 doubled is 0').click();
	await page.getByText('1 doubled is 3').waitFor();
	assert.equal(await page.evaluate(() => window.same_page), true);
	assert.deepEqual(problems, []);
});
