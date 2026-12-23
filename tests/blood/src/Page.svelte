<script lang="blood">
	import Counter from './Counter.svelte'

	struct Item { id: i64, name: str }

	let { title }: { title: str } = $props()
	let items: Vec<Item> = $state([Item { id: 1, name: "one & <two>" }, Item { id: 2, name: "three" }])
	let open: bool = $state(true)
</script>

<h1>{title}</h1>
<ul>{#each items as item, i (item.id)}<li>{i}: {item.name} <button onclick={() => items.retain({ other => other.id != item.id })}>x</button></li>{/each}</ul>
{#if open}<p id="open">open</p>{/if}
<input bind:value={items[0].name} />
<Counter />

<style>
	h1 { color: rgb(0, 128, 0) }
</style>
