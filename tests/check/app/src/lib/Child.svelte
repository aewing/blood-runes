<script lang="ts" generics="T extends string | number">
	import type { Snippet } from 'svelte';

	interface Props {
		value: T;
		count?: number;
		checked?: boolean;
		row?: Snippet<[T]>;
		onpick?: (value: T) => void;
	}
	let { value, count = 0, checked = $bindable(false), row, onpick }: Props = $props();
	export function reset(): void {
		checked = false;
	}
</script>

<button onclick={() => onpick?.(value)}>{value} {count}</button>
<input type="checkbox" bind:checked />
{@render row?.(value)}
