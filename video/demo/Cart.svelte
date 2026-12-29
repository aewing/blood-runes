<script lang="ts">
	import Price from './Price.svelte';

	let items = $state([12, 30, 8]);
	let total = $derived(items[0] + items[1]);
</script>

<h2>{items.length} items</h2>
<Price amount={totals} />
