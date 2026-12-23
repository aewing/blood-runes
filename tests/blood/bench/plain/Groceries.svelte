<script>
	import { flip } from 'svelte/animate';

	let items = $state([
		{ id: 1, name: 'Apples', count: 6, done: false },
		{ id: 2, name: 'Bread', count: 1, done: true },
		{ id: 3, name: 'Coffee', count: 2, done: false }
	]);
	let name = $state('');
	let next = 4;

	let left = $derived(items.reduce((sum, item) => sum + (item.done ? 0 : item.count), 0));

	function add() {
		if (!name.trim()) return;
		items.push({ id: next, name: name.trim(), count: 1, done: false });
		next += 1;
		name = '';
	}

	const sort = () => items.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
</script>

<form onsubmit={(event) => { event.preventDefault(); add(); }}>
	<input bind:value={name} placeholder="Something to buy" aria-label="Something to buy" />
	<button disabled={!name.trim()}>Add</button>
	<button type="button" onclick={sort}>Sort</button>
</form>

<ul>
	{#each items as item (item.id)}
		<li animate:flip={{ duration: 200 }} class={item.done ? 'done' : ''}>
			<input type="checkbox" bind:checked={item.done} aria-label="{item.name} is done" />
			<input bind:value={item.name} aria-label="Name" />
			<button onclick={() => { if (item.count > 1) item.count -= 1; }} aria-label="One {item.name} less">−</button>
			<span>{item.count}</span>
			<button onclick={() => (item.count += 1)} aria-label="One {item.name} more">+</button>
			<button onclick={() => (items = items.filter((other) => other.id !== item.id))} aria-label="Remove {item.name}">×</button>
		</li>
	{:else}
		<li>Nothing to buy</li>
	{/each}
</ul>

<p>{left} {left === 1 ? 'thing' : 'things'} left to buy</p>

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
		opacity: 0.6;
	}
</style>
