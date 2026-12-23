<script>
	let count = $state(0);
	let double = $derived(count * 2);

	const add = () => (count += 1);
</script>

<button onclick={add}>{count} doubled is {double}</button>
