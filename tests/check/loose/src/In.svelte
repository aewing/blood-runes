<script lang="ts">
	import Shared from '../shared/Shared.svelte';
	import { wrong } from './wrong';
	let unused = 1;
	let n: number = '';
</script>

<Shared count="1" />
{n}{wrong}
<img src="a.png" />
