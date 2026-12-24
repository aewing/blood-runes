<script lang="blood">
	const SIZE: u64 = 400

	struct Found { far: u64, visited: u64 }

	let seed: u32 = $state(1)
	let route: Found = $derived(shortest(ground(seed)))

	/// How long it takes to cross each field, from 1 to 9.
	fn ground(seed: u32) -> Vec<u32> {
		let cost = Vec.with_capacity<u32>(SIZE * SIZE)
		let state = (seed.to_u64() * 2654435761 % 4294967296).to_u32()
		for _ in 0..SIZE * SIZE {
			state = state ^ (state << 13)
			state = state ^ (state >> 17)
			state = state ^ (state << 5)
			cost.push(1 + state % 9)
		}
		cost
	}

	fn push(mut heap: Vec<u64>, far: u32, at: u64) {
		let i = heap.len()
		heap.push(far.to_u64() * 262144 + at)
		while i > 0 {
			let above = (i - 1) / 2
			if heap[above] <= heap[i] { break }
			heap.swap(above, i)
			i = above
		}
	}

	fn pop(mut heap: Vec<u64>) -> u64 {
		let first = heap[0]
		let last = heap.pop() ?? 0
		if heap.is_empty() { return first }
		heap[0] = last
		let i = 0u64
		while i * 2 + 1 < heap.len() {
			let least = i * 2 + 1
			if least + 1 < heap.len() && heap[least + 1] < heap[least] { least += 1 }
			if heap[i] <= heap[least] { break }
			heap.swap(least, i)
			i = least
		}
		first
	}

	fn reach(mut heap: Vec<u64>, mut best: Vec<u32>, cost: Vec<u32>, far: u32, to: u64) {
		let total = far + cost[to]
		if total < best[to] {
			best[to] = total
			push(mut heap, total, to)
		}
	}

	/// Dijkstra's algorithm from one corner to the other, with a heap of fields.
	fn shortest(cost: Vec<u32>) -> Found {
		let best: Vec<u32> = [4294967295u32 for _ in 0..cost.len()]
		let heap: Vec<u64> = []
		let visited = 0u64
		best[0] = 0
		push(mut heap, 0, 0)
		while !heap.is_empty() {
			let next = pop(mut heap)
			let at = next % 262144
			let far = (next / 262144).to_u32()
			if far > best[at] { continue }
			visited += 1
			if at == cost.len() - 1 { return Found { far: far.to_u64(), visited } }
			let x = at % SIZE
			if x > 0 { reach(mut heap, mut best, cost, far, at - 1) }
			if x < SIZE - 1 { reach(mut heap, mut best, cost, far, at + 1) }
			if at >= SIZE { reach(mut heap, mut best, cost, far, at - SIZE) }
			if at < cost.len() - SIZE { reach(mut heap, mut best, cost, far, at + SIZE) }
		}
		Found { far: 0, visited }
	}
</script>

<button onclick={() => seed += 1}>Another map</button>
<p>Map {seed}: the shortest route takes {route.far} steps. {route.visited} fields were visited.</p>
