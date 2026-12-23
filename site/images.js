// Draws the images in `static` that can't be SVG: the one for shared links, and the icon for phones.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const read = (path) => readFileSync(new URL(path, import.meta.url));
const font = (family, path) => `@font-face { font-family: ${family}; font-weight: 200 900; src: url(data:font/woff2;base64,${read(`node_modules/${path}`).toString('base64')}) }`;
const [icon, logo, stone] = ['../assets/icon.svg', '../assets/logo.svg', 'src/lib/Stone.svelte'].map((path) => read(path).toString().match(/<svg.*<\/svg>/s)[0]);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const page = await browser.newPage();

async function draw(name, width, height, content) {
	await page.setViewportSize({ width, height });
	await page.setContent(`<style>
		${font('Grenze', '@fontsource/grenze/files/grenze-latin-600-normal.woff2')}
		${font('Source', '@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2')}
		* { margin: 0; box-sizing: border-box }
		body { width: ${width}px; height: ${height}px; background: #131215; overflow: hidden }
	</style>${content}`);
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: new URL(`static/${name}`, import.meta.url).pathname });
}

await draw(
	'share.png',
	1200,
	630,
	`<style>
		body { background: #a01803; color: #fff }
		.logo { height: 116px; padding: 18px 66px; background: #fff }
		.logo svg { height: 80px; display: block }
		main { padding: 62px 72px 0; position: relative; z-index: 1 }
		h1 { font: 600 92px / 1 Grenze; width: 640px }
		p { font: 400 34px / 1.35 Source; width: 560px; margin-top: 32px; text-wrap: balance }
		.stone { position: absolute; left: 716px; top: 104px; width: 620px }
		.stone svg { overflow: visible }
		.shadow { opacity: 0.22 }
	</style>
	<div class="stone">${stone}</div>
	<div class="logo" style="position: relative">${logo}</div>
	<main><h1>The Svelte 5 compiler, written in Blood</h1><p>The same output, byte for byte, in about a quarter of the time.</p></main>`
);
await draw('touch-icon.png', 180, 180, `<style>body { display: grid; place-items: center } svg { width: 150px; display: block }</style>${icon}`);
await browser.close();
