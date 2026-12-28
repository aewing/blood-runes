<script lang="ts">
	import type { CardProps } from './types';
	let { title, value = $bindable(0), entry, footer, children }: CardProps = $props();
</script>

<h2>{title} {value} {entry?.title}</h2>
{@render children?.()}
{@render footer?.(title)}
