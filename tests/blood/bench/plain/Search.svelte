<script>
	const PARTS = ['ba', 'ko', 'ri', 'mun', 'tel', 'sa', 'vor', 'ne', 'lix', 'dra', 'po', 'gen', 'ti', 'char', 'um', 'ze'];

	const words = make(20_000);
	let text = $state('mundrakotel');
	let found = $derived(closest(text));

	function make(count) {
		const out = [];
		let state = 1;
		for (let i = 0; i < count; i++) {
			let word = '';
			for (let j = 0; j < 4 + (i % 2); j++) {
				state = (state * 48271) % 2147483647;
				word += PARTS[state % 16];
			}
			out.push(word);
		}
		return out;
	}

	/** How many letters have to change to get from one word to the other. */
	function distance(a, b, row) {
		for (let j = 0; j <= b.length; j++) row[j] = j;
		for (let i = 0; i < a.length; i++) {
			let before = row[0];
			row[0] = i + 1;
			const letter = a.charCodeAt(i);
			for (let j = 0; j < b.length; j++) {
				const above = row[j + 1];
				let least = before + (letter === b.charCodeAt(j) ? 0 : 1);
				if (above + 1 < least) least = above + 1;
				if (row[j] + 1 < least) least = row[j] + 1;
				row[j + 1] = least;
				before = above;
			}
		}
		return row[b.length];
	}

	/** The eight words that are closest, and the first ones where several are as close. */
	function closest(text) {
		const row = new Uint32Array(text.length + 1);
		const best = [];
		for (const word of words) {
			const far = distance(word, text, row);
			if (best.length === 8 && far >= best[7].far) continue;
			let at = best.length;
			while (at > 0 && best[at - 1].far > far) at -= 1;
			best.splice(at, 0, { word, far });
			if (best.length > 8) best.length = 8;
		}
		return best;
	}
</script>

<input bind:value={text} aria-label="Search" />
<ol>
	{#each found as { word, far }}<li>{word} ({far})</li>{/each}
</ol>
