<script lang="ts">
	import { Accordion } from 'bits-ui';
	import { fade } from 'svelte/transition';
	import { cart, type Item } from '#lib/cart.svelte.ts';
	import Row from '#lib/Row.svelte';

	// `vitePreprocess` turns this into JavaScript, as Svelte only takes types out
	enum Kind {
		Fruit,
		Other
	}
	const kind = Kind[Kind.Fruit];

	let name = $state('');
	let clicks = $state(0);
	const later = (value: string) => new Promise<string>((done) => setTimeout(() => done(value), 20));

	function add(event: SubmitEvent) {
		event.preventDefault();
		cart.add({ name, price: name.length });
		name = '';
	}
</script>

<svelte:head><title>Shop {kind}</title></svelte:head>

<h1>Shop</h1>
<p>clicks: {clicks}</p>
<button id="click" onclick={() => clicks++}>click</button>

<form onsubmit={add}>
	<input bind:value={name} />
	<button>add</button>
</form>

<ul>
	{#each cart.items as item, i (i)}
		<div transition:fade={{ duration: 10 }}>
			<Row {item}>
				{#snippet children(it: Item)}{it.name}: {it.price}{/snippet}
			</Row>
		</div>
	{/each}
</ul>
<p>total {cart.total}, kinds {cart.kinds}</p>

<svelte:boundary>
	<p>{await later('later')}</p>
	{#snippet pending()}<p>wait</p>{/snippet}
</svelte:boundary>

<Accordion.Root type="single">
	<Accordion.Item value="a">
		<Accordion.Header><Accordion.Trigger>More</Accordion.Trigger></Accordion.Header>
		<Accordion.Content>text</Accordion.Content>
	</Accordion.Item>
</Accordion.Root>

<style>
	h1 {
		color: rgb(10, 20, 30);
	}
</style>
