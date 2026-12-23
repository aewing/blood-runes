<script>
	/** @type {{ rows: { label: string, svelte: number, runes: number }[] }} */
	let { rows } = $props();
	const most = $derived(Math.max(...rows.flatMap((row) => [row.svelte, row.runes])));
	const names = { svelte: 'Svelte’s compiler', runes: 'Blood Runes' };
	const shown = (/** @type {number} */ time) => `${Math.round(time).toLocaleString('en')} ms`;
</script>

<figure>
	<figcaption>
		{#each Object.entries(names) as [name, label] (name)}<span><i class={name}></i>{label}</span>{/each}
	</figcaption>
	<dl>
		{#each rows as row (row.label)}
			<dt>{row.label} <b>{(row.svelte / row.runes).toFixed(1)}× as fast</b></dt>
			{#each Object.entries(names) as [name, label] (name)}
				<dd title="{label}: {shown(row[name])}">
					<span class="track"><i class={name} style:width="{(row[name] / most) * 100}%"></i></span>
					<span class="value"><span class="hidden">{label}: </span>{shown(row[name])}</span>
				</dd>
			{/each}
		{/each}
	</dl>
</figure>

<style>
	figure,
	dl,
	dd {
		margin: 0;
	}

	figcaption {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
		color: var(--ink-soft);
	}

	figcaption span {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	figcaption i {
		width: 0.75rem;
		height: 0.75rem;
	}

	dt {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		margin: 1.5rem 0 0.25rem;
	}

	dt b {
		font: 600 1.5rem / 1 var(--display);
		font-variant-numeric: lining-nums;
		color: var(--blood);
		white-space: nowrap;
	}

	dd {
		display: grid;
		grid-template-columns: 1fr 5rem;
		align-items: center;
		gap: 0.75rem;
		height: 1.5rem;
	}

	.track i {
		display: block;
		height: 1.125rem;
		border-radius: 0 3px 3px 0;
	}

	i.svelte {
		background: var(--bar-stone);
	}

	i.runes {
		background: var(--bar-blood);
	}

	.value {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.hidden {
		position: absolute;
		clip-path: inset(50%);
		width: 1px;
		height: 1px;
		overflow: hidden;
	}
</style>
