// Draws the images that can't be SVG: the one for shared links, the icons for phones and for the extension of
// VS Code, and the stone that the front page
// shows until it can draw its own.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const read = (path) => readFileSync(new URL(path, import.meta.url));
const path_of = (path) => new URL(path, import.meta.url).pathname;
const font = (family, name) => `@font-face { font-family: ${family}; src: url(data:font/woff2;base64,${read(`src/lib/fonts/${name}.woff2`).toString('base64')}) }`;
const [icon, logo] = ['icon', 'logo-dark'].map((name) => read(`../assets/${name}.svg`).toString().match(/<svg.*<\/svg>/s)[0]);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const page = await browser.newPage();

/** The stone as it is when the front page starts to turn it. */
async function stone(time, x, y) {
	const url = await page.evaluate(
		async ([source, ...at]) => {
			const { stone } = await import(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
			const canvas = document.createElement('canvas');
			stone(canvas)(...at);
			return canvas.toDataURL();
		},
		[read('src/lib/rune.js').toString(), time, x, y]
	);
	return url;
}
writeFileSync(path_of('src/lib/rune.png'), Buffer.from((await stone(0, -0.32, 0.1)).split(',')[1], 'base64'));

async function draw(name, width, height, content) {
	await page.setViewportSize({ width, height });
	await page.setContent(`<style>
		${font('Mono', 'openmono-kinky-400')}
		${font('Bold', 'openmono-brand-700')}
		* { margin: 0; box-sizing: border-box }
		body { width: ${width}px; height: ${height}px; background: #0a0a0a; overflow: hidden }
	</style>${content}`);
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({ path: path_of(`static/${name}`) });
}

const shared = await stone(3, -0.32, 0.1);
await draw(
	'share.png',
	1200,
	630,
	`<style>
		main { position: relative; padding: 92px 72px }
		.logo svg { height: 132px; margin-left: -10px; display: block }
		p { font: 34px / 1.75 Mono; color: #f2f0ec; margin-top: 56px }
		b { font: 34px / 1.75 Bold; letter-spacing: .04em; color: #0a0a0a; background: #e8304a; padding: 0 .45ch; border-radius: 3px }
		img { position: absolute; left: 610px; top: -45px; width: 720px; image-rendering: pixelated }
	</style>
	<img src="${shared}">
	<main><div class="logo">${logo}</div><p>a <b>STUPIDLY FAST</b><br>Svelte 5 compiler,<br>rebuilt in <b>BLOOD</b></p></main>`
);
await draw('touch-icon.png', 180, 180, `<style>body { display: grid; place-items: center } svg { width: 150px; display: block }</style>${icon}`);
await draw('../../editors/vscode/icon.png', 256, 256, `<style>body { display: grid; place-items: center } svg { width: 214px; display: block }</style>${icon}`);
await browser.close();
