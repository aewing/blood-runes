<script>
	import Meta from '#lib/Meta.svelte';
	import { resolve } from '$app/paths';
	import Bars from '#lib/Bars.svelte';
	import Playground from '#lib/Playground.svelte';
	import { copy_buttons } from '#lib/copy.js';
	import { repository } from '#lib/pages.js';

	let { data } = $props();
	const { about, results, build } = $derived(data.benchmark);
	const times = (/** @type {string} */ key) => ({ svelte: results[key].svelte.median, runes: results[key].runes.median });
	const seconds = (/** @type {{ median: number }} */ { median }) => (median / 1000).toFixed(1);
</script>

<Meta
	type="website"
	title="the Svelte 5 compiler, written in Blood"
	description="A faster Svelte 5 compiler for Vite and SvelteKit. It generates the same code as Svelte's own compiler in about a quarter of the time."
/>

<main id="content">
	<section class="intro">
		<h1>The Svelte&nbsp;5 compiler, written in Blood</h1>
		<div>
			<p>Blood Runes replaces <code>svelte/compiler</code> in your Vite or SvelteKit app. It generates the same code, byte for byte, in about a quarter of the time. You don’t have to change your components.</p>
			<p class="links">
				<a class="main" href={resolve('/docs/getting-started/')}>Get started</a>
				<a href={repository}>View the source</a>
			</p>
		</div>
	</section>

	<Playground example={data.example} first={data.first} />

	<section class="speed">
		<div>
			<h2>A {seconds(build.whole.svelte)}-second build now takes {seconds(build.whole.runes)}</h2>
			<p>We built an app with {build.files} components from four published libraries. Both compilers gave the same bundle. The other bars show the compiler alone, on {about.files.toLocaleString('en')} components.</p>
			<p>The more components your app has, the more you gain. A small app builds quickly with either compiler.</p>
			<p><a href={resolve('/docs/benchmarks/')}>See all the benchmarks</a></p>
		</div>
		<Bars
			rows={[
				{ label: 'The whole build', svelte: build.whole.svelte.median, runes: build.whole.runes.median },
				{ label: 'Compiling for the browser', ...times('client') },
				{ label: 'Compiling for the server', ...times('server') }
			]}
		/>
	</section>

	<section class="setup" {@attach copy_buttons}>
		<div>
			<h2>One package, one option</h2>
			<p>Install it next to Svelte, then pass it to the plugin in your Vite config. If you change your mind, remove the option and you are back on Svelte’s compiler.</p>
			<p>You need Svelte {data.version} and Vite 8. <a href={resolve('/docs/getting-started/')}>Getting started</a> has the details, and the setup without SvelteKit.</p>
		</div>
		<div>
			{@html data.install}
			{@html data.config}
		</div>
	</section>

	<section class="facts">
		<div>
			<h2>Tested on 191,944 components</h2>
			<p>They come from 3,225 npm packages, and nearly half of them use the Svelte 4 syntax. Both compilers gave identical results for every one. Each change to Blood Runes also has to pass Svelte’s own tests.</p>
			<p><a href={resolve('/docs/checks/')}>How it is tested</a></p>
		</div>
		<div>
			<h2>What is Blood?</h2>
			<p><a href="https://github.com/anomalyco/blood">Blood</a> is a new typed language that compiles to native code and WebAssembly. Blood Runes comes as WebAssembly, so you don’t have to install Blood. If you do, you can also write components in it, which is still experimental.</p>
			<p><a href={resolve('/docs/blood-components/')}>Try a Blood component</a></p>
		</div>
		<div>
			<h2>Written by an AI</h2>
			<p>Claude, Anthropic’s coding agent, wrote this compiler, directed by a person. Only the JavaScript parser started from other code, <a href="https://github.com/terror/ichor">ichor</a>. You can check the result: it has to match what Svelte’s compiler gives.</p>
			<p><a href={resolve('/docs/questions/')}>Why trust it, and other questions</a></p>
		</div>
		<div>
			<h2>It is brand new</h2>
			<p>The first commit is from 22 December 2026, and we don’t know of any app that uses it in production. It supports one version of Svelte at a time, so an update may have to wait for us.</p>
			<p><a href={resolve('/docs/differences/')}>Where it differs from Svelte</a></p>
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
		font-size: clamp(2.375rem, 6.5vw, 5rem);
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

	.setup {
		display: grid;
		grid-template-columns: 2fr 3fr;
		gap: 2rem 4rem;
		border-top: 1px solid var(--edge);
		padding: 4rem 0 3rem;
	}

	.setup h2 {
		font-size: 2.5rem;
	}

	.facts {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 3rem 4rem;
		border-top: 1px solid var(--edge);
		padding-top: 4rem;
	}

	.facts p {
		max-width: 36rem;
	}

	@media (max-width: 56rem) {
		.intro,
		.speed,
		.setup,
		.facts {
			grid-template-columns: minmax(0, 1fr);
		}

		.intro {
			padding-top: 1.5rem;
		}
	}
</style>
