// Draws the images in `static` that can't be SVG: the one for shared links, and the icon for phones.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const read = (path) => readFileSync(new URL(path, import.meta.url));
const font = (family, path) => `@font-face { font-family: ${family}; font-weight: 200 900; src: url(data:font/woff2;base64,${read(`node_modules/${path}`).toString('base64')}) }`;
const [icon, logo] = ['../assets/icon.svg', '../assets/logo-dark.svg'].map((path) => read(path).toString());

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const page = await browser.newPage();

async function draw(name, width, height, content) {
	await page.setViewportSize({ width, height });
	await page.setContent(`<style>
		${font('Grenze', '@fontsource/grenze/files/grenze-latin-600-normal.woff2')}
		${font('Source', '@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2')}
		* { margin: 0; box-sizing: border-box }
		body { width: ${width}px; height: ${height}px; background: #1c1e22; color: #e6e8ed; overflow: hidden }
	</style>${content}`);
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: new URL(`static/${name}`, import.meta.url).pathname });
}

await draw(
	'share.png',
	1200,
	630,
	`<style>
		main { height: 100%; padding: 64px 72px; display: flex; flex-direction: column; justify-content: space-between }
		.logo svg { height: 84px; margin-left: -6px; display: block }
		h1 { font: 600 98px / 1 Grenze; width: 720px }
		p { font: 400 33px / 1.35 Source; color: #a7acb8; width: 640px; text-wrap: balance }
		.rune { position: absolute; right: 20px; top: 110px; width: 430px }
	</style>
	<div class="rune">${icon}</div>
	<main><div class="logo">${logo}</div><h1>The Svelte 5 compiler, written in Blood</h1><p>The same output, byte for byte, in about a quarter of the time.</p></main>`
);
await draw('touch-icon.png', 180, 180, `<style>body { display: grid; place-items: center } svg { width: 150px; display: block }</style>${icon}`);
await browser.close();
