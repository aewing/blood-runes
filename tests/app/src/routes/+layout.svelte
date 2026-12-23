<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<nav><a href="/">Home</a> <a href="/notes">Notes</a></nav>
<main>{@render children()}</main>

<style lang="scss">
	$gap: 1rem;

	nav {
		padding: $gap;

		a {
			color: darkred;

			&:hover {
				color: red;
			}
		}
	}
</style>
