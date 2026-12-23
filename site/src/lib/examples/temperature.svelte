<script>
	let celsius = $state(37);
	let fahrenheit = $derived(celsius * 1.8 + 32);
	let feels = $derived(celsius < 15 ? 'cold' : celsius < 28 ? 'mild' : 'hot');
</script>

<label>
	{celsius} °C is {fahrenheit.toFixed(1)} °F
	<input type="range" bind:value={celsius} min="-20" max="50" />
</label>
<p class={feels}>That is {feels}.</p>

<style>
	input { display: block; width: 100%; accent-color: #a81a04 }
	p { padding: 1rem; color: white }
	.cold { background: #2b5a8c }
	.mild { background: #4c6b2f }
	.hot { background: #a81a04 }
</style>
