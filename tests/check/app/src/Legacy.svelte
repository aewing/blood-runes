<script lang="ts">
	import { createEventDispatcher } from 'svelte';

	export let name: string;
	export let size = 1;
	const dispatch = createEventDispatcher<{ pick: number }>();
	$: doubled = size * 2;
	$: if (doubled > 2) dispatch('pick', name);
</script>

<slot {doubled} />
<img src={name} />
<div on:click={() => dispatch('pick', 1)}>{doubled.length}</div>
