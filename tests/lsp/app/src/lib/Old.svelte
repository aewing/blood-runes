<script lang="ts">
	import { createEventDispatcher } from 'svelte';
	export let title: string;
	export let count = 0;
	const dispatch = createEventDispatcher<{ pick: number }>();
	$: double = count * 2;
</script>

<h2 on:click={() => dispatch('pick', double)}>{title} {double}</h2>
<slot {double} />
