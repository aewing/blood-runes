// Opens the built site in a browser: every page and link, and the playground, which compiles in the page.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

let server, browser, page, start;
const problems = [];

before(async () => {
	server = await preview({ preview: { port: 0 }, logLevel: 'error' });
	start = `http://localhost:${server.httpServer.address().port}${process.env.BASE_PATH ?? ''}/`;
	browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
	page = await browser.newPage();
	page.on('pageerror', (error) => problems.push(`${page.url()}: ${error}`));
	page.on('console', (message) => message.type() === 'error' && problems.push(`${page.url()}: ${message.text()}`));
	page.on('response', (response) => response.status() >= 400 && problems.push(`${response.status()} ${response.url()}`));
});

after(async () => {
	await browser.close();
	await server.close();
});

test('every link goes somewhere', async () => {
	const seen = new Set();
	const open = [start];
	while (open.length) {
		const url = open.pop();
		if (seen.has(url)) continue;
		seen.add(url);
		await page.goto(url, { waitUntil: 'networkidle' });
		assert.equal(await page.locator('h1').count(), 1, url);
		for (const link of await page.locator('a').evaluateAll((all) => all.map((a) => a.href))) {
			const [address, id] = link.split('#');
			if (address === url && id) assert.equal(await page.locator(`[id="${id}"]`).count(), 1, link);
			if (address.startsWith(start) && !seen.has(address)) open.push(address);
		}
	}
	assert.equal(seen.size, 7);
	assert.deepEqual(problems, []);
});

test('the example runs', async () => {
	await page.goto(start, { waitUntil: 'networkidle' });
	await page.getByLabel('Rune', { exact: true }).fill('law');
	await page.getByRole('button', { name: 'Carve' }).click();
	await page.getByText('3 runes').waitFor();
});

test('the playground compiles and runs what is typed', async () => {
	const editor = page.getByLabel('App.svelte');
	await editor.fill('<script>\n\tlet n = $state(1);\n</script>\n<button onclick={() => (n *= 2)}>n is {n}</button>\n<style>button { color: rgb(1, 2, 3) }</style>');
	const button = page.getByRole('button', { name: 'n is 1' });
	await button.click();
	await page.getByRole('button', { name: 'n is 2' }).waitFor();
	assert.equal(await page.getByRole('button', { name: 'n is 2' }).evaluate((node) => getComputedStyle(node).color), 'rgb(1, 2, 3)');
	await page.getByRole('tab', { name: 'Server' }).click();
	await page.getByText('$$renderer.push').first().waitFor();
	await page.getByRole('tab', { name: 'CSS' }).press('ArrowLeft');

	await editor.fill('<p>');
	await page.getByText('`<p>` was left open (line 1)').waitFor();
	await editor.fill('<p>{1 + 1}</p>');
	await page.getByRole('tab', { name: 'Result' }).click();
	await page.locator('.stage p', { hasText: '2' }).waitFor();
	assert.deepEqual(problems, []);
});
