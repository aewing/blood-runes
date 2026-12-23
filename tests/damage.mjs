// Broken copies of files, the same ones for the same seed.

/** Numbers from 0 to 1 that depend on the seed only. */
export function random(state) {
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** A copy with a piece left out, written twice, or replaced. With `halves`, half a character can get in. */
export function damaged(next, source, halves) {
	const pick = (list) => list[Math.floor(next() * list.length)];
	const parts = source.slice(0, 4000).match(/[\w$-]+|\s+|[^]/gu) ?? [''];
	const extra = ['{', '}', '<', '>', '/', '"', "'", '`', '=', ' ', '\n', '{#', '{/', '{:', '{@', '</', '/>', '<!--', '-->', '|', ':', '(', ')', ',', '.', '&nbsp;', '\u00a0', '\v', '\r', '\u2028', '😀', ...(halves ? ['\ud83d', '\ude00'] : []), '{/if}', '{:else}', '{:then x}', '</div>', '<p>', '<!-- svelte-ignore a11y-structure b_c -->', '<style>'];
	for (let n = 1 + Math.floor(next() * 2); n > 0; n--) {
		const at = Math.floor(next() * parts.length);
		parts.splice(at, Math.floor(next() * 2), ...pick([[], [parts[at] ?? '', parts[at] ?? ''], [pick(extra)]]));
	}
	return parts.join('');
}
