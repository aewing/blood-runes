<script lang="blood">
	import { Row, Tile as Box, log, sum } from '$lib'
	struct Item { id: i64, name: str, end: u64 }
	let size = $state(1)
	let label = $state("a")
	let list: Vec<Item> = $state([Item { id: 1, name: "a", end: 2 }])
	fn pick(id: i64) { log(id); size = id }
</script>

<svelte:boundary>{#snippet failed()}<b>no</b>{/snippet}{size}</svelte:boundary>
<Row {size} {label} items={list} bind:value={size} onpick={pick}>
	{#snippet row(word: str)}<b>{word}</b>{/snippet}
	<Row size={2} label="b" items={list} onpick={pick} />
</Row>
<Box title={label} bind:value={size}>text{#snippet footer(word: str)}{word}{/snippet}</Box>
<button onclick={() => sum(size)}>a</button>
