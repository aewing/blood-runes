<script lang="ts" generics="T extends { name: string }">
	import type { Snippet } from 'svelte';

	let { item, children, onremove }: { item: T; children: Snippet<[T]>; onremove?: (item: T) => void } = $props();
	let open = $state(false);
</script>

<li class:open data-name={item.name}>
	{@render children(item)}
	<button onclick={() => (open = !open)}>toggle</button>
	{#if open}<em>open</em>{/if}
	{#if onremove}<button onclick={() => onremove(item)}>remove</button>{/if}
</li>

<style>
	li {
		&.open {
			font-weight: bold;
		}
		:global(em) {
			color: red;
		}
	}
</style>
