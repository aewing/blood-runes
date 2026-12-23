<script lang="blood">
	import { flip } from 'svelte/animate'

	struct Flip { duration: i64 }
	struct Item { id: i64, name: str, count: i64, done: bool }

	let items: Vec<Item> = $state([
		Item { id: 1, name: "Apples", count: 6, done: false },
		Item { id: 2, name: "Bread", count: 1, done: true },
		Item { id: 3, name: "Coffee", count: 2, done: false },
	])
	let name: str = $state("")
	let next: i64 = 4

	let left: i64 = $derived({
		let sum = 0
		for item in items { if !item.done { sum += item.count } }
		sum
	})

	fn add() {
		if name.trim().is_empty() { return }
		items.push(Item { id: next, name: name.trim(), count: 1, done: false })
		next += 1
		name = ""
	}

	fn sort() { items.sort_by({ a, b => a.name.cmp(b.name) }) }
</script>

<form onsubmit={(event) => { event.preventDefault(); add() }}>
	<input bind:value={name} placeholder="Something to buy" aria-label="Something to buy" />
	<button disabled={name.trim().is_empty()}>Add</button>
	<button type="button" onclick={sort}>Sort</button>
</form>

<ul>
	{#each items as item (item.id)}
		<li animate:flip={Flip { duration: 200 }} class={if item.done { "done" } else { "" }}>
			<input type="checkbox" bind:checked={item.done} aria-label="{item.name} is done" />
			<input bind:value={item.name} aria-label="Name" />
			<button onclick={() => { if item.count > 1 { item.count -= 1 } }} aria-label="One {item.name} less">−</button>
			<span>{item.count}</span>
			<button onclick={() => item.count += 1} aria-label="One {item.name} more">+</button>
			<button onclick={() => items.retain({ other => other.id != item.id })} aria-label="Remove {item.name}">×</button>
		</li>
	{:else}
		<li>Nothing to buy</li>
	{/each}
</ul>

<p>{left} {if left == 1 { "thing" } else { "things" }} left to buy</p>

<style>
	form {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	form input {
		flex: 1 1 10rem;
		min-width: 0;
	}

	ul {
		list-style: none;
		padding: 0;
	}

	li {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin: 0.5rem 0;
	}

	li input:not([type]) {
		flex: 1;
		min-width: 0;
	}

	.done input:not([type]) {
		text-decoration: line-through;
		opacity: 0.75;
	}
</style>
