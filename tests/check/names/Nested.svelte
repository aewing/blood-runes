<script lang="blood">
	import Self from './Nested.svelte'
	struct Part { end: u64 = 0, size: i64 }
	let { depth = 0 }: { depth: i64 } = $props()
	let part: Part = $state(Part { end: 1, size: 2 })
	fn never<T: std.Clone>(range: std.Range, value: T) -> u64 {
		let _ = value.clone()
		range.end + part.end
	}
	trait Tall { fn tall(part: Self) -> u64 }
	impl Tall for Part { fn tall(part: Part) -> u64 { let range = 0..3; part.end + range.end } }
</script>

{part.end}{part.size}
{#if depth < 3}<Self depth={depth + 1} />{/if}
