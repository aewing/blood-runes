<script lang="blood">
	import * as ui from '$lib'
	import * as tools from '../lib/tools'
	import Header from '../other/Header.svelte'
	let title = $state("a")
	let size = $state(1)
	struct Item { id: i64, name: str, end: u64 }
	let list: Vec<Item> = $state([])
</script>

<Header {title} level={size} />
<ui.Card {title} bind:value={size}></ui.Card>
<ui.Row {size} label="a" items={list} onpick={(id: i64) => { ui.log(id); tools.log(size) }} />
<p use:tools.mark>{title}</p>
