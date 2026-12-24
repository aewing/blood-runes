<script>
	import { repository } from './pages.js';

	/**
	 * The matches of tests/blood/bench: first as they were recorded, and then as they go in this browser.
	 * @type {{ recorded: typeof import('../../../bench/blood.json') }}
	 */
	let { recorded } = $props();

	/** @type {Record<string, { title: string, why: string, file: string, blood?: string }>} */
	const texts = {
		numbers: { title: 'Sort 200,000 numbers', why: 'Pure computation. Only 40 bars and three results cross over to the page.', file: 'Numbers', blood: 'docs/examples/Numbers.svelte' },
		search: { title: 'Search 20,000 words', why: 'It finds words with typos too. One word goes in, eight come out. Everything between them stays in Blood.', file: 'Search' },
		route: { title: 'Find a route on a map', why: 'Dijkstra’s algorithm on 160,000 fields. A tight loop over plain arrays, which JavaScript engines are good at too.', file: 'Route' },
		rows: { title: 'Replace 1,000 table rows', why: 'Most of this time goes to the browser’s own work on the page, and that is the same for both.', file: 'Rows' },
		switches: { title: 'Create 500 small components', why: 'Hardly any computation, and each component crosses over several times.', file: 'Switch' },
		orders: { title: 'Pass in 10,000 objects', why: 'It only adds them up, but Blood has to copy every object first. JavaScript just reads them.', file: 'Orders' }
	};
	const names = Object.keys(texts);
	const middle = (/** @type {number[]} */ list) => list.toSorted((a, b) => a - b)[list.length >> 1];

	/** What this browser has measured. @type {Record<string, { plain: number, blood: number }[]>} */
	let turns = $state({});
	let shown = $state(names[0]);
	let running = $state(false);
	let problem = $state('');
	const results = $derived(
		Object.fromEntries(
			names.map((name) => {
				const mine = turns[name];
				const { plain, blood, turns: ratios } = recorded.results[name];
				if (!mine?.length) return [name, { plain, blood, ratios }];
				return [name, { plain: middle(mine.map((turn) => turn.plain)), blood: middle(mine.map((turn) => turn.blood)), ratios: mine.map((turn) => turn.plain / turn.blood) }];
			})
		)
	);
	const measured = $derived(names.filter((name) => turns[name]?.length).length);
	const now = $derived(results[shown]);
	const is_over = $derived(!running && measured === names.length);

	const pop = () => ({ duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350, css: (/** @type {number} */ t) => `scale: ${1 + (1 - t) ** 2 * 2}; opacity: ${t}` });

	/** @type {{ plain?: HTMLElement, blood?: HTMLElement }} */
	const targets = {};
	let round = 0;
	async function run(/** @type {string[]} */ list) {
		const mine = ++round;
		running = true;
		problem = '';
		try {
			const { duel } = await import('../../../tests/blood/bench/matches.svelte.js');
			for (const name of list) {
				if (mine !== round) return;
				shown = name;
				turns[name] = [];
				for await (const turn of duel(name, targets)) {
					if (mine !== round) return;
					turns[name].push(turn);
				}
			}
		} catch (error) {
			console.error(error);
			if (mine === round) problem = 'This didn’t work in your browser. The recorded results are still here.';
		}
		if (mine === round) running = false;
	}
	/** Stops when the page is left. */
	const leave = () => () => void round++;

	/** From -50 to 50, where a factor of 10 is. What is beyond that is marked. */
	const place = (/** @type {number} */ ratio) => Math.max(-1, Math.min(1, Math.log10(ratio))) * 50;
	const is_beyond = (/** @type {number} */ ratio) => ratio > 10 || ratio < 0.1;
	const TICKS = [0.1, 0.2, 0.5, 2, 5, 10];
	const factor = (/** @type {number} */ ratio) => {
		const times = Math.max(ratio, 1 / ratio);
		return `${times < 10 ? times.toFixed(1) : Math.round(times)}×`;
	};
	const winner = (/** @type {number} */ ratio) => (ratio > 1.25 ? 'Blood' : ratio < 0.8 ? 'JavaScript' : '');
	const score = (/** @type {string} */ who) => names.filter((name) => winner(results[name].plain / results[name].blood) === who).length;
	const time = (/** @type {number} */ ms) => `${ms < 1 ? ms.toFixed(3) : ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
	const source = (/** @type {string} */ path) => `${repository}/blob/master/${path}`;
</script>

<section class="duel" aria-label="JavaScript against Blood" {@attach leave}>
	<div class="arena">
		{#each /** @type {const} */ (['plain', 'blood']) as side (side)}
			<div class={['corner', side]}>
				<p>
					<span>{side === 'plain' ? 'JavaScript' : 'Blood'}</span>
					<b class={{ stamp: winner(now.plain / now.blood) === (side === 'plain' ? 'JavaScript' : 'Blood') }}>{time(now[side])}</b>
				</p>
				{#if is_over}<strong class="score" in:pop>{score(side === 'plain' ? 'JavaScript' : 'Blood')}<span class="hidden"> won</span></strong>{/if}
				<div class="stage" inert aria-hidden="true" {@attach (node) => void (targets[side] = node)}></div>
			</div>
		{/each}
		{#if !running}
			<button class="go" onclick={() => run(names)}>{measured ? 'run all again' : 'run it in this browser'}</button>
		{/if}
	</div>
	<p class="why"><strong>{texts[shown].title}.</strong> {texts[shown].why} <a href={source(`tests/blood/bench/plain/${shown === 'rows' ? 'RowsRaw' : texts[shown].file}.svelte`)}>JavaScript</a> <a href={source(texts[shown].blood ?? `tests/blood/bench/blood/${texts[shown].file}.svelte`)}>Blood</a></p>

	<div class="ends" aria-hidden="true">
		<p><span>← JavaScript is faster</span><span>Blood is faster →</span></p>
		<p class="ticks">{#each TICKS as tick (tick)}<span style:left="{50 + place(tick)}%">{Math.max(tick, 1 / tick)}×</span>{/each}</p>
	</div>
	<ol>
		{#each names as name (name)}
			{@const { plain, blood, ratios } = results[name]}
			{@const ratio = plain / blood}
			<li>
				<button aria-pressed={shown === name} disabled={running} onclick={() => run([name])}>
					<span class="name">{texts[name].title}</span>
					<span class={['rope', ratio > 1 ? 'right' : 'left', { beyond: is_beyond(ratio) }]} aria-hidden="true">
						<i style:width="{Math.abs(place(ratio))}%"></i>
						{#each ratios.filter((turn) => !is_beyond(turn)) as turn, i (i)}<u style:left="{50 + place(turn)}%" style:top="{12 + ((i * 5) % 12) * 6.5}%"></u>{/each}
					</span>
					<span class={['verdict', { blood: winner(ratio) === 'Blood' }]}>{factor(ratio)} <small>{winner(ratio) || 'about even'}</small></span>
					<span class="hidden">, {time(plain)} in JavaScript and {time(blood)} in Blood. Run this one.</span>
				</button>
			</li>
		{/each}
	</ol>
	<p class="about" role="status">
		{#if problem}{problem}
		{:else if running}Running in your browser: {texts[shown].title.toLowerCase()}.
		{:else if measured === names.length}Measured just now in your browser.
		{:else}{measured ? `${measured} of ${names.length} measured in your browser, the others` : 'Medians'} on an {recorded.about.machine.replace(/\(R\)|Processor /g, '')}, in {recorded.about.browser.replace(/\..*/, '')}. Choose a line to run it here.
		{/if}
	</p>
</section>

<style>
	.duel {
		margin: 0 0 2rem;
		border: 1px solid var(--edge);
	}

	.duel p {
		margin: 0;
	}

	.arena {
		position: relative;
		display: grid;
		grid-template-columns: 1fr 1fr;
	}

	.corner + .corner {
		border-left: 1px solid var(--edge);
	}

	.corner {
		position: relative;
		min-width: 0;
	}

	.corner p {
		display: flex;
		white-space: nowrap;
		justify-content: space-between;
		gap: 0 1rem;
		padding: 0.6rem 1rem;
		border-bottom: 1px solid var(--edge);
	}

	.corner.blood span {
		color: var(--blood);
	}

	.corner b {
		font-variant-numeric: tabular-nums;
		text-transform: none;
	}

	/* the matches that a side has won */
	.score {
		position: absolute;
		z-index: 1;
		inset: 3.5rem 0 3rem;
		display: grid;
		place-items: center;
		font: 500 6rem / 1 var(--display);
		text-shadow: 0 0 1rem var(--ground), 0 0 0.5rem var(--ground), 0 0 0.25rem var(--ground);
	}

	.blood .score {
		color: var(--blood);
	}

	.stage {
		height: 13rem;
		padding: 0.75rem 1rem;
		overflow: hidden;
		contain: strict;
		font-size: 0.8125rem;
	}

	.stage:empty {
		background: var(--hatch);
	}

	.stage :global {
		button {
			font: inherit;
			color: inherit;
			background: var(--raised);
			border: 1px solid var(--edge);
			margin: 0 0.25rem 0.25rem 0;
		}

		input {
			font: inherit;
			color: inherit;
			max-width: 100%;
			background: var(--raised);
			border: 1px solid var(--edge);
			accent-color: var(--stamp);
		}

		.bars {
			color: var(--stamp);
			height: 5rem !important;
		}

		td {
			border: 0;
			padding: 0 0.5rem 0 0;
		}

		ol {
			margin: 0.5rem 0 0;
			padding-left: 1.5rem;
		}
	}

	.go {
		position: absolute;
		left: 50%;
		bottom: 1.5rem;
		translate: -50% 0;
		font: 700 1rem var(--code);
		white-space: nowrap;
		color: #0a0a0a;
		background: var(--stamp);
		border: 0;
		outline: 0.5rem solid var(--ground);
		padding: 0.75rem 1.5rem;
		cursor: pointer;
	}

	.go:hover {
		background: #fff;
	}

	.go:focus-visible {
		outline: 2px solid #fff;
	}

	.why {
		border-block: 1px solid var(--edge);
		padding: 0.75rem 1rem;
		min-height: 6.4rem;
	}

	.why a {
		margin-left: 1ch;
	}

	.ends {
		width: calc(100% - 22rem);
		margin-left: 15rem;
		padding-top: 0.75rem;
		font-size: 0.75rem;
		color: var(--ink-soft);
	}

	.ends p {
		display: flex;
		justify-content: space-between;
	}

	.ticks {
		position: relative;
		height: 1.5rem;
	}

	.ticks span {
		position: absolute;
		translate: -50% 0;
	}

	ol {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	li {
		margin: 0;
	}

	li button {
		display: grid;
		grid-template-columns: 13rem 1fr 5rem;
		align-items: center;
		gap: 1rem;
		width: 100%;
		padding: 0.5rem 1rem;
		font: inherit;
		font-size: 0.875rem;
		line-height: 1.35;
		text-align: left;
		color: inherit;
		background: none;
		border: 0;
		cursor: pointer;
	}

	li button:disabled {
		cursor: default;
	}

	li button:not(:disabled):hover,
	li button[aria-pressed='true'] {
		background: var(--raised);
	}

	li button:focus-visible {
		outline-offset: -2px;
	}

	li button[aria-pressed='true'] .name {
		color: var(--blood);
	}

	.rope {
		position: relative;
		height: 2.25rem;
		/* a line at each of the ticks, and one in the middle */
		background:
			linear-gradient(var(--ink-soft), var(--ink-soft)) 50% 0 / 1px 100% no-repeat,
			linear-gradient(var(--edge), var(--edge)) 0 0 / 1px 100% no-repeat,
			linear-gradient(var(--edge), var(--edge)) 100% 0 / 1px 100% no-repeat,
			linear-gradient(var(--edge), var(--edge)) 34.95% 0 / 1px 100% no-repeat,
			linear-gradient(var(--edge), var(--edge)) 65.05% 0 / 1px 100% no-repeat,
			linear-gradient(var(--edge), var(--edge)) 15.05% 0 / 1px 100% no-repeat,
			linear-gradient(var(--edge), var(--edge)) 84.95% 0 / 1px 100% no-repeat;
	}

	.rope i {
		position: absolute;
		top: 0.55rem;
		bottom: 0.55rem;
		transition: width 0.25s cubic-bezier(0.2, 1.6, 0.4, 1);
	}

	.right i {
		left: 50%;
		background: var(--print);
	}

	.left i {
		right: 50%;
		background: radial-gradient(circle at 50% 50%, #0a0a0a 0.55px, transparent 0.85px) 0 0 / 4px 4px, linear-gradient(270deg, #6d6a65, #c9c5bd 70%);
	}

	/* cut off with a gap, as it goes on far beyond the scale */
	.beyond i {
		clip-path: polygon(0 50%, 0.7rem 0, 1.6rem 0, 0.9rem 50%, 1.6rem 100%, 0.7rem 100%, 0 50%, 1.4rem 50%, 2.1rem 0, 100% 0, 100% 100%, 2.1rem 100%, 1.4rem 50%);
	}

	.beyond.right i {
		scale: -1 1;
	}

	/* a turn */
	.rope u {
		position: absolute;
		width: 4px;
		height: 4px;
		margin-left: -2px;
		background: var(--ink);
	}

	.verdict {
		text-align: right;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.verdict.blood {
		color: var(--blood);
	}

	.verdict small {
		display: block;
		font-weight: 400;
		font-size: 0.75rem;
		color: var(--ink-soft);
	}

	.about {
		border-top: 1px solid var(--edge);
		margin-top: 0.75rem !important;
		padding: 0.6rem 1rem;
		min-height: 4rem;
		font-size: 0.8125rem;
		color: var(--ink-soft);
	}

	@media (max-width: 48rem) {
		.ends {
			width: auto;
			margin-left: 0;
			padding-inline: 1rem;
		}

		li button {
			grid-template-columns: 1fr auto;
			gap: 0.25rem 1rem;
		}

		.rope {
			grid-row: 2;
			grid-column: 1 / -1;
		}

		.why {
			min-height: 9.5rem;
		}

		.corner p {
			padding-inline: 0.75rem;
			gap: 0.5rem;
			font-size: 0.8125rem;
		}

		.score {
			font-size: 5rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.rope i {
			transition: none;
		}
	}
</style>
