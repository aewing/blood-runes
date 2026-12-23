<script lang="blood">
	import { log } from './log.js'

	// Reads of deriveds between changes, which have to see every change before them.
	let { factor = 2, onchange }: { factor: i64, onchange: Option<(i64) -> ()> } = $props()
	let count: i64 = $state(1)
	let items: Vec<i64> = $state([1, 2, 3])
	let other: bool = $state(false)
	let double: i64 = $derived(count * factor)
	let next: i64 = $derived(double + 1)
	let sorted: Vec<i64> = $derived({
		let list = items.clone()
		list.sort_by({ a, b => b.cmp(a) })
		list
	})
	let is_big: bool = $derived(count > 10)

	fn shown() -> i64 { next * 10 }

	fn mixed() {
		count += 1
		log("a", double, next, shown())
		count = next + count
		log("b", count, double)
		let total = 0
		while double < 100 {
			count += 10
			total += double
		}
		log("c", count, total)
		for i in 0..3 {
			items.push(sorted[0] + i.to_i64())
			if i == 1 { count = 0 }
		}
		log("d", sorted.len(), sorted[0], double)
		match items.len() {
			6 => count = double + 5
			_ => {}
		}
		log("e", count, double, [n for n in items if n > double - 5].len())
	}

	fn grow() {
		let first = sorted[0]
		items = [first, double, count]
		other = !other
		items.sort_by({ a, b => a.cmp(b) })
		log("grown", sorted[0], items[0], count_large())
	}

	fn count_large() -> u64 { items.filter({ n => n > double }).len() }

	$effect { log("effect", is_big) }
	$effect { log("sorted", sorted.len()); if count > 100 { count = 100 } }
	$effect { onchange(count) }
</script>

<button id="mixed" onclick={mixed}>{count} {double} {next} {is_big}</button>
<button id="same" onclick={() => count = count}>same</button>
<button id="grow" onclick={grow}>grow</button>
<button id="far" onclick={() => count = 1000}>far</button>
<button id="back" onclick={() => { count += 1; count -= 1 }}>back</button>
<p>{"${count} and ${sorted[0]}"} {sorted.len()} {count_large()}</p>
