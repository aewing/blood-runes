<script>
	import { mount, tick, unmount } from 'svelte';
	import Example from './Example.svelte';

	/** @type {{ example: string, first: Record<'js' | 'server' | 'css', string> }} */
	let { example, first } = $props();

	const tabs = { result: 'Result', js: 'Browser', server: 'Server', css: 'CSS' };

	// svelte-ignore state_referenced_locally
	let source = $state(example);
	let tab = $state('result');
	/** @type {undefined | { js?: string, server?: string, css?: string, warnings?: string[], error?: string, time?: number }} */
	let result = $state.raw();
	let status = $state('');
	/** @type {HTMLElement | undefined} */
	let stage = $state();

	/** @type {Promise<any[]> | undefined} */
	let loading;
	/** The compiler and the runtime of Svelte. Both are only loaded when something is changed. */
	function load() {
		if (!loading) {
			status = 'Loading the compiler…';
			loading = Promise.all([import('blood-runes'), import('svelte/internal/client')]);
			loading.then(
				() => (status = ''),
				() => {
					status = 'The compiler could not be loaded. Check the connection, then change something to try again.';
					loading = undefined;
				}
			);
		}
		return loading;
	}

	let running = 0;
	async function update() {
		const run = ++running;
		const [{ compile }, runtime] = await load();
		if (run !== running) return;
		const options = { filename: 'App.svelte', discloseVersion: false };
		try {
			const start = performance.now();
			const { js, css, warnings } = compile(source, options);
			const time = performance.now() - start;
			const server = compile(source, { ...options, generate: 'server' }).js.code;
			result = { js: js.code, css: css?.code ?? '', server, time, warnings: warnings.map((warning) => `${warning.message.split('\n')[0]} (line ${warning.start?.line ?? 1})`) };
		} catch (error) {
			const line = error.start ? ` (line ${error.start.line})` : '';
			result = { error: `${error.message.split('\n')[0]}${line}` };
		}
		await tick();
		if (run === running) await show(runtime);
	}

	/** @type {undefined | (() => void)} */
	let stop;
	/** Runs the component in the page. */
	async function show(runtime) {
		stop?.();
		stop = undefined;
		if (!stage || !result?.js) return;
		stage.textContent = '';
		// a module made from text can't import, so it gets the runtime this way. This page has set it up already
		globalThis.__svelte_runtime = runtime;
		const code = result.js.replace("import 'svelte/internal/init-operations';\n", '').replace(/^import \* as \$ from 'svelte\/internal\/client';$/m, 'const $ = globalThis.__svelte_runtime;');
		if (/^import\b/m.test(code)) {
			stage.textContent = 'This component imports something, so it can be compiled here but not run.';
			return;
		}
		const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
		const style = document.createElement('style');
		style.textContent = result.css ?? '';
		document.head.append(style);
		let component;
		stop = () => {
			style.remove();
			if (component) unmount(component);
		};
		try {
			const { default: App } = await import(/* @vite-ignore */ url);
			component = mount(App, { target: stage });
		} catch (error) {
			stage.textContent = `It stopped with an error: ${error.message}`;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	$effect(() => () => stop?.());

	function indent(event) {
		if (event.key !== 'Tab' || event.shiftKey || !event.target.dataset.typing) return;
		event.preventDefault();
		event.target.setRangeText('\t', event.target.selectionStart, event.target.selectionEnd, 'end');
		event.target.dispatchEvent(new Event('input', { bubbles: true }));
	}

	function move(event) {
		const names = Object.keys(tabs);
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (!step) return;
		tab = names[(names.indexOf(tab) + step + names.length) % names.length];
		event.currentTarget.querySelector(`#tab-${tab}`).focus();
	}
</script>

<div class="playground">
	<label class="editor">
		<span>App.svelte</span>
		<!-- Tab leaves the field until something is typed, so nobody is caught in it -->
		<textarea
			spellcheck="false"
			autocapitalize="off"
			bind:value={source}
			onfocus={() => load().catch(() => {})}
			oninput={(event) => {
				event.currentTarget.dataset.typing = 'yes';
				update().catch(() => {});
			}}
			onblur={(event) => delete event.currentTarget.dataset.typing}
			onkeydown={indent}
		></textarea>
	</label>

	<div class="output">
		<div class="tabs" role="tablist" aria-label="What to show" tabindex="-1" onkeydown={move}>
			{#each Object.entries(tabs) as [name, label] (name)}
				<button role="tab" id="tab-{name}" aria-selected={tab === name} aria-controls="panel" tabindex={tab === name ? 0 : -1} onclick={() => (tab = name)}>{label}</button>
			{/each}
		</div>
		<div class="panel" id="panel" role="tabpanel" aria-labelledby="tab-{tab}" tabindex="0">
			{#if result?.error}
				<p class="error">{result.error}</p>
			{:else if tab !== 'result'}
				{#if result}
					<pre>{result[tab] || 'This component has no styles.'}</pre>
				{:else}
					{@html first[tab]}
				{/if}
			{/if}
			<div class="stage" hidden={tab !== 'result' || !!result?.error}>
				{#if result}
					<div bind:this={stage}></div>
				{:else}
					<Example />
				{/if}
			</div>
		</div>
		<p class="status" aria-live="polite">
			{#if status}
				{status}
			{:else if result?.time !== undefined}
				Compiled in {result.time.toFixed(1)} ms.
				{#if result.warnings?.length}{result.warnings.join(' ')}{/if}
			{:else if !result}
				Change the component to compile it in this page.
			{/if}
		</p>
	</div>
</div>

<style>
	.playground {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		height: 35rem;
		background: var(--raised);
		border: 1px solid var(--edge);
	}

	.editor,
	.output {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	.output {
		border-left: 1px solid var(--edge);
	}

	.editor span,
	.tabs {
		display: flex;
		align-items: stretch;
		height: 2.75rem;
		background: var(--sunk);
		flex: none;
	}

	.editor span {
		align-items: center;
		padding: 0 1rem;
		font-weight: 600;
	}

	textarea {
		flex: 1;
		border: 0;
		padding: 1rem;
		resize: none;
		color: inherit;
		background: none;
		line-height: 1.55;
		tab-size: 2;
		white-space: pre;
	}

	textarea:focus-visible {
		outline-offset: -3px;
	}

	.tabs button {
		font: inherit;
		color: var(--ink-soft);
		background: none;
		border: 0;
		border-bottom: 3px solid transparent;
		padding: 3px 1rem 0;
		cursor: pointer;
	}

	.tabs button:hover {
		color: var(--ink);
	}

	.tabs button[aria-selected='true'] {
		color: var(--ink);
		font-weight: 600;
		background: var(--raised);
		border-bottom-color: var(--blood);
	}

	.tabs button:focus-visible,
	.panel:focus-visible {
		outline-offset: -3px;
	}

	.panel {
		flex: 1;
		overflow: auto;
		padding: 1rem;
	}

	pre {
		margin: 0;
		tab-size: 2;
	}

	.error {
		margin: 0;
		color: var(--blood);
	}

	.status {
		margin: 0;
		padding: 0.5rem 1rem;
		border-top: 1px solid var(--edge);
		color: var(--ink-soft);
		font-size: 0.9375rem;
	}

	@media (max-width: 48rem) {
		.playground {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: 22rem 22rem;
			height: auto;
		}

		.output {
			border-left: 0;
			border-top: 1px solid var(--edge);
		}

		.tabs button {
			padding-inline: 0.75rem;
		}
	}
</style>
