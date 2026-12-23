// Downloads the published packages of libraries.txt and keeps only their `.svelte`, `.svelte.js` and
// `.svelte.ts` files, for the scripts that compare folders. Nothing is installed, and no code of theirs runs.
// usage: node tests/libraries.mjs DIR
//        node tests/libraries.mjs --pin NAME@VERSION...    prints lines for libraries.txt
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

const [out, ...names] = process.argv.slice(2);
if (!out) throw new Error('usage: node tests/libraries.mjs DIR');
const list = fs.readFileSync(new URL('libraries.txt', import.meta.url), 'utf8').split('\n').filter((line) => line && line[0] !== '#');
const work = [...(out === '--pin' ? names : list)];
let files = 0;

const get = async (url) => {
	for (let attempt = 1; ; attempt++) {
		try {
			const response = await fetch(url);
			if (response.ok) return response;
			throw new Error(`${url} answered ${response.status}`);
		} catch (error) {
			if (attempt === 4) throw error;
			await new Promise((done) => setTimeout(done, 1000 * attempt));
		}
	}
};

/** The files in a tar archive. */
function* unpack(data) {
	const text = (from, to) => data.toString('utf8', from, to).replace(/\0.*$/s, '');
	let long;
	for (let at = 0; data[at]; ) {
		const size = parseInt(text(at + 124, at + 136), 8) || 0;
		const type = String.fromCharCode(data[at + 156] || 48);
		const body = data.subarray(at + 512, at + 512 + size);
		const prefix = text(at + 345, at + 500);
		if (type === 'x') long = / path=(.+)\n/.exec(body.toString())?.[1];
		else if (type === 'L') long = body.toString().replace(/\0.*$/s, '');
		else {
			if (type === '0') yield [long ?? (prefix ? `${prefix}/` : '') + text(at, at + 100), body];
			long = undefined;
		}
		at += 512 + Math.ceil(size / 512) * 512;
	}
}

await Promise.all(
	Array.from({ length: 8 }, async () => {
		for (let line; (line = work.shift()); ) {
			const [id, expected] = line.split(' ');
			const [, name, version] = /^(.+)@(.+)$/.exec(id);
			const archive = Buffer.from(await (await get(`https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${version}.tgz`)).arrayBuffer());
			const actual = `sha512-${createHash('sha512').update(archive).digest('base64')}`;
			if (out === '--pin') {
				console.log(`${id} ${actual}`);
				continue;
			}
			if (actual !== expected) throw new Error(`${id} is not the package that libraries.txt means`);
			const folder = path.resolve(out, name);
			for (const [file, body] of unpack(gunzipSync(archive))) {
				if (!/\.svelte(\.[jt]s)?$/.test(file)) continue;
				const target = path.resolve(folder, file);
				if (!target.startsWith(folder + path.sep)) throw new Error(`${id} has a file outside of its folder`);
				fs.mkdirSync(path.dirname(target), { recursive: true });
				fs.writeFileSync(target, body);
				files++;
			}
		}
	})
);
if (out !== '--pin') console.log(`${files} files of ${list.length} packages`);
