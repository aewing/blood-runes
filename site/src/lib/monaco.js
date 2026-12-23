// The editor of the playground. It is large, so it is only imported in the browser, once the page is there.
import * as monaco from 'monaco-editor/editor';
import 'monaco-editor/features/bracketMatching/register';
import 'monaco-editor/features/clipboard/register';
import 'monaco-editor/features/comment/register';
import 'monaco-editor/features/contextmenu/register';
import 'monaco-editor/features/cursorUndo/register';
import 'monaco-editor/features/find/register';
import 'monaco-editor/features/folding/register';
import 'monaco-editor/features/gotoError/register';
import 'monaco-editor/features/hover/register';
import 'monaco-editor/features/indentation/register';
import 'monaco-editor/features/linesOperations/register';
import 'monaco-editor/features/multicursor/register';
import 'monaco-editor/features/toggleTabFocusMode/register';
import 'monaco-editor/features/wordHighlighter/register';
import 'monaco-editor/features/wordOperations/register';
import 'monaco-editor/languages/definitions/css/register';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { registerBlood } from 'monaco-blood';
import { javascript, scriptConfiguration, typescript } from './script-languages.js';
import { svelteConfiguration, svelteLanguage } from './svelte-language.js';

globalThis.MonacoEnvironment = { getWorker: () => new EditorWorker() };

registerBlood(monaco);
for (const [id, configuration, tokens] of [
	['javascript', scriptConfiguration, javascript],
	['typescript', scriptConfiguration, typescript],
	['svelte', svelteConfiguration, svelteLanguage]
]) {
	monaco.languages.register({ id });
	monaco.languages.setLanguageConfiguration(id, configuration);
	monaco.languages.setMonarchTokensProvider(id, tokens);
}

/** The colours that the code in the documents has too, on the ground of the page. */
const theme = (base, code, colors) => ({
	base,
	inherit: true,
	colors: {
		'editor.lineHighlightBorder': '#00000000',
		// brackets are as quiet as the text
		...Object.fromEntries([1, 2, 3, 4, 5, 6].map((level) => [`editorBracketHighlight.foreground${level}`, `#${code.text}`])),
		'editorBracketHighlight.unexpectedBracket.foreground': `#${code.text}`,
		'editorGutter.background': colors['editor.background'],
		...colors
	},
	rules: Object.entries({
		'': code.text,
		comment: code.comment,
		keyword: code.keyword,
		'keyword.flow': code.keyword,
		'keyword.constant': code.constant,
		string: code.string,
		number: code.constant,
		regexp: code.string,
		annotation: code.function,
		type: code.function,
		'type.identifier': code.function,
		function: code.function,
		'variable.interpolation': code.constant,
		tag: code.tag,
		'attribute.name': code.function,
		'attribute.value': code.string,
		// the base themes name these with their language, so this has to as well
		'attribute.value.number.css': code.constant,
		'attribute.value.unit.css': code.constant,
		'attribute.value.hex.css': code.constant,
		delimiter: code.text,
		'delimiter.html': code.text,
		operator: code.keyword
	}).map(([token, foreground]) => ({ token, foreground }))
});
monaco.editor.defineTheme(
	'stone-light',
	theme(
		'vs',
		{ text: '1d1b20', comment: '66707b', keyword: 'a0111f', constant: '023b95', string: '032563', function: '622cbc', tag: '024c1a' },
		{
			'editor.background': '#ffffff',
			'editor.foreground': '#1d1b20',
			'editorLineNumber.foreground': '#74717e',
			'editorLineNumber.activeForeground': '#1d1b20',
			'editor.lineHighlightBackground': '#f6f5f8',
			'editor.selectionBackground': '#f3cfc8',
			'editorCursor.foreground': '#a81a04'
		}
	)
);
monaco.editor.defineTheme(
	'stone-dark',
	theme(
		'vs-dark',
		{ text: 'e1e4e8', comment: '9aa4af', keyword: 'f97583', constant: '79b8ff', string: '9ecbff', function: 'b392f0', tag: '85e89d' },
		{
			'editor.background': '#1c1a1f',
			'editor.foreground': '#ebe9ef',
			'editorLineNumber.foreground': '#8b909c',
			'editorLineNumber.activeForeground': '#ebe9ef',
			'editor.lineHighlightBackground': '#242228',
			'editor.selectionBackground': '#6b2e22',
			'editorCursor.foreground': '#ff7658'
		}
	)
);

export { monaco };
