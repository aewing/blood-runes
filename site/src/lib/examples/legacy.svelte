<script>
	// no runes: this is how Svelte 4 components look
	export let step = 1;
	let count = 0;
	$: doubled = count * 2;
	$: if (count >= 10) count = 0;
</script>

<button on:click={() => (count += step)}>
	{count} doubled is {doubled}
</button>
<label>
	Step
	<input type="number" bind:value={step} min="1" max="5" />
</label>

<style>
	label { display: block; margin-top: 1rem }
</style>
