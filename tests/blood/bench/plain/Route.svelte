<script>
	const SIZE = 400;

	let seed = $state(1);
	let route = $derived(shortest(ground(seed)));

	/** How long it takes to cross each field, from 1 to 9. */
	function ground(seed) {
		const cost = new Uint32Array(SIZE * SIZE);
		let state = seed * 2654435761;
		for (let i = 0; i < cost.length; i++) {
			state ^= state << 13;
			state ^= state >>> 17;
			state ^= state << 5;
			cost[i] = 1 + ((state >>> 0) % 9);
		}
		return cost;
	}

	/** Adds a field to the heap, with its distance in the upper bits. */
	function push(heap, far, at) {
		let i = heap.length;
		heap.push(far * 262144 + at);
		while (i > 0) {
			const above = (i - 1) >> 1;
			if (heap[above] <= heap[i]) break;
			const other = heap[above];
			heap[above] = heap[i];
			heap[i] = other;
			i = above;
		}
	}

	/** Takes the closest field from the heap. */
	function pop(heap) {
		const first = heap[0];
		const last = heap.pop();
		if (heap.length === 0) return first;
		heap[0] = last;
		let i = 0;
		while (i * 2 + 1 < heap.length) {
			let least = i * 2 + 1;
			if (least + 1 < heap.length && heap[least + 1] < heap[least]) least += 1;
			if (heap[i] <= heap[least]) break;
			const other = heap[least];
			heap[least] = heap[i];
			heap[i] = other;
			i = least;
		}
		return first;
	}

	function reach(heap, best, cost, far, to) {
		const total = far + cost[to];
		if (total < best[to]) {
			best[to] = total;
			push(heap, total, to);
		}
	}

	/** Dijkstra's algorithm from one corner to the other. */
	function shortest(cost) {
		const best = new Uint32Array(cost.length).fill(4294967295);
		const heap = [];
		let visited = 0;
		best[0] = 0;
		push(heap, 0, 0);
		while (heap.length > 0) {
			const next = pop(heap);
			const at = next & 262143;
			const far = next >>> 18;
			if (far > best[at]) continue;
			visited += 1;
			if (at === cost.length - 1) return { far, visited };
			const x = at % SIZE;
			if (x > 0) reach(heap, best, cost, far, at - 1);
			if (x < SIZE - 1) reach(heap, best, cost, far, at + 1);
			if (at >= SIZE) reach(heap, best, cost, far, at - SIZE);
			if (at < cost.length - SIZE) reach(heap, best, cost, far, at + SIZE);
		}
		return { far: 0, visited };
	}
</script>

<button onclick={() => (seed += 1)}>Another map</button>
<p>Map {seed}: the shortest route takes {route.far} steps. {route.visited} fields were visited.</p>
