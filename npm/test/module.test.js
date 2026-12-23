import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BloodModule, InternalError } from '../src/index.js';

const bytes = readFileSync(new URL('../../out/runes.wasm', import.meta.url));

test('text survives the trip both ways', () => {
	const blood = new BloodModule(bytes);
	for (const text of ['hello', '', 'héllo 🩸 日本語', '\0', 'x'.repeat(3_000_000)]) {
		assert.equal(blood.run('runes_echo', text), `blood:${text}`);
	}
});

test('memory stays flat over many jobs', () => {
	const blood = new BloodModule(bytes);
	const text = 'x'.repeat(200_000);
	for (let i = 0; i < 20; i++) blood.run('runes_echo', text);
	const before = blood.memory;
	for (let i = 0; i < 3000; i++) blood.run('runes_echo', text);
	assert.equal(blood.memory, before);
});

test('a failed job reports an internal error and the next job works', () => {
	const blood = new BloodModule(bytes);
	assert.throws(() => blood.run('no_such_job', 'x'), InternalError);
	assert.equal(blood.run('runes_echo', 'ok'), 'blood:ok');
});
