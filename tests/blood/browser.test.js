// Runs components with Blood in a real browser, built by Vite as in an app.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

let server, browser, page;
let problems = [];

before(async () => {
	await build();
	server = await preview({ preview: { port: 0 } });
	browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
});

after(async () => {
	await browser?.close();
	await server?.close();
});

beforeEach(async () => {
	await page?.close();
	page = await browser.newPage();
	problems = [];
	page.on('pageerror', (error) => problems.push(error.message));
	page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
	await page.goto(`http://localhost:${server.httpServer.address().port}/`);
	await page.waitForSelector('[data-ready]', { state: 'attached' });
});

const show = (name, props) => page.evaluate(async ([name, props]) => void (window.component = await window.show(name, props)), [name, props]);
const text = (selector) => page.locator(selector).innerText();
const texts = (selector) => page.locator(selector).allInnerTexts();

test('a counter', async () => {
	await show('Counter');
	assert.equal(await text('button'), '0 doubled is 0');
	await page.click('button');
	await page.click('button');
	assert.equal(await text('button'), '2 doubled is 4');
	assert.equal(await page.locator('button').evaluate((node) => getComputedStyle(node).color), 'rgb(255, 0, 0)');
	assert.deepEqual(problems, []);
});

test('a page only loads what it shows', async () => {
	const loaded = [];
	page.on('request', (request) => /[^/]*\.wasm$/.test(request.url()) && loaded.push(/([^/]*)-.{8}\.wasm$/.exec(request.url())[1]));
	await show('Counter');
	assert.deepEqual(loaded.sort(), ['Counter', 'blood-shared']);
	await page.evaluate(async () => void (await window.show('Child', { label: 'x' }).catch(() => {})));
	assert.deepEqual(loaded.sort(), ['Child', 'Counter', 'blood-shared']);
});

test('a list that can be edited', async () => {
	await show('Todos');
	assert.deepEqual(await texts('li span'), ['Write "Blood"', 'Ship it 😀']);
	assert.equal(await text('#left'), '1 thing left');
	assert.deepEqual(await texts('li i'), ['done, 13 bytes', 'no tags']);
	assert.deepEqual(await texts('li em'), ['a', 'b']);
	assert.equal(await page.locator('#add').isDisabled(), true);

	// a row that stays is the same element
	await page.locator('li').nth(1).evaluate((node) => (node.kept = true));
	await page.fill('#new', '  Tëst it ');
	await page.press('#new', 'Enter');
	assert.equal(await page.inputValue('#new'), '');
	assert.deepEqual(await texts('li span'), ['Write "Blood"', 'Ship it 😀', 'Tëst it']);
	assert.deepEqual(await texts('li b'), ['1', '2', '3']);
	await page.locator('.remove').first().click();
	assert.deepEqual(await texts('li span'), ['Ship it 😀', 'Tëst it']);
	assert.deepEqual(await texts('li b'), ['1', '2']);
	assert.equal(await page.locator('li').first().evaluate((node) => node.kept), true);

	await page.locator('li input').first().click();
	assert.equal(await text('#left'), '1 thing left');
	await page.click('#open');
	assert.deepEqual(await texts('li span'), ['Tëst it']);
	assert.equal(await page.locator('#open').getAttribute('class'), 'svelte-' + (await page.locator('#open').getAttribute('class')).match(/svelte-(\w+)/)[1] + ' active');
	await page.click('#done');
	assert.deepEqual(await texts('li span'), ['Ship it 😀']);
	await page.locator('li input').click();
	assert.equal(await text('ul'), 'Nothing here');
	await page.click('#all');

	// bindings to a part of an item
	await page.locator('.edit').nth(1).fill('Changed');
	assert.deepEqual(await texts('li span'), ['Ship it 😀', 'Changed']);
	await page.locator('.check').first().click();
	await page.locator('.check').nth(1).click();
	assert.equal(await text('#left'), '0 things left, well done');
	assert.deepEqual(problems, []);
});

test('two clicks before the page is updated', async () => {
	await show('Todos');
	await page.fill('#new', 'three');
	await page.click('#add');
	// The second row is the first one when its handler runs.
	await page.evaluate(() => {
		const buttons = [...document.querySelectorAll('.remove')];
		buttons[0].click();
		buttons[0].click();
		buttons[1].click();
	});
	assert.deepEqual(await texts('li span'), ['three']);
	assert.deepEqual(problems, []);
});

test('a change inside a nested list', async () => {
	await show('Todos');
	await page.locator('.tag').first().click();
	assert.deepEqual(await texts('li em'), ['b']);
	await page.locator('.tag').first().click();
	assert.deepEqual(await texts('li u'), ['none', 'none']);
	assert.deepEqual(problems, []);
});

test('a child of a JavaScript component', async () => {
	await show('Parent');
	assert.deepEqual(await texts('h3'), ['Hi: none 4 1', 'untitled: none 4 5']);
	assert.deepEqual(await texts('.sum'), ['15', '0']);
	assert.deepEqual(await texts('em'), ['0:one', '1:-']);
	assert.equal(await text('#inner'), '2 from JavaScript');
	await page.click('#start');
	await page.click('#move');
	assert.deepEqual(await texts('h3'), ['Hi: none 6 1', 'untitled: none 6 5']);
	assert.deepEqual(await texts('.sum'), ['17', '0']);
	assert.equal(await text('#inner'), '3 from JavaScript');

	// a bound prop, and one that is not
	await page.locator('.more').first().click();
	await page.locator('.more').nth(1).click();
	assert.equal(await text('#value'), '4');
	assert.deepEqual(await texts('h3'), ['Hi: none 6 4', 'untitled: none 6 8']);

	await page.locator('.pick').first().click();
	await page.locator('.pick').nth(1).click();
	assert.equal(await text('output'), '0 {"x":2.5,"y":2,"name":"one"}; picked one; 1 {"x":3,"y":4}; picked nobody');
	assert.deepEqual(problems, []);
});

test('a parent of a JavaScript component', async () => {
	await show('Host');
	assert.equal(await text('h3'), '2: Ada 36, Bob 41');
	assert.deepEqual(await texts('strong'), ['ADA 0', 'BOB 1']);
	assert.deepEqual(await texts('small'), ['old']);
	assert.equal(await page.title(), '2 people');
	await page.click('#older');
	assert.equal(await text('h3'), '2: Ada 46, Bob 51');
	assert.deepEqual(await texts('small'), ['old', 'old']);
	assert.deepEqual(await texts('.n'), ['0', '1', '4']);
	await page.locator('.n').nth(2).click();
	assert.equal(await text('h3'), '2: Ada 48, Bob 53');

	assert.equal(await text('#chosen'), 'nobody');
	await page.locator('strong').nth(1).click();
	assert.equal(await text('#chosen'), 'Bob will be 54');
	await page.click('#rename');
	assert.equal(await text('h3'), '2: Bob 48, Bob 53');
	assert.deepEqual(await page.evaluate(() => window.calls), [['count', 2], ['count', 2], ['count', 2], ['save', 'Bob', 53], ['count', 2]]);

	// more than a number of JavaScript holds
	assert.equal(await text('#big'), '9007199254740993');
	await page.selectOption('select', 'blue');
	assert.equal(await text('#key b'), 'blue');
	assert.equal(await page.getAttribute('p[title]', 'title'), 'blue');
	assert.equal(await page.locator('strong').first().evaluate((node) => `${node.style.color} ${node.style.borderWidth}`), 'blue 0px');
	assert.equal(await text('#width'), 'true');
	await page.locator('body').press('Shift+x');
	assert.equal(await text('p[title]'), 'blue x true');
	await page.locator('body').press('x');
	assert.equal(await text('p[title]'), 'blue x false');
	assert.deepEqual(problems, []);

	// a value of the wrong type
	await page.click('#wrong');
	assert.deepEqual(problems, ['Host.svelte expected `by` to be u32']);
	assert.equal(await text('h3'), '2: Bob 48, Bob 53');
});

test('the same as a component in JavaScript, step by step', async () => {
	const steps = async (name) => {
		await page.evaluate(() => (globalThis.logged.length = 0));
		await page.evaluate(async (name) => void (window.component = await window.show(name, { factor: 3, onchange: (n) => globalThis.logged.push(`changed ${n}`) })), name);
		const seen = [];
		for (const id of ['', 'mixed', 'same', 'grow', 'far', 'far', 'mixed', 'grow', 'same', 'far', 'mixed']) {
			if (id) await page.click(`#${id}`);
			seen.push([id, await text('#mixed'), await text('p'), ...(await page.evaluate(() => globalThis.logged.splice(0)))]);
		}
		await page.evaluate(() => window.unmount(window.component));
		assert.equal(await page.locator('button').count(), 0);
		return seen;
	};
	await page.evaluate(() => (globalThis.logged = []));
	const plain = await steps('OrderPlain');
	assert.deepEqual(await steps('Order'), plain);
	assert.ok(plain.flat().length > 50);

	// The one difference: a value that changes and ends up as it was is no change, so the effect stays quiet.
	const again = async (name) => {
		await page.evaluate(async (name) => void (await window.show(name, { factor: 3, onchange: (n) => globalThis.logged.push(`changed ${n}`) })), name);
		await page.evaluate(() => (globalThis.logged.length = 0));
		await page.click('#back');
		await page.evaluate(() => new Promise(requestAnimationFrame));
		return page.evaluate(() => globalThis.logged.filter((line) => line.startsWith('changed')));
	};
	assert.deepEqual(await again('Order'), []);
	await page.reload();
	await page.waitForSelector('[data-ready]', { state: 'attached' });
	await page.evaluate(() => (globalThis.logged = []));
	assert.deepEqual(await again('OrderPlain'), ['changed 1']);
	assert.deepEqual(problems, []);
});

test('a trap', async () => {
	await show('Trap');
	await page.evaluate(async () => void (await window.show('Counter')));
	await page.click('#next');
	assert.equal(await text('p'), '1 1');
	await page.click('#break');
	assert.deepEqual(problems, ['The Blood code of Trap.svelte stopped: an index is out of range']);
	// this one is given up, and says so
	await page.click('#next');
	assert.equal(problems.length, 2);
	assert.equal(problems[1], problems[0]);
	assert.equal(await text('p'), '1 1');
	// others are not, and a new one works
	await page.getByText('0 doubled').click();
	await page.getByText('1 doubled is 2').waitFor();
	await page.evaluate(() => window.unmount(window.component));
	await show('Trap');
	await page.click('#next');
	assert.equal(await text('p'), '1 1');
	assert.equal(problems.length, 2);
});

test('every type, and more than fits at once', async () => {
	await page.evaluate(async () => {
		window.every = { a: -128, b: 255, c: -32768, d: 65535, e: -2147483648, f: 4294967295, g: -9007199254740993n, h: 18446744073709551615n, i: 0.5, j: -0, k: true, l: 'tëxt 😀', n: [1, 'two'], o: [true, undefined, false], p: 'Bad' };
		await window.show('Long', { every: window.every, onback: (value) => (window.back = value) });
	});
	const expected = 'é😀x'.repeat(10);
	assert.equal(await text('p'), expected);
	await page.click('button');
	assert.equal(await text('button'), String(20000 * 7));
	assert.equal(await text('p'), 'é😀x'.repeat(20000));
	assert.equal(await page.locator('i').count(), 20000);
	assert.equal(await page.locator('i').last().innerText(), '19999');
	const [sent, back] = await page.evaluate(() => {
		const plain = (value) => Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, Array.isArray(v) ? v.map(String) : Object.is(v, -0) ? '-0' : String(v), typeof v]);
		return [plain(window.every), plain(window.back)];
	});
	assert.deepEqual(back, sent);
	assert.deepEqual(problems, []);

	const fails = (change) => page.evaluate(async (change) => window.show('Long', { every: { ...window.every, ...change }, onback() {} }).then(() => 'worked', (error) => error.message), change);
	assert.equal(await fails({ a: 128 }), 'Long.svelte expected the prop `every` to be i8');
	assert.equal(await fails({ e: 0.5 }), 'Long.svelte expected the prop `every` to be i32');
	assert.equal(await fails({ p: 'Ugly' }), 'Long.svelte expected the prop `every` to be the name of a `Mood`');
	assert.equal(await fails({ l: undefined }), 'Long.svelte expected the prop `every` to be str');
	assert.equal(await page.evaluate(() => window.show('Long', {}).then(() => 'worked', (error) => error.message)), 'Long.svelte expected the prop `every` to be a `Every`');
});

test('texts of every length, and a getter that runs another component', async () => {
	const letters = 'abcdefghij'.repeat(6);
	const list = ['', 'a', letters.slice(0, 47), letters.slice(0, 48), letters.slice(0, 49), `é${letters.slice(0, 46)}`, `${letters.slice(0, 46)}é`, 'a🩸b', '\x7f\x80', letters.repeat(200)];
	await show('TextsHost', { texts: list });
	assert.deepEqual(await page.locator('pre').evaluateAll((all) => all.map((node) => node.textContent)), list.map((text) => `${Buffer.byteLength(text)} ${text}`));
	const named = await texts('b');
	assert.equal(named.length, 3);
	assert.equal(named[0], 'first 1');
	assert.match(named[1], /^second [1-9]\d*$/);
	assert.equal(named[2], 'third 3');
	assert.deepEqual(problems, []);
});

test('inputs that are empty or hold something else', async () => {
	await show('Inputs', { given: null });
	assert.equal(await text('p'), 'true 3 1.5 1');
	await page.fill('#whole', '');
	assert.equal(await text('p'), 'true 3 1.5 1');
	await page.fill('#whole', '4.5');
	assert.equal(await text('p'), 'true 3 1.5 1');
	await page.fill('#whole', '45');
	await page.fill('#maybe', '');
	await page.selectOption('select', ['a', 'b']);
	assert.equal(await text('p'), 'true 45 2');
	assert.deepEqual(problems, []);
});

test('components and lists inside rows', async () => {
	await show('Nested');
	assert.deepEqual(await texts('.box'), ['a!0:1a!2a! 1close', 'b!1:empty n1close', 'c!2:3c! 3close']);
	await page.locator('i').nth(1).click();
	await page.click('#mark');
	assert.deepEqual(await texts('.box'), ['a!!0:1a!!2!a!! 1close', 'b!!1:empty n1close', 'c!!2:3c!! 3close']);
	await page.click('#turn');
	assert.deepEqual(await texts('.box'), ['c!!0:3c!! 3close', 'b!!1:empty n1close', 'a!!2:1a!!2!a!! 1close']);
	// the parts of a group that has moved, and then the group itself
	await page.locator('i').nth(2).click();
	assert.deepEqual(await texts('i'), ['3c!!', '1a!!', '2!!!a!!']);
	await page.click('#first');
	await page.locator('.close').nth(0).click();
	assert.deepEqual(await texts('.box'), ['a!!0:1a!!2!!!a!! 1close']);
	await page.locator('.close').click();
	assert.equal(await page.locator('.box').count(), 0);
	assert.deepEqual(problems, []);
});
