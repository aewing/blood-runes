<script>
	/** @type {{ tabs: Record<string, string>, value: string, label: string, panel: string, onchange?: () => void }} */
	let { tabs, value = $bindable(), label, panel, onchange } = $props();

	const choose = (/** @type {string} */ name) => {
		value = name;
		onchange?.();
	};

	function move(/** @type {KeyboardEvent & { currentTarget: HTMLElement }} */ event) {
		const names = Object.keys(tabs);
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (!step) return;
		event.preventDefault();
		choose(names[(names.indexOf(value) + step + names.length) % names.length]);
		/** @type {HTMLElement} */ (event.currentTarget.querySelector(`#${panel}-${value}`)).focus();
	}
</script>

<div class="tabs" role="tablist" aria-label={label} tabindex="-1" onkeydown={move}>
	{#each Object.entries(tabs) as [name, text] (name)}
		<button role="tab" id="{panel}-{name}" aria-selected={value === name} aria-controls={panel} tabindex={value === name ? 0 : -1} onclick={() => choose(name)}>{text}</button>
	{/each}
</div>
