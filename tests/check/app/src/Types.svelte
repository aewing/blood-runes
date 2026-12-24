<script lang="ts">
	import Child from './lib/Child.svelte';
	import Missing from './lib/Missing.svelte';
	import { area, shape, type Shape } from './lib/numbers';

	const face = '🙂'; const wrong: number = 'text';
	const unused = 1;
	let count = $state(0);
	let child: Child<string>;
	const shapes: Shape[] = [
		shape,
		{
			name: 'line',
			size: { width: 1 },
		},
	];
	$effect(() => { child.rest(); });
</script>

<p>{face} {area('circle')} {shapes.lenght}</p>
<Child bind:this={child} value="a" count="1" onpick={(value) => value.toFixed()} />
<Child value={1} bind:count />
<Child value={1} colour="red">{#snippet row(item)}{item.length}{/snippet}</Child>
<Missing />
{#each shapes as { name, size } (name)}
	<div class={size.width} tabindex="first">{size.length}</div>
{:else}
	{nothing}
{/each}
{#await Promise.resolve(1) then value}{value.trim()}{/await}
<svelte:window onclick={(event) => event.key} />
