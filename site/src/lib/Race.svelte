<script>
	import Tabs from './Tabs.svelte';

	/**
	 * Plays back measured times, as long as they took. Each square is a component.
	 * @type {{ files: number, races: Record<string, { tab: string, svelte: number, runes: number }>, chosen: string }}
	 */
	let { files, races, chosen = $bindable() } = $props();
	const names = { runes: 'Blood Runes', svelte: 'Svelte’s compiler' };
	const race = $derived(races[chosen]);
	const tabs = $derived(Object.fromEntries(Object.entries(races).map(([key, { tab }]) => [key, tab])));

	/** Milliseconds since the start. Before it has run, the page shows how it ends. */
	let clock = $state(Infinity);
	let frame = 0;
	function start() {
		cancelAnimationFrame(frame);
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const from = performance.now();
		const longest = race.svelte;
		clock = 0;
		const next = (/** @type {number} */ now) => {
			clock = Math.max(0, now - from);
			if (clock < longest) frame = requestAnimationFrame(next);
		};
		frame = requestAnimationFrame(next);
	}

	/** Starts it once, when it comes into view. */
	function seen(/** @type {HTMLElement} */ node) {
		const watch = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting) return;
				watch.disconnect();
				start();
			},
			{ threshold: 0.6 }
		);
		watch.observe(node);
		return () => {
			watch.disconnect();
			cancelAnimationFrame(frame);
		};
	}

	const STEP = 8;
	/** Draws the squares, and again as more of them are done. */
	const squares = (/** @type {'runes' | 'svelte'} */ name) => (/** @type {HTMLCanvasElement} */ canvas) => {
		let width = $state(canvas.clientWidth);
		const watch = new ResizeObserver(() => (width = canvas.clientWidth));
		watch.observe(canvas);
		$effect(() => {
			const across = Math.max(1, Math.floor(width / STEP));
			const down = Math.ceil(files / across);
			canvas.width = across * STEP * 2;
			canvas.height = down * STEP * 2;
			canvas.style.height = `${down * STEP}px`;
			const context = canvas.getContext('2d');
			if (!context) return;
			context.scale(2, 2);
			$effect(() => {
				const done = Math.floor(files * Math.min(1, clock / race[name]));
				context.clearRect(0, 0, across * STEP, down * STEP);
				for (let i = 0; i < files; i++) {
					// down each column, so that it runs from left to right like a bar
					const [x, y] = [Math.floor(i / down) * STEP, (i % down) * STEP];
					if (i < done) {
						context.fillStyle = name === 'runes' ? '#e8304a' : '#c9c5bd';
						context.fillRect(x, y, STEP - 2, STEP - 2);
					} else {
						context.fillStyle = '#35322f';
						context.fillRect(x + 2, y + 2, 2, 2);
					}
				}
			});
		});
		return () => watch.disconnect();
	};
	const shown = (/** @type {number} */ time) => `${(Math.min(clock, time) / 1000).toFixed(2)} s`;
</script>

<div class="top">
	<Tabs {tabs} bind:value={chosen} label="What to compile" panel="race" onchange={start} />
	<button class="again" onclick={start}>replay</button>
</div>
<div id="race" role="tabpanel" aria-labelledby="race-{chosen}" {@attach seen}>
	<p>{files.toLocaleString('en')} components, one square each. <span>this is the real speed.</span></p>
	{#each Object.entries(names) as [name, label] (name)}
		<div class={['lane', name]}>
			<span>{label}</span>
			<span class="hidden">{(race[name] / 1000).toFixed(2)} seconds</span>
			<b aria-hidden="true">{shown(race[name])}</b>
			<canvas aria-hidden="true" {@attach squares(name)}></canvas>
		</div>
	{/each}
</div>

<style>
	.top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}

	.again {
		font: inherit;
		color: var(--blood);
		background: none;
		border: 0;
		padding: 0;
		cursor: pointer;
	}

	.again:hover {
		color: #fff;
	}

	p {
		margin: 1.4rem 0;
		color: var(--ink-soft);
	}

	p span {
		color: var(--ink);
	}

	.lane {
		position: relative;
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.4rem 1rem;
		margin-bottom: 1.5rem;
	}

	.runes > span {
		color: var(--blood);
	}

	.svelte > span {
		color: var(--ink-soft);
	}

	b {
		font-weight: 400;
		font-variant-numeric: tabular-nums;
	}

	canvas {
		grid-column: 1 / -1;
		display: block;
		width: 100%;
		height: 7rem;
		object-fit: contain;
		object-position: 0 0;
	}
</style>
