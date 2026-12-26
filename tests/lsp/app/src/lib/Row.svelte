<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Shape } from './shapes';

	interface Props {
		/** What the row shows. */
		shape: Shape;
		open?: boolean;
		label?: string;
		onpick?: (shape: Shape) => void;
		children?: Snippet<[Shape]>;
	}
	let { shape, open = $bindable(false), label = 'none', onpick, children }: Props = $props();

	export function reset(): void {
		open = false;
	}
</script>

<button class:open onclick={() => onpick?.(shape)}>{label}: {shape.name}</button>
<input type="checkbox" bind:checked={open} />
{@render children?.(shape)}
