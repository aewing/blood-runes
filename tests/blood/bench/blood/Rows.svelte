<script lang="blood">
	struct Row { id: i64, label: str }

	const SIZES: [str; 8] = ["pretty", "large", "big", "small", "tall", "short", "long", "handsome"]
	const NOUNS: [str; 8] = ["table", "chair", "house", "desk", "car", "pony", "cookie", "lamp"]

	let rows: Vec<Row> = $state([])
	let selected: i64 = $state(0)
	let next: i64 = 1

	fn append(count: u64) {
		for _ in 0..count {
			let size = SIZES[(next * 7 % 8).to_u64()]
			let noun = NOUNS[(next * 5 % 8).to_u64()]
			rows.push(Row { id: next, label: "$size $noun $next" })
			next += 1
		}
	}

	fn create() {
		rows = []
		append(1000)
	}

	fn update() {
		let i = 0u64
		while i < rows.len() {
			rows[i].label.push(" !!!")
			i += 10
		}
	}

	fn swap() {
		let row = rows[1].clone()
		rows[1] = rows[998].clone()
		rows[998] = row.clone()
	}
</script>

<button class="create" onclick={create}>create</button>
<button class="append" onclick={() => append(1000)}>append</button>
<button class="update" onclick={update}>update</button>
<button class="swap" onclick={swap}>swap</button>
<button class="clear" onclick={() => rows = []}>clear</button>
<table>
	<tbody>
		{#each rows as row (row.id)}
			<tr class={if row.id == selected { "danger" } else { "" }}>
				<td>{row.id}</td>
				<td><button class="select" onclick={() => selected = row.id}>{row.label}</button></td>
				<td><button class="remove" onclick={() => rows.retain({ other => other.id != row.id })}>x</button></td>
			</tr>
		{/each}
	</tbody>
</table>
