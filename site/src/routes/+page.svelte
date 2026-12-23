<script>
	import Meta from '#lib/Meta.svelte';
	import { resolve } from '$app/paths';
	import Bars from '#lib/Bars.svelte';
	import Playground from '#lib/Playground.svelte';
	import Stone from '#lib/Stone.svelte';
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
	<section class="intro band">
		<div class="text">
			<h1>The Svelte&nbsp;5 compiler, written in Blood</h1>
			<p>Blood Runes replaces <code>svelte/compiler</code> in your Vite or SvelteKit app. It generates the same code, byte for byte, in about a quarter of the time. You don’t have to change your components.</p>
			<p class="links">
				<a class="main" href={resolve('/docs/getting-started/')}>Get started</a>
				<a href={repository}>View the source</a>
			</p>
		</div>
		<div class="stone"><Stone /></div>
	</section>

	<div class="try band"><Playground examples={data.examples} first={data.first} /></div>

	<section class="speed band">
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

	<section class="proof band">
		<h2>The same result, every time</h2>
		<dl>
			<div><dt>components compiled with both compilers</dt><dd>191,944</dd></div>
			<div><dt>npm packages that they come from</dt><dd>3,225</dd></div>
			<div><dt>differences in code, styles, source maps, warnings or errors</dt><dd>0</dd></div>
		</dl>
		<p>Nearly half of these components use the Svelte 4 syntax. Each change to Blood Runes also has to pass Svelte’s own tests. <a href={resolve('/docs/checks/')}>How it is tested</a></p>
	</section>

	<section class="setup band" {@attach copy_buttons}>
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

	<section class="facts band">
		<h2>Before you decide</h2>
		<div>
			<h3>It is brand new</h3>
			<p>The first commit is from 22 December 2026, and we don’t know of any app that uses it in production. It supports one version of Svelte at a time, so an update may have to wait for us.</p>
			<p><a href={resolve('/docs/differences/')}>Where it differs from Svelte</a></p>
		</div>
		<div>
			<h3>An AI wrote it</h3>
			<p>Claude, Anthropic’s coding agent, wrote this compiler, directed by a person. Only the JavaScript parser started from other code, <a href="https://github.com/terror/ichor">ichor</a>. You can check the result: it has to match what Svelte’s compiler gives.</p>
			<p><a href={resolve('/docs/questions/')}>Why trust it, and other questions</a></p>
		</div>
		<div>
			<h3>Blood is a language</h3>
			<p><a href="https://github.com/anomalyco/blood">Blood</a> is new and typed, and compiles to native code and WebAssembly. Blood Runes comes as WebAssembly, so you don’t have to install Blood. If you do, you can also write components in it, which is still experimental.</p>
			<p><a href={resolve('/docs/blood-components/')}>Try a Blood component</a></p>
		</div>
	</section>
</main>

<style>
	section p {
		margin: 1rem 0 0;
	}

	h2 {
		font-size: clamp(2rem, 4vw, 2.75rem);
	}

	.intro {
		position: relative;
		overflow: hidden;
		padding-block: clamp(2.5rem, 7vw, 6rem) 15rem;
		color: #fff;
		background: var(--field);
	}

	.text {
		position: relative;
		z-index: 1;
		max-width: 44rem;
	}

	h1 {
		font-size: clamp(2.5rem, 6.5vw, 4.75rem);
		line-height: 0.98;
	}

	.intro p {
		max-width: 34rem;
		margin-top: 1.5rem;
		font-size: 1.1875rem;
	}

	.intro a {
		color: inherit;
	}

	.intro :focus-visible {
		outline-color: #fff;
	}

	.links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem 1.5rem;
	}

	.intro .main {
		padding: 0.625rem 1.5rem;
		border-radius: 4px;
		background: #fff;
		color: #8a1402;
		font-weight: 600;
		text-decoration: none;
	}

	.intro .main:hover {
		background: #ffe3dc;
	}

	.stone {
		position: absolute;
		top: -3rem;
		left: calc(50% + 6rem);
		width: 40rem;
	}

	/* The playground lies half on the red field. */
	.try {
		position: relative;
		margin-top: -9rem;
	}

	.speed,
	.setup {
		display: grid;
		grid-template-columns: 2fr 3fr;
		gap: 2rem 5rem;
		padding-block: 6rem;
	}

	.proof {
		padding-block: 5rem;
		color: #ebe9ef;
		background: var(--slab);
	}

	.proof h2 {
		color: #fff;
	}

	.proof dl {
		display: grid;
		grid-template-columns: 2fr 1.4fr 1.4fr;
		gap: 2rem 4rem;
		margin: 2.5rem 0;
	}

	.proof dl div {
		display: flex;
		flex-direction: column-reverse;
		justify-content: flex-end;
	}

	.proof dd {
		margin: 0;
		font: 600 clamp(3.5rem, 8vw, 6rem) / 0.9 var(--display);
		font-variant-numeric: lining-nums;
		color: #fff;
	}

	.proof dt {
		max-width: 17rem;
		margin-top: 0.75rem;
		color: #c1bdca;
	}

	.proof p {
		max-width: 42rem;
	}

	.proof a {
		color: #ff8a70;
	}

	.facts {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 2.5rem 4rem;
		padding-block: 5rem 2rem;
		border-top: 1px solid var(--edge);
	}

	.facts h2 {
		grid-column: 1 / -1;
	}

	h3 {
		font-size: 1.625rem;
	}

	.facts p {
		max-width: 36rem;
	}

	@media (max-width: 72rem) {
		.intro p {
			max-width: min(34rem, 54vw);
		}

		.stone {
			left: 63%;
			width: 32rem;
		}
	}

	@media (max-width: 64rem) {
		.facts {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 56rem) {
		.speed,
		.setup {
			grid-template-columns: minmax(0, 1fr);
			padding-block: 4rem;
		}

		.proof dl {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	/* Text needs the whole width here, so the stone looks in from the corner below it. */
	@media (max-width: 48rem) {
		.intro {
			padding-bottom: 20rem;
		}

		.intro p {
			max-width: 34rem;
		}

		.stone {
			top: auto;
			bottom: -1.5rem;
			left: 24%;
			width: 21rem;
		}

		.try {
			margin-top: -7rem;
		}
	}
</style>
