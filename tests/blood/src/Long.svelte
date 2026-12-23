<script lang="blood">
	// More than one answer region, and a scalar of every kind.
	struct Every { a: i8, b: u8, c: i16, d: u16, e: i32, f: u32, g: i64, h: u64, i: f32, j: f64, k: bool, l: str, m: Option<i64>, n: (i64, str), o: Vec<Option<bool>>, p: Mood }
	enum Mood { Good, Bad }

	let { every, onback }: { every: Every, onback: (Every) -> () } = $props()
	let count: u64 = $state(10)
	let text: str = $derived("é😀x".repeat(count))
</script>

<button onclick={() => { count = 20000; onback(every) }}>{text.len()}</button>
<p>{text}</p>
{#each 0..count as n}<i>{n}</i>{/each}
