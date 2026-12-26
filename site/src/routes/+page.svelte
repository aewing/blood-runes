<script>
	import Meta from '#lib/Meta.svelte';
	import { resolve } from '$app/paths';
	import Bars from '#lib/Bars.svelte';
	import Dots from '#lib/Dots.svelte';
	import Playground from '#lib/Playground.svelte';
	import Race from '#lib/Race.svelte';
	import Rune from '#lib/Rune.svelte';
	import Tabs from '#lib/Tabs.svelte';
	import { copy_buttons } from '#lib/copy.js';
	import { repository } from '#lib/pages.js';
	import logo from '../../../assets/logo-dark.svg';

	let { data } = $props();
	const { about, results, build } = $derived(data.benchmark);
	const tools = $derived(data.tools);
	const whole = (/** @type {number} */ time) => `${time} s`;
	const race = (/** @type {string} */ key, /** @type {string} */ tab, /** @type {string} */ text) => ({ tab, text, svelte: results[key].svelte.median, runes: results[key].runes.median });
	const races = $derived({
		client: race('client', 'browser', 'the speed of Svelte’s own compiler, when it compiles components for the browser.'),
		server: race('server', 'server', 'the speed of Svelte’s own compiler, when it compiles components for the server.'),
		folder: race('folder', 'native', `the speed of Svelte’s own compiler, with the native command on ${about.machine.match(/\d+ threads/)?.[0]}. Svelte’s runs on one.`)
	});
	let chosen = $state('client');
	const times = $derived((races[chosen].svelte / races[chosen].runes).toFixed(1));
	const seconds = (/** @type {number} */ time) => `${(time / 1000).toFixed(1)} s`;
	let setup = $state('sveltekit');

	/** @type {import('svelte').Component | undefined} */
	let Numbers = $state.raw();
	/** Loads the component in Blood, with its program, when it is nearly in view. */
	function near(/** @type {HTMLElement} */ node) {
		const watch = new IntersectionObserver(
			async ([entry]) => {
				if (!entry.isIntersecting) return;
				watch.disconnect();
				Numbers = (await import('../../../docs/examples/Numbers.svelte')).default;
			},
			{ rootMargin: '600px' }
		);
		watch.observe(node);
		return () => watch.disconnect();
	}
</script>

<Meta
	type="website"
	title="the Svelte 5 compiler, rebuilt in Blood"
	description="A stupidly fast Svelte 5 compiler, type checker and language server. The same output as Svelte's own compiler, byte for byte, at almost four times the speed."
/>

<main id="content" {@attach copy_buttons}>
	<section class="intro band">
		<div class="stone"><Rune /></div>
		<div class="text">
			<img src={logo} alt="" width="518" height="128" />
			<h1 class="hidden">Blood Runes: the Svelte 5 compiler, rebuilt in Blood</h1>
			<p class="lead">
				a <a class="stamp" href="#speed">stupidly fast</a> Svelte 5 compiler.<br />
				<a class="stamp" href="#same">byte for byte</a> the same output as the original.<br />
				rebuilt in <a class="stamp" href="#blood">Blood</a>.
			</p>
			<p>works with Vite and SvelteKit. your components stay as they are.</p>
			{@html data.install}
			<p class="links">
				<a href={resolve('/docs/getting-started/')}>get started</a>
				<a class="arrow" href={repository}>GitHub</a>
			</p>
		</div>
	</section>

	<section class="band rail" id="speed">
		<div class="side">
			<h2>Stupidly fast</h2>
			<p><span class="stamp">{times}×</span> {races[chosen].text}</p>
			<p><a href={resolve('/docs/benchmarks/')}>all the benchmarks</a></p>
		</div>
		<div>
			<Race files={about.files} {races} bind:chosen />
			<div class="bars">
				<Bars
					rows={[
						{ label: `Vite build, ${build.files} components`, svelte: build.whole.svelte.median, runes: build.whole.runes.median, show: seconds },
						{ label: 'start the compiler', svelte: results.start.svelte.median, runes: results.start.runes.median, show: (time) => `${Math.round(time)} ms` },
						{ label: 'peak memory', svelte: results.memory.svelte.median, runes: results.memory.runes.median, show: (size) => `${Math.round(size)} MB` }
					]}
				/>
			</div>
		</div>
	</section>

	<section class="band rail" id="same">
		<div class="side">
			<h2>Zero differences</h2>
			<p>we compiled <b>191,944</b> components from <b>3,225</b> npm packages with both compilers.</p>
			<p>code, styles, source maps, warnings, errors: <span class="stamp">identical</span></p>
			<p>Svelte’s own test suites run on every change.</p>
			<p><a href={resolve('/docs/checks/')}>how it is tested</a></p>
		</div>
		<div>
			<p class="try">every dot is an npm package. <span>the zero is how many came out different.</span></p>
			<Dots />
		</div>
	</section>

	<section class="band rail" id="types">
		<div class="side">
			<h2>Types, in seconds</h2>
			<p><span class="stamp">{Math.round(tools.windmill.svelte / tools.windmill.runes)}×</span> the speed of <code>svelte-check</code>, in an app with 2,239 components.</p>
			<p><code>runes check</code> takes its place in your scripts and on CI. <code>runes lsp</code> does the same work in your editor, as you type.</p>
			<p><a href={resolve('/docs/type-checking/')}>type checking</a><br /><a href={resolve('/docs/editors/')}>VS Code, Neovim and others</a></p>
		</div>
		<div>
			{@html data.check}
			<div class="bars">
				<Bars
					title="tools"
					rows={[
						{ label: 'check Windmill', ...tools.windmill, show: whole },
						{ label: 'check Immich', ...tools.immich, show: whole },
						{ label: 'errors after a key', ...tools.key, show: (time) => `${time.toLocaleString('en')}\u00a0ms` },
						{ label: 'memory in the editor', ...tools.memory, show: (size) => `${size.toLocaleString('en')}\u00a0MB` }
					]}
				/>
			</div>
			<p class="note">Windmill and Immich are open source apps. ours ran with <code>tsrs</code>, a port of TypeScript 7 to Rust. the docs have the other combinations.</p>
		</div>
	</section>

	<section class="band" id="playground">
		<div class="across">
			<h2>Try it here</h2>
			<p>the whole compiler runs in this page, as WebAssembly. <span>edit the component.</span></p>
		</div>
		<Playground examples={data.examples} first={data.first} />
	</section>

	<section class="band rail" id="setup">
		<div class="side">
			<h2>One option</h2>
			<p>install it, pass it to the plugin, and every build, test and hot reload uses it.</p>
			<p>made for Svelte {data.version} and Vite 8. runes and the Svelte 4 syntax both work.</p>
			<p><a href={resolve('/docs/getting-started/')}>getting started</a></p>
		</div>
		<div>
			<Tabs tabs={{ sveltekit: 'SvelteKit', vite: 'Vite' }} bind:value={setup} label="Your setup" panel="setup-code" />
			<div class="setup" id="setup-code" role="tabpanel" aria-labelledby="setup-code-{setup}">{@html data.configs[setup]}</div>
		</div>
	</section>

	<section class="band rail" id="blood">
		<div class="side">
			<h2>Scripts in Blood</h2>
			<p>write <code>lang="blood"</code> and the script of your component becomes typed WebAssembly. runes, bindings and hot reload still work.</p>
			<p>this one sorts up to a million numbers as you drag, at <span class="stamp">{data.numbers_speed.toFixed(1)}×</span> the speed of the same component in JavaScript.</p>
			<p><a href="{resolve('/docs/blood-components/')}#speed">see where Blood wins, and where it loses</a></p>
		</div>
		<div>
			<p class="try">a component in Blood, live. <span>drag a slider.</span></p>
			<div class="live">
				<div class="source" role="region" aria-label="The source of the component">{@html data.numbers}</div>
				<div class="running" {@attach near}>{#if Numbers}<Numbers />{/if}</div>
			</div>
		</div>
	</section>
</main>

<style>
	section {
		padding-block: 4.5rem;
	}

	h2 {
		font-size: 1.3em;
	}

	section p {
		margin: 0.9rem 0 0;
		text-wrap: pretty;
	}

	.intro {
		position: relative;
		margin-top: -4.5rem;
		padding-block: 7.5rem 7rem;
		overflow: hidden;
	}

	.side code {
		white-space: nowrap;
	}

	.intro .text {
		position: relative;
		max-width: 41rem;
	}

	.intro img {
		display: block;
		width: min(26rem, 100%);
		height: auto;
		margin-left: -0.4rem;
	}

	.lead {
		margin-top: 2.25rem;
		font-size: clamp(1rem, 0.75rem + 1vw, 1.3125rem);
		line-height: 1.75;
	}

	.lead + p {
		margin: 1.25rem 0 1.75rem;
		color: var(--ink-soft);
	}

	.links {
		display: flex;
		gap: 3ch;
	}

	.stone {
		position: absolute;
		top: 2.25rem;
		left: calc(50% + 2.5rem);
		width: 42rem;
	}

	.rail {
		display: grid;
		grid-template-columns: 16.25rem minmax(0, 1fr);
		gap: 2rem 3.4rem;
	}

	.side p,
	.across p,
	.try {
		color: var(--ink-soft);
	}

	.side :is(b, code),
	:is(.across, .try) span {
		color: var(--ink);
		font-weight: 400;
	}

	.side .stamp {
		font-weight: 700;
	}

	.try {
		margin: 0 0 1.6rem;
	}

	section .note {
		margin-top: 1.25rem;
		color: var(--ink-soft);
		font-size: 0.875em;
	}

	.bars {
		margin-top: 2.5rem;
	}

	.across {
		margin-bottom: 1.75rem;
	}

	.across p {
		margin-top: 0.5rem;
	}

	.setup {
		margin-top: 1.4rem;
	}

	.live {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 24.5rem;
		gap: 2rem;
	}

	.source {
		max-height: 32rem;
		overflow: hidden;
		mask: linear-gradient(#000 75%, transparent);
		font-size: 0.875em;
	}

	/* nothing to scroll to: the page about Blood components has all of it */
	.source :global(.shiki) {
		overflow: hidden;
	}

	/* as high as what will be there */
	.running {
		min-height: 25rem;
	}

	.running :global {
		label {
			margin-bottom: 1.25rem;
		}

		input {
			width: 100%;
			height: 1.5rem;
			accent-color: var(--stamp);
		}

		.bars {
			margin: 0 0 1.25rem;
			color: var(--stamp);
			border-bottom: 1px solid var(--edge);
		}

		dl {
			color: var(--ink-soft);
		}

		dd {
			color: var(--ink);
		}
	}

	@media (max-width: 75rem) {
		.stone {
			left: 54%;
			width: 36rem;
		}
	}

	@media (max-width: 60rem) {
		.rail {
			grid-template-columns: minmax(0, 1fr);
		}

		.side {
			max-width: 38rem;
		}

		.intro {
			padding-top: 6rem;
		}

		/* the words need the width, so the stone comes after them */
		.stone {
			position: relative;
			order: 1;
			top: auto;
			left: auto;
			width: min(30rem, 100%);
			margin: 0 auto -3rem;
		}

		.intro {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			padding-bottom: 1rem;
		}
	}

	@media (max-width: 48rem) {
		:is(.intro, #types) :global(.shiki) {
			white-space: pre-wrap;
		}

		section {
			padding-block: 3rem;
		}

		.live {
			grid-template-columns: minmax(0, 1fr);
		}

		.running {
			order: -1;
		}

		.source {
			max-height: 20rem;
		}
	}
</style>
