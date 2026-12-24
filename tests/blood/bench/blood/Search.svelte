<script lang="blood">
	struct Match { word: str, far: u32 }

	const PARTS: [str; 16] = ["ba", "ko", "ri", "mun", "tel", "sa", "vor", "ne", "lix", "dra", "po", "gen", "ti", "char", "um", "ze"]

	let words: Vec<str> = make(20_000)
	let text: str = $state("mundrakotel")
	let found: Vec<Match> = $derived(closest(words, text))

	fn make(count: u64) -> Vec<str> {
		let out: Vec<str> = []
		let state = 1u64
		for i in 0..count {
			let word = ""
			for _ in 0..4 + i % 2 {
				state = state * 48271 % 2147483647
				word.push(PARTS[state % 16])
			}
			out.push(word)
		}
		out
	}

	/// How many letters have to change to get from one word to the other.
	fn distance(a: str, b: str, mut row: Vec<u32>) -> u32 {
		for j in 0..row.len() { row[j] = j.to_u32() }
		for i in 0..a.len() {
			let before = row[0]
			row[0] = i.to_u32() + 1
			let letter = a.byte(i)
			for j in 0..b.len() {
				let above = row[j + 1]
				let least = before + if letter == b.byte(j) { 0u32 } else { 1u32 }
				if above + 1 < least { least = above + 1 }
				if row[j] + 1 < least { least = row[j] + 1 }
				row[j + 1] = least
				before = above
			}
		}
		row[b.len()]
	}

	/// The eight words that are closest, and the first ones where several are as close.
	fn closest(words: Vec<str>, text: str) -> Vec<Match> {
		let row: Vec<u32> = [0u32 for _ in 0..text.len() + 1]
		let best: Vec<Match> = []
		for word in words {
			let far = distance(word, text, mut row)
			if best.len() == 8 && far >= best[7].far { continue }
			let at = best.len()
			while at > 0 && best[at - 1].far > far { at -= 1 }
			best.push(Match { word: word.clone(), far })
			for i in 0..best.len() - 1 - at { best.swap(best.len() - 1 - i, best.len() - 2 - i) }
			best.truncate(8)
		}
		best
	}
</script>

<input bind:value={text} aria-label="Search" />
<ol>
	{#each found as match_}<li>{match_.word} ({match_.far})</li>{/each}
</ol>
