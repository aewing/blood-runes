<script lang="ts">
	import Row from './lib/Row.svelte';
	import Old from './lib/Old.svelte';
	import { make, outline, total, type Shape } from './lib/shapes';

	let shapes: Shape[] = $state([make('circle'), make('square', 2)]);
	let label = $state('Pick');
	let open = $state(false);
	let row: Row | undefined = $state();
	const big = $derived(shapes.filter((shape) => shape.size > 1));
	const attributes = { title: 'one' };

	function pick(shape: Shape) {
		label = shape.name;
		$total += shape.size;
		row?.reset();
	}
</script>

<h1 {...attributes} use:outline={2} class:open>{label} 🙂 {$total}</h1>
{#snippet cell(text: string, wide: boolean)}
	<td class={{ wide }}>{text}</td>
{/snippet}
{#each shapes as shape, index (shape.name)}
	<Row bind:this={row} bind:open {shape} {label} onpick={pick}>
		{#snippet children(inner)}
			{@const size = inner.size * index}
			{@render cell(inner.name, size > 1)}
		{/snippet}
	</Row>
{:else}
	<p style:color={label}>{big.length}</p>
{/each}
{#if open}
	<Old title={label} count={big.length} on:pick={(event) => (label = `${event.detail}`)} let:double>{double}</Old>
{/if}
{#await Promise.resolve(shapes[0]) then first}{first.name}{:catch problem}{problem}{/await}
<input bind:value={label} oninput={(event) => event.currentTarget.value} />
