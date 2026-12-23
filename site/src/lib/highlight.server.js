import { createHighlighter } from 'shiki';

const highlighter = await createHighlighter({ themes: ['github-light-high-contrast', 'github-dark'], langs: ['svelte', 'js', 'css', 'bash'] });

/** Code as HTML. Unknown languages are shown as they are. */
export const highlight = (code, lang) =>
	highlighter.codeToHtml(code, {
		lang: highlighter.getLoadedLanguages().includes(lang) ? lang : 'text',
		themes: { light: 'github-light-high-contrast', dark: 'github-dark' }
	});
