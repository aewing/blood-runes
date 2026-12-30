<script lang="ts">
	import { save } from './api';

	export async function open(): Promise<void> {
		await save();
	}
</script>
