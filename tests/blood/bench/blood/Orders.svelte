<script lang="blood">
	struct Order { id: i64, customer: str, amount: i64, paid: bool }
	struct Summary { total: i64, largest: i64 }

	let { orders }: { orders: Vec<Order> } = $props()

	let summary: Summary = $derived({
		let out = Summary { total: 0, largest: 0 }
		for order in orders {
			if order.paid { out.total += order.amount }
			if order.amount > out.largest { out.largest = order.amount }
		}
		out
	})
</script>

<p>{orders.len()} orders, {summary.total} paid, the largest is {summary.largest}</p>
