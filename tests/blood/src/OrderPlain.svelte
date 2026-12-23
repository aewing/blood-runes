<script>
	import { log } from './log.js';

	// The same as Order.svelte in JavaScript. Both have to do the same.
	let { factor = 2, onchange } = $props();
	let count = $state(1);
	let items = $state([1, 2, 3]);
	let other = $state(false);
	let double = $derived(count * factor);
	let next = $derived(double + 1);
	let sorted = $derived(items.toSorted((a, b) => b - a));
	let is_big = $derived(count > 10);

	const shown = () => next * 10;

	function mixed() {
		count += 1;
		log('a', double, next, shown());
		count = next + count;
		log('b', count, double);
		let total = 0;
		while (double < 100) {
			count += 10;
			total += double;
		}
		log('c', count, total);
		for (let i = 0; i < 3; i++) {
			items.push(sorted[0] + i);
			if (i === 1) count = 0;
		}
		log('d', sorted.length, sorted[0], double);
		if (items.length === 6) count = double + 5;
		log('e', count, double, items.filter((n) => n > double - 5).length);
	}

	function grow() {
		const first = sorted[0];
		items = [first, double, count];
		other = !other;
		items.sort((a, b) => a - b);
		log('grown', sorted[0], items[0], count_large());
	}

	const count_large = () => items.filter((n) => n > double).length;

	$effect(() => log('effect', is_big));
	$effect(() => {
		log('sorted', sorted.length);
		if (count > 100) count = 100;
	});
	$effect(() => onchange?.(count));
</script>

<button id="mixed" onclick={mixed}>{count} {double} {next} {is_big}</button>
<button id="same" onclick={() => (count = count)}>same</button>
<button id="grow" onclick={grow}>grow</button>
<button id="far" onclick={() => (count = 1000)}>far</button>
<button id="back" onclick={() => { count += 1; count -= 1; }}>back</button>
<p>{`${count} and ${sorted[0]}`} {sorted.length} {count_large()}</p>
