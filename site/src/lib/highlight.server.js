import { createHighlighter } from 'shiki';
// from the repository of Blood, see THIRD_PARTY_NOTICES.md
import blood from './blood.tmLanguage.json';

const highlighter = await createHighlighter({ themes: ['github-light-high-contrast', 'github-dark'], langs: ['svelte', 'js', 'css', 'bash', { ...blood, name: 'blood' }] });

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
		themes: { light: 'github-light-high-contrast', dark: 'github-dark' },
		// comments are too faint on our ground, and the editor has this colour too
		colorReplacements: { 'github-dark': { '#6a737d': '#9aa4af' } }
	});

/** The same with a button, which needs `copy_buttons`. */
export const copyable = (code, lang) => `<div class="code">${highlight(code, lang)}<button type="button" class="copy" aria-live="polite">Copy</button></div>\n`;
