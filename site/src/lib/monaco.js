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
import { palette } from './palette.js';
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

const { ground, text, comment, keyword, string, name, quiet } = palette;
monaco.editor.defineTheme('blood', {
	base: 'vs-dark',
	inherit: true,
	colors: {
		'editor.background': ground,
		'editor.foreground': text,
		'editorGutter.background': ground,
		'editorLineNumber.foreground': '#827e77',
		'editorLineNumber.activeForeground': name,
		'editor.lineHighlightBackground': '#151413',
		'editor.lineHighlightBorder': '#00000000',
		'editor.selectionBackground': '#5c1a25',
		'editorCursor.foreground': keyword,
		// brackets are as quiet as the text
		...Object.fromEntries([1, 2, 3, 4, 5, 6].map((level) => [`editorBracketHighlight.foreground${level}`, quiet])),
		'editorBracketHighlight.unexpectedBracket.foreground': quiet
	},
	rules: Object.entries({
		'': text,
		comment,
		keyword,
		'keyword.flow': keyword,
		'keyword.constant': keyword,
		string,
		number: string,
		regexp: string,
		annotation: name,
		type: name,
		'type.identifier': name,
		function: name,
		'variable.interpolation': string,
		tag: name,
		'attribute.name': quiet,
		'attribute.name.css': name,
		'attribute.value': string,
		// the base theme names these with their language, so this has to as well
		'attribute.value.number.css': string,
		'attribute.value.unit.css': string,
		'attribute.value.hex.css': string,
		delimiter: quiet,
		'delimiter.html': quiet,
		operator: quiet
	}).map(([token, colour]) => ({ token, foreground: colour.slice(1) }))
});

export { monaco };
