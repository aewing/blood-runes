<script>
	let { orders } = $props();

	let summary = $derived.by(() => {
		let total = 0;
		let largest = 0;
		for (const { amount, paid } of orders) {
			if (paid) total += amount;
			if (amount > largest) largest = amount;
		}
		return { total, largest };
	});
</script>

<p>{orders.length} orders, {summary.total} paid, the largest is {summary.largest}</p>
