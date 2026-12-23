<script lang="blood">
	let count: i64 = $state(0)
	let double: i64 = $derived(count * 2)

	fn add() { count += 1 }
</script>

<button onclick={add}>{count} doubled is {double}</button>

<style>
	button { color: red }
</style>
