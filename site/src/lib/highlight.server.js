import { createHighlighter } from 'shiki';
// from the repository of Blood, see THIRD_PARTY_NOTICES.md
import blood from './blood.tmLanguage.json';
import { palette } from './palette.js';

/** Red for the words of the language, white for names, and the rest is quiet. */
const theme = {
	name: 'blood',
	type: 'dark',
	fg: palette.text,
	bg: palette.ground,
	settings: Object.entries({
		comment: palette.comment,
		'keyword, storage, storage.type, keyword.operator, constant.language, variable.language, punctuation.definition.template-expression': palette.keyword,
		'string, constant.numeric, constant.other, constant.character, support.constant, keyword.other.unit': palette.string,
		'entity.name, support.function, support.class, support.type, meta.property-name': palette.name,
		'entity.other.attribute-name': palette.quiet,
		'punctuation, meta.brace, keyword.operator.type.annotation, keyword.operator.expression, keyword.operator.assignment, keyword.operator.arithmetic, keyword.operator.relational, storage.type.function.arrow': palette.quiet
	}).map(([scope, foreground]) => ({ scope: scope.split(', '), settings: { foreground } }))
};

const highlighter = await createHighlighter({ themes: [theme], langs: ['svelte', 'js', 'css', 'bash', 'powershell', 'lua', { ...blood, name: 'blood' }] });

/** Code as HTML. Unknown languages are shown as they are. */
export function highlight(code, lang) {
	const script = lang === 'svelte' && /(<script lang="blood">\n)(.*?)(?=\n<\/script>)/s.exec(code);
	if (!script) return colored(code, lang);
	// the grammar for Svelte would read a script in Blood as JavaScript
	const start = script.index + script[1].length;
	const parts = [colored(code.slice(0, start - 1), lang), colored(script[2], 'blood'), colored(code.slice(start + script[2].length + 1), lang)];
	const lines = parts.map((html) => html.slice(html.indexOf('<code>') + 6, html.lastIndexOf('</code>')));
	return `${parts[0].slice(0, parts[0].indexOf('<code>') + 6)}${lines.join('\n')}</code></pre>`;
}

const colored = (code, lang) =>
	highlighter.codeToHtml(code, {
		lang: highlighter.getLoadedLanguages().includes(lang) ? lang : 'text',
		theme: 'blood'
	});

/** The same with a button, which needs `copy_buttons`. */
export const copyable = (code, lang) => `<div class="code">${highlight(code, lang)}<button type="button" class="copy" aria-live="polite">Copy</button></div>\n`;
