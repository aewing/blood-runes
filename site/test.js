// Opens the built site in a browser: every page and link, and the playground, which compiles in the page.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';
import axe from 'axe-core';
import { address, pages } from './src/lib/pages.js';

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
	await browser?.close();
	await server?.close();
});

test('every link goes somewhere', async () => {
	const seen = new Set();
	const fragments = new Set();
	const open = [start];
	while (open.length) {
		const url = open.pop();
		if (seen.has(url)) continue;
		seen.add(url);
		await page.goto(url, { waitUntil: 'networkidle' });
		assert.equal(await page.locator('h1').count(), 1, url);
		for (const link of await page.locator('a').evaluateAll((all) => all.map((a) => a.href))) {
			const [address, id] = link.split('#');
			if (id && address.startsWith(start)) fragments.add(link);
			if (address.startsWith(start) && !seen.has(address)) open.push(address);
		}
	}
	assert.equal(seen.size, pages.length + 1);
	for (const link of fragments) {
		const [address, id] = link.split('#');
		if (page.url().split('#')[0] !== address) await page.goto(address);
		assert.equal(await page.locator(`[id="${id}"]`).count(), 1, link);
	}
	assert.deepEqual(problems, []);
});

test('every page says what it is', async () => {
	const seen = new Set();
	for (const path of ['', ...pages.map(({ slug }) => `docs/${slug}/`)]) {
		await page.goto(start + path);
		const tags = await page.locator('head').evaluate((head) => {
			const all = [...head.querySelectorAll('meta[name], meta[property]')].filter((tag) => !tag.media).map((tag) => [tag.getAttribute('name') ?? tag.getAttribute('property'), tag.content]);
			if (new Set(all.map(([name]) => name)).size !== all.length) throw new Error('a tag is there twice');
			return { ...Object.fromEntries(all), canonical: head.querySelector('[rel=canonical]').href };
		});
		assert.equal(tags.canonical, `${address}/${path}`);
		assert.equal(tags['og:url'], tags.canonical);
		assert.equal(tags['og:image'], `${address}/share.png`);
		assert.equal(tags['og:description'], tags.description);
		// search engines cut off longer ones
		assert.ok(tags.description.length >= 70 && tags.description.length <= 160, `${path}: ${tags.description.length} characters`);
		seen.add(tags.description).add(await page.title());
	}
	assert.equal(seen.size, 2 * (pages.length + 1));
	const image = await (await page.request.get(`${start}share.png`)).body();
	assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 630]);
	assert.ok(image.length < 300_000);
	assert.equal((await page.request.get(`${start}touch-icon.png`)).status(), 200);
});

test('an unknown address gets a page that helps', async () => {
	const other = await browser.newPage();
	await other.goto(`${start}404.html`);
	await other.getByRole('heading', { level: 1, name: 'This page doesn’t exist' }).waitFor();
	assert.equal(await other.title(), 'Page not found · Blood Runes');
	await other.close();
});

test('nothing moves while a page loads', async () => {
	for (const path of ['', 'docs/getting-started/']) {
		const other = await browser.newPage();
		await other.goto(start + path, { waitUntil: 'networkidle' });
		const moved = await other.evaluate(() => new Promise((done) => new PerformanceObserver((list) => done(list.getEntries().reduce((sum, { value }) => sum + value, 0))).observe({ type: 'layout-shift', buffered: true }) ?? setTimeout(() => done(0), 300)));
		assert.ok(moved < 0.05, `${path}: ${moved}`);
		await other.close();
	}
});

test('axe finds no problem with accessibility', async () => {
	const looks = [
		{ viewport: { width: 1360, height: 900 } },
		{ viewport: { width: 900, height: 900 } },
		{ viewport: { width: 390, height: 844 } }
	];
	const found = await Promise.all(
		looks.map(async (look) => {
			const other = await browser.newPage(look);
			const all = [];
			for (const path of ['', ...pages.map(({ slug }) => `docs/${slug}/`), '404.html']) {
				await other.goto(start + path, { waitUntil: 'networkidle' });
				assert.equal(await other.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${path} is wider than the window`);
				await other.evaluate(axe.source);
				const { violations } = await other.evaluate(() => window.axe.run());
				for (const { id, nodes } of violations) all.push(`${look.viewport.width} /${path}: ${id} ${nodes[0].target}`);
			}
			await other.close();
			return all;
		})
	);
	assert.deepEqual(found.flat(), []);
});

test('the menu marks the section that is being read', async () => {
	await page.goto(`${start}docs/questions/`, { waitUntil: 'networkidle' });
	const here = page.getByRole('navigation', { name: 'On this page' });
	assert.equal(await here.locator('[aria-current]').count(), 0);
	await here.getByRole('link', { name: 'Does it work for real apps?' }).click();
	await here.locator('[aria-current]', { hasText: 'Does it work for real apps?' }).waitFor();
	await page.keyboard.press('End');
	await here.locator('[aria-current]', { hasText: 'Is this an official Svelte project?' }).waitFor();
});

test('code can be copied, and a phone gets a menu that opens', async () => {
	const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
	await phone.goto(`${start}docs/getting-started/`, { waitUntil: 'networkidle' });
	const button = phone.getByRole('button', { name: 'Copy' }).first();
	await button.click();
	await phone.getByRole('button', { name: 'Copied' }).waitFor();
	assert.match(await phone.evaluate(() => navigator.clipboard.readText()), /^npm install -D blood-runes svelte@[\d.]+$/);
	const link = phone.locator('.narrow').getByRole('link', { name: 'Benchmarks', includeHidden: true });
	assert.equal(await link.isVisible(), false);
	await phone.getByText('Menu', { exact: true }).click();
	await link.click();
	await phone.getByRole('heading', { level: 1, name: 'Benchmarks' }).waitFor();
	assert.equal(await phone.locator('.narrow').getByText('Evaluating it').isVisible(), false);
	await phone.close();
});

test('the editor is only loaded for those who use it', async () => {
	const loaded = [];
	const note = (response) => loaded.push(response.url());
	page.on('response', note);
	await page.goto(start, { waitUntil: 'networkidle' });
	const sizes = await Promise.all(loaded.map(async (url) => (await (await page.request.get(url)).body()).length));
	assert.ok(sizes.reduce((a, b) => a + b, 0) < 600_000, `${sizes}`);
	assert.equal(await page.locator('.monaco-editor').count(), 0);
	await page.getByLabel('App.svelte').hover();
	await page.locator('.monaco-editor .view-lines').waitFor();
	page.off('response', note);
});

test('the components in Blood run next to their source', async () => {
	const programs = new Set();
	const note = (response) => response.url().endsWith('.wasm') && programs.add(response.url());
	page.on('response', note);
	await page.goto(`${start}docs/benchmarks/`, { waitUntil: 'networkidle' });
	assert.equal(programs.size, 0);
	await page.goto(`${start}docs/blood-components/`, { waitUntil: 'networkidle' });
	const loaded = [...programs].map((url) => /([^/]*)\.[^/.]*\.wasm$/.exec(url)[1]);
	assert.deepEqual(loaded.sort(), ['Counter', 'Groceries', 'Numbers', 'blood-shared']);
	page.off('response', note);

	for (const name of ['Counter', 'Groceries', 'Numbers']) {
		const file = await readFile(new URL(`../docs/examples/${name}.svelte`, import.meta.url), 'utf8');
		const shown = await page.locator('figure', { hasText: `${name}.svelte` }).locator('.source code').evaluate((node) => node.textContent);
		assert.equal(shown, file.trim());
	}

	const counter = page.getByRole('group', { name: 'Counter, running' });
	await counter.getByRole('button').click();
	await counter.getByRole('button').click();
	await counter.getByText('2 doubled is 4').waitFor();

	const list = page.getByRole('group', { name: 'Groceries, running' });
	const names = () => list.getByLabel('Name', { exact: true }).evaluateAll((nodes) => nodes.map((node) => node.value));
	await list.getByLabel('Something to buy').fill('Beans');
	await list.getByLabel('Something to buy').press('Enter');
	await list.getByText('9 things left to buy').waitFor();
	await list.getByRole('button', { name: 'Sort' }).click();
	assert.deepEqual(await names(), ['Apples', 'Beans', 'Bread', 'Coffee']);
	await list.getByLabel('Name', { exact: true }).first().fill('Pears');
	await list.getByRole('button', { name: 'One Pears less' }).click();
	await list.getByText('8 things left to buy').waitFor();
	await list.getByRole('button', { name: 'Remove Pears' }).click();
	await list.getByText('3 things left to buy').waitFor();
	assert.deepEqual(await names(), ['Beans', 'Bread', 'Coffee']);

	const numbers = page.getByRole('group', { name: 'Numbers, running' });
	const before = await numbers.locator('dd').allInnerTexts();
	await numbers.getByLabel('200000 numbers').fill('1000000');
	await numbers.getByText('1000000 numbers').waitFor();
	const [mean, deviation, median] = await numbers.locator('dd').allInnerTexts();
	assert.notDeepEqual([mean, deviation, median], before);
	// the mean of three uniform numbers has the variance 1/36
	assert.ok(Math.abs(mean - 0.5) < 0.001 && Math.abs(median - 0.5) < 0.001 && Math.abs(deviation - 1 / 6) < 0.001);
	assert.equal(await numbers.locator('.bars i').count(), 40);
	assert.deepEqual(problems, []);
});

test('JavaScript and Blood compete in the browser', async () => {
	const { results } = JSON.parse(await readFile(new URL('../bench/blood.json', import.meta.url), 'utf8'));
	await page.goto(`${start}docs/blood-components/`, { waitUntil: 'networkidle' });
	const duel = page.getByRole('region', { name: 'JavaScript against Blood' });
	const verdicts = duel.locator('.verdict');
	const factor = ({ plain, blood }) => Math.max(plain / blood, blood / plain);
	const recorded = Object.values(results).map(factor);
	assert.deepEqual((await verdicts.allInnerTexts()).map((text) => parseFloat(text)), recorded.map((times) => (times < 10 ? +times.toFixed(1) : Math.round(times))));

	// one of them
	await duel.getByRole('button', { name: 'Search 20,000 words' }).click();
	await duel.getByText('1 of 6 measured in your browser').waitFor();
	assert.equal(await duel.locator('.score').count(), 0);

	// and all. How fast each is depends on the machine, but not who wins by far
	await duel.getByRole('button', { name: 'run all again' }).click();
	await duel.locator('.stage').last().locator('.bars i').first().waitFor({ state: 'attached' });
	await duel.getByText('Measured just now in your browser').waitFor({ timeout: 60000 });
	assert.match(await verdicts.first().innerText(), /Blood/);
	assert.match(await verdicts.last().innerText(), /JavaScript/);
	assert.equal(await duel.locator('.score').count(), 2);
	assert.equal(await duel.locator('.stage > *').count(), 0);

	// leaving in the middle stops it
	await duel.getByRole('button', { name: 'Sort 200,000 numbers' }).click();
	await page.getByRole('link', { name: 'Benchmarks' }).first().click();
	await page.waitForURL('**/benchmarks/');
	await page.waitForTimeout(500);
	assert.deepEqual(problems, []);
});

test('the documentation has the recorded numbers', async () => {
	const { results } = JSON.parse(await readFile(new URL('../bench/blood.json', import.meta.url), 'utf8'));
	const text = await readFile(new URL('../docs/blood-components.md', import.meta.url), 'utf8');
	const times = (name) => (results[name].plain / results[name].blood).toFixed(1);
	for (const part of [
		`200,000 numbers at ${times('numbers')} times`,
		`with typos at ${times('search')} times`,
		`closer, at ${times('route')} times`,
		`takes ${results.switches.blood.toFixed(1)} ms instead of ${results.switches.plain.toFixed(1)} ms`,
		`10,000 objects take ${results.orders.blood.toFixed(1)} ms to arrive`,
		`where they are, in ${results.orders.plain.toFixed(2)} ms`
	]) assert.ok(text.includes(part), `the docs don't say "${part}"`);
});

test('the race ends with the measured times', async () => {
	const { results } = JSON.parse(await readFile(new URL('../bench/results.json', import.meta.url), 'utf8'));
	await page.goto(start, { waitUntil: 'networkidle' });
	const times = page.locator('#race b');
	for (const [tab, key] of [['native', 'folder'], ['browser', 'client']]) {
		const { svelte, runes } = results[key];
		await page.getByRole('tab', { name: tab }).click();
		assert.notEqual(await times.last().innerText(), `${(svelte.median / 1000).toFixed(2)} s`);
		await page.locator('#race .svelte b', { hasText: `${(svelte.median / 1000).toFixed(2)} s` }).waitFor();
		assert.equal(await times.first().innerText(), `${(runes.median / 1000).toFixed(2)} s`);
		await page.locator('#speed .stamp', { hasText: `${(svelte.median / runes.median).toFixed(1)}×` }).waitFor();
	}
});

test('the front page runs a component in Blood', async () => {
	await page.goto(start, { waitUntil: 'networkidle' });
	const numbers = page.locator('.running');
	assert.equal(await numbers.locator('input').count(), 0);
	await numbers.scrollIntoViewIfNeeded();
	await numbers.getByLabel('200000 numbers').fill('1000000');
	await numbers.getByText('1000000 numbers').waitFor();
	assert.equal(await numbers.locator('.bars i').count(), 40);
	assert.deepEqual(problems, []);
});

test('without motion, everything is there at once', async () => {
	const calm = await browser.newPage({ reducedMotion: 'reduce' });
	await calm.goto(start, { waitUntil: 'networkidle' });
	assert.equal(await calm.locator('canvas.there').count(), 0);
	assert.equal(await calm.locator('.stone img').isVisible(), true);
	const before = await calm.locator('#race b').allInnerTexts();
	await calm.getByRole('button', { name: 'replay' }).click();
	assert.deepEqual(await calm.locator('#race b').allInnerTexts(), before);
	await calm.close();
});

test('the example runs', async () => {
	await page.goto(start, { waitUntil: 'networkidle' });
	await page.getByLabel('Rune', { exact: true }).fill('law');
	await page.getByRole('button', { name: 'Carve' }).click();
	await page.getByText('Runes: 4').waitFor();
	await page.getByRole('button', { name: 'chaos' }).click();
	await page.getByText('Runes: 3').waitFor();
});

/** Waits for Monaco, which loads when the pointer gets there. */
async function open() {
	if (!(await page.locator('.monaco-editor').count())) await page.getByLabel('App.svelte').hover();
	await page.locator('.monaco-editor .view-lines').waitFor();
}

/** Replaces what is in the editor. Pasting, unlike typing, leaves out the closing brackets that it adds. */
async function write(text) {
	await open();
	await page.locator('.monaco-editor .view-lines').click();
	await page.keyboard.press('ControlOrMeta+a');
	await page.evaluate((text) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData('text/plain', text);
		document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
	}, text);
}

test('the playground compiles and runs what is typed', async () => {
	await write('<script>\n\tlet n = $state(1);\n</script>\n<button onclick={() => (n *= 2)}>n is {n}</button>\n<style>button { color: rgb(1, 2, 3) }</style>');
	const button = page.getByRole('button', { name: 'n is 1' });
	await button.click();
	await page.getByRole('button', { name: 'n is 2' }).waitFor();
	assert.equal(await page.getByRole('button', { name: 'n is 2' }).evaluate((node) => getComputedStyle(node).color), 'rgb(1, 2, 3)');
	await page.getByRole('tab', { name: 'Server JS' }).click();
	await page.getByText('$$renderer.push').first().waitFor();
	await page.locator('.panel pre span[class^=mtk]').first().waitFor();
	await page.getByRole('tab', { name: 'CSS' }).press('ArrowLeft');

	await write('<p>');
	await page.getByText('`<p>` was left open (line 1)').waitFor();
	await page.locator('.monaco-editor .squiggly-error').first().waitFor();
	await write('<p>{1 + 1}</p>');
	await page.locator('.monaco-editor .squiggly-error').first().waitFor({ state: 'detached' });
	await page.getByRole('tab', { name: 'Result' }).click();
	await page.locator('.stage p', { hasText: '2' }).waitFor();
	// the syntax of Svelte 4
	await write('<script>\n\texport let n = 1;\n\t$: double = n * 2;\n</script>\n<button on:click={() => (n += 1)}>{n} doubled is {double}</button>');
	await page.getByRole('button', { name: '1 doubled is 2' }).click();
	await page.getByRole('button', { name: '2 doubled is 4' }).waitFor();
	await write('<script lang="blood">\n\tlet n: i64 = $state(1)\n</script>\n<button onclick={() => n += 1}>{n}</button>');
	await page.getByText('Blood components can’t run in this playground').waitFor();
	assert.deepEqual(problems, []);
});

test('every example runs, and changes can be undone', async () => {
	await page.goto(start, { waitUntil: 'networkidle' });
	const choice = page.getByLabel('Example', { exact: true });
	const shows = { 'Derived values': '37 °C is 98.6 °F', Snippets: 'chaos level 35', Await: 'Rolling…', 'Svelte 4 syntax': '0 doubled is 0', 'State and lists': 'Runes: 3' };
	assert.deepEqual((await choice.locator('option').allInnerTexts()).sort(), Object.keys(shows).sort());
	for (const [name, text] of Object.entries(shows)) {
		await choice.selectOption(name);
		await page.locator('.stage', { hasText: text }).waitFor();
		assert.equal(await page.locator('.error').count(), 0, name);
	}
	// the colours come even if nobody went to the editor
	await page.locator('.monaco-editor .view-lines span[class^=mtk]').first().waitFor();
	const undo = page.getByRole('button', { name: 'Undo', exact: true });
	assert.equal(await undo.count(), 0);
	await write('<p>something else</p>');
	await page.locator('.stage', { hasText: 'something else' }).waitFor();
	await undo.click();
	await page.locator('.stage', { hasText: 'Runes: 3' }).waitFor();
	await page.locator('.view-lines', { hasText: 'function' }).waitFor();
	assert.equal(await undo.count(), 0);
	assert.deepEqual(problems, []);
});

test('the editor has the colours of every language', async () => {
	/** The colour of a word on a line that it has written, and of the text around it. */
	const colour = (line, word) =>
		page.locator('.monaco-editor .view-line').evaluateAll(
			(lines, [line, word]) => {
				const found = lines.sort((a, b) => a.offsetTop - b.offsetTop)[line - 1];
				const span = [...found.querySelectorAll('span[class^=mtk]')].find((span) => span.textContent.trim() === word);
				return span && getComputedStyle(span).color;
			},
			[line, word]
		);
	const [keyword, name, string] = ['rgb(255, 66, 88)', 'rgb(255, 255, 255)', 'rgb(216, 180, 106)'];
	await write(
		[
			'<script lang="ts">',
			'\tinterface A { b: string }',
			'</script>',
			'{#each items as { id }, i (id)}',
			'\t<Menu.Item {...rest} a="b {i ? \'}\' : `${{ a: 1 }}`} c" bind:value />',
			'{:else}{promise.then((x) => x)}{/each}',
			'<style>',
			'\tp { color: red }',
			'</style>',
			'<script lang="blood">',
			'\tpub fn greet(name: str) -> str { "hello, $name" }',
			'</script>'
		].join('\n')
	);
	await page.waitForTimeout(500);
	const expected = [
		[2, 'interface', keyword],
		[4, '#each', keyword],
		[4, 'as', keyword],
		[5, 'Menu.Item', name],
		[5, "'}'", string],
		[5, 'c"', string],
		[5, 'bind', keyword],
		[6, ':else', keyword],
		[6, 'then', name],
		[6, '/each', keyword],
		[8, 'color:', name],
		[11, 'fn', keyword],
		[11, 'greet', name]
	];
	for (const [line, word, wanted] of expected) assert.equal(await colour(line, word), wanted, `${word} on line ${line}`);
});

test('Tab leaves the editor until something is typed', async () => {
	await page.reload({ waitUntil: 'networkidle' });
	await open();
	const inside = () => page.evaluate(() => !!document.activeElement.closest('.monaco-editor'));
	await page.locator('.monaco-editor .view-lines').click();
	assert.equal(await inside(), true);
	await page.keyboard.press('Tab');
	assert.equal(await inside(), false);
	await page.locator('.monaco-editor .view-lines').click();
	await page.keyboard.type('a');
	await page.keyboard.press('Tab');
	assert.equal(await inside(), true);
});

test('a touch screen gets a plain field', async () => {
	const phone = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
	await phone.goto(start, { waitUntil: 'networkidle' });
	await phone.getByLabel('App.svelte').fill('<b>{6 * 7}</b>');
	await phone.locator('.stage b', { hasText: '42' }).waitFor();
	assert.equal(await phone.locator('.monaco-editor').count(), 0);
	await phone.close();
});
