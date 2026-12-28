<script lang="ts">
	export let first: number, second = 1;
	export let { third, fourth } = { third: 1, fourth: 2 };
	export function reset() {
		second = 0;
	}
</script>

<p>{first} {second} {third} {fourth}</p>
