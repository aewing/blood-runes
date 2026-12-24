<script module lang="ts">
	export const kinds = ['a', 'b'] as const;
	export type Kind = (typeof kinds)[number];
</script>

<script lang="ts">
	import Self from './Self.svelte';
	let { kind, depth = 0 }: { kind: Kind; depth?: number } = $props();
</script>

{#if depth < 3}<Self kind="c" depth={depth + 1} />{/if}{kind}
