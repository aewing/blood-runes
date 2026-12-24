<script>
	const SIZES = ['pretty', 'large', 'big', 'small', 'tall', 'short', 'long', 'handsome'];
	const NOUNS = ['table', 'chair', 'house', 'desk', 'car', 'pony', 'cookie', 'lamp'];

	let rows = $state.raw([]);
	let selected = $state(0);
	let next = 1;

	function make(count) {
		const made = [];
		for (let i = 0; i < count; i++) {
			made.push({ id: next, label: `${SIZES[(next * 7) % 8]} ${NOUNS[(next * 5) % 8]} ${next}` });
			next += 1;
		}
		return made;
	}

	const create = () => (rows = make(1000));
	const append = () => (rows = [...rows, ...make(1000)]);
	const update = () => (rows = rows.map((row, i) => (i % 10 ? row : { ...row, label: row.label + ' !!!' })));
	const swap = () => (rows = rows.with(1, rows[998]).with(998, rows[1]));
</script>

<button class="create" onclick={create}>create</button>
<button class="append" onclick={append}>append</button>
<button class="update" onclick={update}>update</button>
<button class="swap" onclick={swap}>swap</button>
<button class="clear" onclick={() => (rows = [])}>clear</button>
<table>
	<tbody>
		{#each rows as row (row.id)}
			<tr class={row.id === selected ? 'danger' : ''}>
				<td>{row.id}</td>
				<td><button class="select" onclick={() => (selected = row.id)}>{row.label}</button></td>
				<td><button class="remove" onclick={() => (rows = rows.filter((other) => other.id !== row.id))}>x</button></td>
			</tr>
		{/each}
	</tbody>
</table>
