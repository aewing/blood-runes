<script lang="ts">
	import { save } from './api';
	import Dialog from './Dialog.svelte';

	let { name, on }: { name: string; on: (run: () => void) => void } = $props();
	let dialog: Dialog;

	// ü and 🎉 take more bytes than characters
	const later = async () => { /* 🎉 */ save(); await name; };
	function show() {
		dialog.open();
		// eslint-disable-next-line @typescript-eslint/no-floating-promises
		save();
		void save();
		on(async () => { await save(); });
	}
</script>

<Dialog bind:this={dialog} />
<button onclick={show}>{name?.length}</button>
<button onclick={() => { save(); }} ondblclick={later}>🎉</button>
{#if save()}yes{/if}
