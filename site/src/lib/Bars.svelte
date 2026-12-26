<script>
	/** @type {{ title?: string, rows: { label: string, svelte: number, runes: number, show: (value: number) => string }[] }} */
	let { title = 'also', rows } = $props();
</script>

<table>
	<thead>
		<tr><th>{title}</th><th class="wide"><span class="runes">Blood Runes</span><span>Svelte (100%)</span></th><th class="number"><span class="hidden">Improvement</span></th><th class="number">Runes</th><th class="number">Svelte</th></tr>
	</thead>
	<tbody>
		{#each rows as { label, svelte, runes, show } (label)}
			<tr>
				<td>{label}</td>
				<td class="wide"><div><i style:width="{(runes / svelte) * 100}%"></i></div></td>
				<td class="number times">{(svelte / runes).toFixed(1)}×</td>
				<td class="number">{show(runes)}</td>
				<td class="number soft">{show(svelte)}</td>
			</tr>
		{/each}
	</tbody>
</table>

<style>
	th,
	td {
		border: 0;
		padding: 0.45rem 0 0.45rem 2ch;
		vertical-align: middle;
		white-space: nowrap;
	}

	:is(th, td):first-child {
		padding-left: 0;
	}

	th {
		font-weight: 400;
		color: var(--ink-soft);
	}

	.wide {
		width: 45%;
	}

	th.wide span:last-child {
		float: right;
	}

	.runes,
	.times {
		color: var(--blood);
	}

	.number {
		text-align: right;
	}

	.soft {
		color: var(--ink-soft);
	}

	div {
		background: var(--hatch);
	}

	i {
		display: block;
		height: 1rem;
		background: var(--print);
	}

	@media (max-width: 48rem) {
		.wide {
			display: none;
		}

		:is(th, td) {
			white-space: normal;
		}
	}
</style>
