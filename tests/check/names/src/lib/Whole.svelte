<script lang="ts" generics="T">
	interface Props {
		list: T[];
		first?: T;
	}
	let all: Props = $props();
</script>

{all.list.length}{all.first}
