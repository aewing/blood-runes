<script>
	import Meta from '#lib/Meta.svelte';
	import { resolve } from '$app/paths';
	import Bars from '#lib/Bars.svelte';
	import Playground from '#lib/Playground.svelte';
	import { repository } from '#lib/pages.js';

	let { data } = $props();
	const { about, results } = $derived(data.benchmark);
	const times = (/** @type {string} */ key) => ({ svelte: results[key].svelte.median, runes: results[key].runes.median });
	const faster = $derived((results.client.svelte.median / results.client.runes.median).toFixed(1));
</script>

<Meta
	type="website"
	title="the Svelte 5 compiler, written in Blood"
	description="A port of the Svelte 5 compiler to Blood. The same JavaScript and CSS as Svelte's own compiler, byte for byte, in about a quarter of the time."
/>

<main id="content">
	<section class="intro">
		<h1>The Svelte 5 compiler, written in Blood</h1>
		<div>
			<p>The same JavaScript and CSS as Svelte's own compiler, byte for byte, in about a quarter of the time. It plugs into the Vite and SvelteKit apps you already have.</p>
			<p class="links">
				<a class="main" href={resolve('/docs/getting-started/')}>Get started</a>
				<a href={repository}>Read the code</a>
			</p>
		</div>
	</section>

	<Playground example={data.example} first={data.first} />

	<section class="speed">
		<div>
			<h2>{faster} times as fast on real components</h2>
			<p>{about.files.toLocaleString('en')} components from six published libraries, each compiled once in a new process, as a build does. Both compilers gave the same code for every one of them.</p>
			<p><a href={resolve('/docs/benchmarks/')}>How this was measured</a></p>
		</div>
		<Bars
			rows={[
				{ label: 'For the browser', ...times('client') },
				{ label: 'For the server', ...times('server') },
				{ label: 'Folder to folder with the native command, 1 thread', ...times('one_thread') }
			]}
		/>
	</section>

	<section class="facts">
		<div>
			<h2>Checked against Svelte</h2>
			<p>Svelte's compiler is the judge of every result, on whole and on broken files. Svelte's own tests pass with this compiler for every component in runes mode. <a href={resolve('/docs/checks/')}>See the checks</a></p>
		</div>
		<div>
			<h2>Its own code</h2>
			<p>Parsers, analysis, output and source maps are all written in Blood, in one WebAssembly file. Svelte's compiler is neither used nor installed.</p>
		</div>
		<div>
			<h2>Before you use it</h2>
			<p>It is new, and has not been tried in many real apps. Components always have runes mode, so <code>export let</code> and <code>$:</code> are errors. <a href={resolve('/docs/differences/')}>See what differs</a></p>
		</div>
	</section>
</main>

<style>
	main {
		max-width: 76rem;
		margin: 0 auto;
		padding: 0 1.5rem;
	}

	.intro {
		display: grid;
		grid-template-columns: 3fr 2fr;
		align-items: end;
		gap: 1.5rem 4rem;
		padding: 3.5rem 0 3rem;
	}

	h1 {
		font-size: clamp(2.75rem, 6.5vw, 5rem);
		line-height: 0.95;
	}

	.intro p {
		margin: 0;
		font-size: 1.1875rem;
	}

	.intro .links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem 1.5rem;
		margin-top: 1.25rem;
	}

	.main {
		/* cut like the edge of the stone */
		clip-path: polygon(0.6rem 0, 100% 0, 100% calc(100% - 0.6rem), calc(100% - 0.6rem) 100%, 0 100%, 0 0.6rem);
		padding: 0.625rem 1.5rem;
		background: #a81a04;
		color: #fff;
		font-weight: 600;
		text-decoration: none;
	}

	.main:hover {
		background: #8e1400;
	}

	.main:focus-visible {
		outline: none;
		box-shadow: inset 0 0 0 3px #fff;
	}

	h2 {
		font-size: 1.75rem;
	}

	section p {
		margin: 0.75rem 0 0;
	}

	.speed {
		display: grid;
		grid-template-columns: 2fr 3fr;
		gap: 2rem 4rem;
		padding: 5rem 0 4rem;
	}

	.speed h2 {
		font-size: 2.5rem;
	}

	.facts {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 2rem 3rem;
		border-top: 1px solid var(--edge);
		padding-top: 2.5rem;
	}

	@media (max-width: 56rem) {
		.intro,
		.speed,
		.facts {
			grid-template-columns: minmax(0, 1fr);
		}

		.intro {
			padding-top: 1.5rem;
		}
	}
</style>
