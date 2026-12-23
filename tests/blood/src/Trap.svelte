<script lang="blood">
	let items: Vec<i64> = $state([1])
	let at: u64 = $state(0)
</script>

<button id="next" onclick={() => at += 1}>next</button>
<button id="break" onclick={() => items[at + 5] = 1}>break</button>
<p>{items.len()} {at}</p>
