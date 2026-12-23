<script>
	import Meta from '#lib/Meta.svelte';
	import { resolve } from '$app/paths';
	import Bars from '#lib/Bars.svelte';
	import Playground from '#lib/Playground.svelte';
	import { repository } from '#lib/pages.js';

	let { data } = $props();
	const { about, results, build } = $derived(data.benchmark);
	const times = (/** @type {string} */ key) => ({ svelte: results[key].svelte.median, runes: results[key].runes.median });
	const seconds = (/** @type {{ median: number }} */ { median }) => (median / 1000).toFixed(1);
</script>

<Meta
	type="website"
	title="the Svelte 5 compiler, written in Blood"
	description="A faster compiler for Svelte 5 components in runes mode. It gives the same code as Svelte's own compiler, and works with Vite and SvelteKit."
/>

<main id="content">
	<section class="intro">
		<h1>The Svelte 5 compiler, written in Blood</h1>
		<div>
			<p>Use it in a Vite or SvelteKit app in place of <code>svelte/compiler</code>. It gives the same code, byte for byte, and builds finish sooner. It needs components in runes mode, with <code>$state</code> and <code>$props</code>.</p>
			<p class="links">
				<a class="main" href={resolve('/docs/getting-started/')}>Get started</a>
				<a href={repository}>Read the code</a>
			</p>
		</div>
	</section>

	<Playground example={data.example} first={data.first} />

	<section class="speed">
		<div>
			<h2>A build in {seconds(build.whole.runes)} seconds instead of {seconds(build.whole.svelte)}</h2>
			<p>That is a whole Vite build of {build.files} components from four published libraries, and both compilers gave the same bundle. The other bars are for the compiler alone, on {about.files.toLocaleString('en')} components. A small app builds quickly with either.</p>
			<p><a href={resolve('/docs/benchmarks/')}>How this was measured</a></p>
		</div>
		<Bars
			rows={[
				{ label: 'A whole build', svelte: build.whole.svelte.median, runes: build.whole.runes.median },
				{ label: 'Compiling for the browser', ...times('client') },
				{ label: 'Compiling for the server', ...times('server') }
			]}
		/>
	</section>

	<section class="facts">
		<div>
			<h2>Checked against Svelte</h2>
			<p>For every change, both compilers run on thousands of components, and one different character is a failure. Svelte's own tests then run the results. <a href={resolve('/docs/checks/')}>See the checks</a></p>
		</div>
		<div>
			<h2>Written by an AI</h2>
			<p>Claude, Anthropic's coding agent, wrote this compiler, directed by a person. Its JavaScript parser started from <a href="https://github.com/terror/ichor">ichor</a>'s. <a href={resolve('/docs/questions/')}>Why you might trust it, and other questions</a></p>
		</div>
		<div>
			<h2>Before you use it</h2>
			<p>Version 0.1 has been used in few real apps. Components with <code>export let</code> or <code>$:</code> are errors, also those in your libraries. <a href={resolve('/docs/differences/')}>See what differs</a></p>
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
