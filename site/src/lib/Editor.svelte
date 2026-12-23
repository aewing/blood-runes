<script>
	import { onMount, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';

	/** @type {{ value: string, label: string, problems?: any[], monaco?: any, onfocus?: () => void, oninput?: () => void }} */
	let { value = $bindable(), label, problems = [], monaco = $bindable(), onfocus, oninput } = $props();

	const dark = new MediaQuery('prefers-color-scheme: dark');
	/** @type {HTMLTextAreaElement | undefined} */
	let field = $state();
	let view = $state.raw();
	/** Tab leaves the editor until something is typed, so nobody is caught in it. */
	let typing = false;

	onMount(() => {
		// Monaco is not made for touch screens. A plain field works there, and wherever Monaco can't be loaded
		if (matchMedia('(pointer: coarse)').matches) return;
		import('./monaco.js').then(
			(module) => (monaco = module.monaco),
			() => {}
		);
	});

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
				scrollbar: { alwaysConsumeMouseWheel: false },
				stickyScroll: { enabled: false },
				tabSize: 2,
				insertSpaces: false,
				detectIndentation: false,
				wordBasedSuggestions: 'off'
			});
			document.fonts.ready.then(() => monaco.editor.remeasureFonts());
			editor.onDidChangeModelContent(() => {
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
	<textarea aria-label={label} spellcheck="false" autocapitalize="off" bind:this={field} bind:value {onfocus} oninput={changed} onblur={left} onkeydown={indent}></textarea>
{/if}

<style>
	.monaco,
	textarea {
		flex: 1;
		min-height: 0;
	}

	/* its lines are where Monaco will put them */
	textarea {
		border: 0;
		padding: 16px 1rem 16px 58px;
		resize: none;
		color: inherit;
		background: none;
		font: 14.5px / 23px var(--code);
		tab-size: 2;
		white-space: pre;
	}

	textarea:focus-visible {
		outline-offset: -3px;
	}

	@media (pointer: coarse) {
		textarea {
			padding-left: 1rem;
			/* below 16px, phones zoom in */
			font-size: 1rem;
		}
	}
</style>
