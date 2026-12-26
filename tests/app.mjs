// Builds and serves the app in tests/app, once with Svelte's compiler and once with ours, and compares all
// that comes out: the files of a build, every module and page of the dev server, and what a browser shows
// and gets sent while a component is edited and broken. In our turn, Svelte's own `compile`,
// `compileModule` and `preprocess` throw, so nothing can fall back to them.
// usage: npm ci --prefix tests/app --ignore-scripts && tools/build-wasm.sh
//        node tests/app.mjs          CHROMIUM can name a browser, instead of the one of Playwright
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, 'app');
const results = path.join(here, '../out/app');
const load_app = (name) => import(pathToFileURL(createRequire(path.join(app, 'package.json')).resolve(name)).href);

const [task, name] = process.argv.slice(2);
if (task) await run();
else await compare();

async function compare() {
	const names = ['svelte', 'blood-runes'];
	fs.rmSync(results, { recursive: true, force: true });
	// one after the other, as both write into the folder of the app. A build leaves its process in production mode
	for (const [COMPILER, task] of names.flatMap((name) => [[name, 'build'], [name, 'serve']])) {
		const child = spawn(process.execPath, [fileURLToPath(import.meta.url), task, COMPILER], { cwd: app, stdio: 'inherit', env: { ...process.env, COMPILER } });
		const code = await new Promise((done) => child.on('exit', done));
		if (code) throw new Error(`could not ${task} the app with ${COMPILER}`);
	}
	const [theirs, ours] = names.map((name) => {
		const files = fs.readdirSync(path.join(results, name), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
		return new Map(files.map((entry) => path.join(entry.parentPath, entry.name)).map((file) => [path.relative(path.join(results, name), file), fs.readFileSync(file)]));
	});
	const different = [...new Set([...theirs.keys(), ...ours.keys()])].filter((file) => !theirs.get(file)?.equals(ours.get(file) ?? Buffer.of()));
	for (const file of different) console.log(`different: ${file}`);
	console.log({ same: theirs.size - different.filter((file) => theirs.has(file)).length, different: different.length });
	if (different.length) process.exitCode = 1;
}

async function run() {
	const out = path.join(results, name);
	if (name !== 'svelte') {
		registerHooks({
			load(url, context, next) {
				const result = next(url, context);
				if (!url.endsWith('/svelte/src/compiler/index.js')) return result;
				const source = String(result.source)
					.replace(/export function (compile|compileModule)\(/g, (_, f) => `export function ${f}() { throw new Error("Svelte's ${f} was called"); }\nfunction unused_${f}(`)
					.replace(/export \{ default as preprocess \} from .*/, `export function preprocess() { throw new Error("Svelte's preprocess was called"); }`);
				if (source.split(' was called').length !== 4) throw new Error("Svelte's compiler looks different now");
				return { ...result, source };
			}
		});
	}
	const { createBuilder, createServer } = await load_app('vite');
	if (task === 'build') {
		for (const folder of ['build', '.svelte-kit', 'node_modules/.vite']) fs.rmSync(path.join(app, folder), { recursive: true, force: true });
		// what `vite build` does
		await (await createBuilder({ root: app, logLevel: 'error' }, null)).buildApp();
		for (const folder of ['build', '.svelte-kit/output']) fs.cpSync(path.join(app, folder), path.join(out, folder.replace('.', '')), { recursive: true });
		return;
	}

	const server = await createServer({ root: app, server: { port: 0 }, logLevel: 'silent' });
	const sent = [];
	for (const { name, hot } of Object.values(server.environments)) {
		const send = hot.send.bind(hot);
		hot.send = (...message) => {
			sent.push([name, ...message]);
			return send(...message);
		};
	}
	await server.listen();
	const base = `http://localhost:${server.httpServer.address().port}`;
	/** Without what is different every time: the port, times and the hash of the prebundled packages. */
	const save = (file, content) => {
		const text = (typeof content === 'string' ? content : JSON.stringify(content, (key, value) => (key === 'stack' ? undefined : value), '\t'))
			.replaceAll(base, '')
			.replace(/([?&][vt]=)[0-9a-f]+/g, '$1')
			.replace(/("timestamp":\s*)\d+/g, '$1');
		const target = path.join(out, 'dev', file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, text);
	};

	const page_file = path.join(app, 'src/routes/+page.svelte');
	const source = fs.readFileSync(page_file, 'utf8');
	const { chromium } = (await load_app('playwright')).default;
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
	try {
		for (const [file, url] of [['home', '/'], ['notes', '/notes']]) {
			const response = await fetch(base + url);
			if (!response.ok) throw new Error(`${url} answered ${response.status}`);
			save(`${file}.html`, await response.text());
		}
		for (const file of fs.readdirSync(path.join(app, 'src'), { recursive: true }).filter((file) => /\.(svelte|svx|svelte\.ts)$/.test(file)).map((file) => file.replaceAll(path.sep, '/'))) {
			for (const environment of ['client', 'ssr']) {
				const { code, map } = await server.environments[environment].transformRequest(`/src/${file}`);
				save(`${environment}/${file}.js`, code);
				save(`${environment}/${file}.js.map`, map);
			}
		}

		const page = await browser.newPage();
		page.setDefaultTimeout(20_000);
		// Vite can find more packages to bundle on a first visit, and then loads the page again
		do {
			await page.goto(base, { waitUntil: 'networkidle' });
			await page.evaluate(() => (window.loaded = true));
			await page.waitForTimeout(2000);
		} while (!(await page.evaluate(() => window.loaded)));
		const problems = [];
		page.on('pageerror', (error) => problems.push(error.message));
		const seen = [];
		const look = async (step) => {
			const state = await page.evaluate(() => ({
				text: document.querySelector('main').innerText,
				color: getComputedStyle(document.querySelector('h1')).color,
				overlay: document.querySelector('vite-error-overlay')?.shadowRoot.querySelector('.window').innerText,
				reloaded: !window.loaded
			}));
			// the error of a preprocessor comes with a stack, and that has the files of the compiler
			state.overlay = state.overlay?.replace(/\n    at .*/g, '');
			seen.push([step, state]);
			return state;
		};
		await page.click('#click');
		await page.fill('input', 'apple');
		await page.press('input', 'Enter');
		await page.click('text=toggle');
		await page.click('text=More');
		await page.waitForSelector('text=apple: 5');
		const used = await look('used');
		if (!/clicks: 1[^]*open[^]*total 5, kinds 1[^]*later[^]*text/.test(used.text)) throw new Error(`the page does not work:\n${used.text}`);

		sent.length = 0;
		const overlay = (shown) => () => page.waitForSelector('vite-error-overlay', { state: shown ? 'attached' : 'detached' });
		// each repair changes something too, because the plugin sends no update for code that is as it was
		const steps = [
			['markup', ['<h1>Shop', '<h1>Changed'], () => page.waitForSelector('text=Changed')],
			['style', ['rgb(10, 20, 30)', 'rgb(1, 2, 3)'], () => page.waitForFunction(() => getComputedStyle(document.querySelector('h1')).color === 'rgb(1, 2, 3)')],
			['template error', ['{#each cart', '{#eech cart'], overlay(true)],
			['fixed', ['<h1>Shop', '<h1>Fixed 1'], overlay(false)],
			['script error', ['let clicks =', 'let let clicks ='], overlay(true)],
			['fixed', ['<h1>Shop', '<h1>Fixed 2'], overlay(false)],
			['rune error', ['= $state(0)', '= 1 + $state(0)'], overlay(true)],
			['fixed', ['<h1>Shop', '<h1>Fixed 3'], overlay(false)],
			['style error', ['h1 {', 'h1 { }}'], overlay(true)],
			['fixed', ['<h1>Shop', '<h1>Fixed 4'], overlay(false)]
		];
		for (const [step, [from, to], done] of steps) {
			fs.writeFileSync(page_file, source.replace(from, () => to));
			await done();
			await page.waitForTimeout(300);
			const { reloaded, overlay: message } = await look(step);
			if (reloaded) throw new Error(`the page was loaded again after "${step}"`);
			if (step.endsWith('error') && !message.includes('+page.svelte:')) throw new Error(`no place in the message for "${step}": ${message}`);
		}
		save('seen.json', seen);
		save('sent.json', sent);
		save('problems.json', problems);
	} finally {
		fs.writeFileSync(page_file, source);
		await browser.close();
		await server.close();
	}
	process.exit();
}
