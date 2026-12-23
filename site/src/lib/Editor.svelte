<script>
	import { untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';

	/** @type {{ value: string, label: string, coloured: string, problems?: any[], monaco?: any, onfocus?: () => void, oninput?: () => void }} */
	let { value = $bindable(), label, coloured, problems = [], monaco = $bindable(), onfocus, oninput } = $props();

	const dark = new MediaQuery('prefers-color-scheme: dark');
	/** @type {HTMLTextAreaElement | undefined} */
	let field = $state();
	/** @type {HTMLElement | undefined} */
	let behind = $state();
	let view = $state.raw();
	/** Tab leaves the editor until something is typed, so nobody is caught in it. */
	let typing = false;

	/** What the first text looks like, until it is changed or Monaco is there. */
	// svelte-ignore state_referenced_locally
	const first = value;

	let asked = false;
	/** Loads Monaco. It is most of a megabyte, so only for those who go to the editor. */
	export function prepare() {
		// Monaco is not made for touch screens. A plain field works there, and wherever Monaco can't be loaded
		if (asked || matchMedia('(pointer: coarse)').matches) return;
		asked = true;
		import('./monaco.js').then(
			(module) => (monaco = module.monaco),
			() => (asked = false)
		);
	}

	function changed() {
		typing = true;
		view?.updateOptions({ tabFocusMode: false });
		oninput?.();
	}

	function left() {
		typing = false;
		view?.updateOptions({ tabFocusMode: true });
	}

	/** Without `untrack`, each key would make a new editor. */
	function attach(node) {
		return untrack(() => {
			const focused = document.activeElement === field;
			const [start, end] = [field?.selectionStart ?? 0, field?.selectionEnd ?? 0];
			const editor = monaco.editor.create(node, {
				value,
				language: 'svelte',
				theme: dark.current ? 'stone-dark' : 'stone-light',
				ariaLabel: label,
				tabFocusMode: !typing,
				automaticLayout: true,
				fixedOverflowWidgets: true,
				fontFamily: "'Source Code Pro Variable', ui-monospace, monospace",
				fontSize: 14.5,
				lineHeight: 23,
				lineNumbersMinChars: 3,
				minimap: { enabled: false },
				overviewRulerLanes: 0,
				padding: { top: 16, bottom: 16 },
				renderLineHighlight: 'line',
				renderLineHighlightOnlyWhenFocus: true,
				scrollBeyondLastLine: false,
				scrollbar: { alwaysConsumeMouseWheel: false, verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
				stickyScroll: { enabled: false },
				tabSize: 2,
				insertSpaces: false,
				detectIndentation: false,
				wordBasedSuggestions: 'off'
			});
			document.fonts.ready.then(() => monaco.editor.remeasureFonts());
			editor.onDidChangeModelContent(() => {
				if (editor.getValue() === value) return;
				value = editor.getValue();
				changed();
			});
			editor.onDidFocusEditorText(() => onfocus?.());
			editor.onDidBlurEditorWidget(left);
			if (focused) {
				const model = editor.getModel();
				editor.setSelection(monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(end)));
				editor.focus();
			}
			view = editor;
			return () => {
				view = undefined;
				editor.getModel()?.dispose();
				editor.dispose();
			};
		});
	}

	/** Another text from outside, which can be undone like something that was typed. */
	$effect(() => {
		if (!view || view.getValue() === value) return;
		view.executeEdits('example', [{ range: view.getModel().getFullModelRange(), text: value }]);
		view.pushUndoStop();
		view.setPosition({ lineNumber: 1, column: 1 });
		view.setScrollTop(0);
	});

	$effect(() => {
		monaco?.editor.setTheme(dark.current ? 'stone-dark' : 'stone-light');
	});

	/** What the compiler says, underlined where it says it. Its columns start at 0. */
	$effect(() => {
		if (!view) return;
		const markers = problems.map(({ start, end = start, message, code, error }) => ({
			severity: error ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
			startLineNumber: start?.line ?? 1,
			startColumn: (start?.column ?? 0) + 1,
			endLineNumber: end?.line ?? 1,
			endColumn: (end?.column ?? 0) + (start && end && start.line === end.line && start.column === end.column ? 2 : 1),
			message: message.split('\n')[0],
			code,
			source: 'blood-runes'
		}));
		monaco.editor.setModelMarkers(view.getModel(), 'blood-runes', markers);
	});

	function indent(event) {
		if (event.key !== 'Tab' || event.shiftKey || !typing) return;
		event.preventDefault();
		field.setRangeText('\t', field.selectionStart, field.selectionEnd, 'end');
		field.dispatchEvent(new Event('input', { bubbles: true }));
	}
</script>

{#if monaco}
	<div class="monaco" {@attach attach}></div>
{:else}
	<div class={['plain', { coloured: value === first }]}>
		<div class="behind" aria-hidden="true" bind:this={behind}>{@html coloured}</div>
		<textarea
			aria-label={label}
			spellcheck="false"
			autocapitalize="off"
			bind:this={field}
			bind:value
			onpointerenter={prepare}
			onfocus={() => {
				prepare();
				onfocus?.();
			}}
			onscroll={() => behind?.scrollTo(field.scrollLeft, field.scrollTop)}
			oninput={changed}
			onblur={left}
			onkeydown={indent}
		></textarea>
	</div>
{/if}

<style>
	.monaco,
	.plain {
		flex: 1;
		min-height: 0;
	}

	.plain {
		position: relative;
	}

	/* the lines of both are where Monaco will put them */
	textarea,
	.behind {
		position: absolute;
		inset: 0;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		margin: 0;
		border: 0;
		padding: 16px 1rem 16px 52px;
		font: 14.5px / 23px var(--code);
		tab-size: 2;
		white-space: pre;
	}

	textarea {
		resize: none;
		color: inherit;
		background: none;
	}

	.behind {
		visibility: hidden;
		overflow: hidden;
	}

	.behind :global(:is(pre, code)) {
		margin: 0;
		border: 0;
		padding: 0;
		background: none !important;
		font: inherit;
		overflow: visible;
	}

	.coloured .behind {
		visibility: visible;
	}

	.coloured textarea {
		color: transparent;
		caret-color: var(--ink);
	}

	textarea:focus-visible {
		outline-offset: -3px;
	}

	@media (pointer: coarse) {
		textarea,
		.behind {
			padding-left: 1rem;
			/* below 16px, phones zoom in */
			font-size: 1rem;
		}
	}
</style>
