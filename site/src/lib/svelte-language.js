import { conf, language as html } from 'monaco-editor/languages/definitions/html/html';
import { javascript as js } from './script-languages.js';

/** `<` and `>` are no pair here: they are in `a < b` and `=>` too. */
export const svelteConfiguration = { ...conf, brackets: [['<!--', '-->'], ['{', '}'], ['[', ']'], ['(', ')']] };

const bracket = 'delimiter.bracket';

/**
 * Svelte for Monaco's tokenizer. The rules for JavaScript are included, so that what is between
 * braces can have braces, strings and templates of its own. Scripts and styles are left to their languages.
 * @type {import('monaco-editor').languages.IMonarchLanguage}
 */
export const svelteLanguage = {
	...js,
	defaultToken: '',
	tokenPostfix: '.svelte',
	tokenizer: {
		...js.tokenizer,
		root: [
			[/<!--/, 'comment', '@htmlComment'],
			[/(<!)(doctype)/, ['delimiter', { token: 'tag', next: '@tag' }]],
			[/(<)(script)(?=[\s/>]|$)/, ['delimiter', { token: 'tag', next: '@script.javascript' }]],
			[/(<)(style)(?=[\s/>]|$)/, ['delimiter', { token: 'tag', next: '@style' }]],
			// a component: a capital letter, or a member such as `menu.Item`
			[/(<\/?)([A-Z][\w$.]*|[a-z_$][\w$]*\.[\w$.]+)/, ['delimiter', { token: 'type.identifier', next: '@tag' }]],
			[/(<\/?)([a-zA-Z][\w:.-]*)/, ['delimiter', { token: 'tag', next: '@tag' }]],
			{ include: '@braces' },
			[/&(?:#[xX][\da-fA-F]+|#\d+|[a-zA-Z]\w*);/, 'string.escape'],
			[/[^<{&]+|[<&]/, '']
		],
		htmlComment: html.tokenizer.comment,

		// `{#if …}`, `{:else}`, `{/if}`, `{@html …}` and `{expression}`
		braces: [
			[/(\{)(\s*)([#:/@][a-z]+)/, [bracket, '', { token: 'keyword.flow', next: '@block' }]],
			[/\{/, bracket, '@bracketCounting']
		],
		block: [
			[/\}/, bracket, '@pop'],
			[/\{/, bracket, '@bracketCounting'],
			// words of the block. As in `promise.then(…)` they are names after a dot
			[/(\.)(then|catch)(?=\s*\()/, ['delimiter', 'function']],
			[/(?:as|then|catch|if)(?=\s+[\w$[{(!'"`]|\s*\})/, 'keyword.flow'],
			// the index before a key: `{#each items as item, i (item.id)}`
			[/[\w$]+(?=\s+\([^()]*\)\s*\})/, 'identifier'],
			{ include: '@common' }
		],

		tag: [[/\/?>/, 'delimiter', '@pop'], { include: '@attributes' }],
		attributes: [
			[/\s+/, ''],
			[/\/\*/, 'comment', '@comment'],
			[/\/\/.*$/, 'comment'],
			{ include: '@braces' },
			[/(bind|on|use|transition|in|out|animate|class|style|let)(:)(?=[\w$-])/, ['keyword', 'delimiter']],
			[/(=)(\s*)([^\s"'{>][^\s{>]*)/, ['delimiter', '', 'attribute.value']],
			[/=/, 'delimiter'],
			[/"/, 'attribute.value', '@valueDouble'],
			[/'/, 'attribute.value', '@valueSingle'],
			[/\|/, 'delimiter'],
			[/[^\s=>{}"'/|]+/, 'attribute.name'],
			[/./, '']
		],
		valueDouble: [[/"/, 'attribute.value', '@pop'], { include: '@braces' }, [/[^"{]+/, 'attribute.value']],
		valueSingle: [[/'/, 'attribute.value', '@pop'], { include: '@braces' }, [/[^'{]+/, 'attribute.value']],

		// `$S2` is the language of the script
		script: [
			[/(lang)(\s*=\s*)(["']?(?:ts|typescript)["']?)(?=[\s/>]|$)/, ['attribute.name', 'delimiter', { token: 'attribute.value', switchTo: '@script.typescript' }]],
			[/(lang)(\s*=\s*)(["']?blood["']?)(?=[\s/>]|$)/, ['attribute.name', 'delimiter', { token: 'attribute.value', switchTo: '@script.blood' }]],
			[/\/>/, 'delimiter', '@pop'],
			[/>/, { token: 'delimiter', switchTo: '@scriptText', nextEmbedded: '$S2' }],
			{ include: '@attributes' }
		],
		scriptText: [[/<\/script(?=\s*>)/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }]],
		style: [
			[/\/>/, 'delimiter', '@pop'],
			[/>/, { token: 'delimiter', switchTo: '@styleText', nextEmbedded: 'css' }],
			{ include: '@attributes' }
		],
		styleText: [[/<\/style(?=\s*>)/, { token: '@rematch', next: '@pop', nextEmbedded: '@pop' }]]
	}
};
