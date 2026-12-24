import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { Marked } from 'marked';
import { copyable, highlight } from '#lib/highlight.server.js';
import { pages } from '#lib/pages.js';
import benchmark from '../../../../../bench/results.json';
import duel from '../../../../../bench/blood.json';

const documents = import.meta.glob('../../../../../docs/*.md', { query: '?raw', import: 'default', eager: true });

const id_of = (/** @type {string} */ text) => text.toLowerCase().replace(/<[^>]+>|[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

// GitHub shows a link to the file of an example. Here its source is on the page, and it runs.
const sources = import.meta.glob('../../../../../docs/examples/*.svelte', { query: '?raw', import: 'default', eager: true });
const EXAMPLE = /^examples\/(\w+)\.svelte$/;
// The numbers of the benchmark are a table here.
const RESULTS = '../bench/results.json';
const DUEL = '../bench/blood.json';

const marked = new Marked({
	walkTokens(token) {
		if (token.type === 'text' && !token.tokens) token.text = token.text.replace(/(\w)(?:'|&#39;)(?=\w)/g, '$1’');
	},
	renderer: {
		paragraph({ tokens }) {
			const link = tokens.length === 1 && tokens[0].type === 'link' ? tokens[0].href : '';
			if (link === RESULTS) return '<!--results-->';
			if (link === DUEL) return '<!--duel-->';
			const name = link.match(EXAMPLE)?.[1];
			return name ? `<!--example ${name}-->` : `<p>${this.parser.parseInline(tokens)}</p>\n`;
		},
		heading({ tokens, depth }) {
			const text = this.parser.parseInline(tokens);
			if (depth === 1) return `<h1>${text}</h1>\n`;
			const id = id_of(text);
			return `<h${depth} id="${id}"><a href="#${id}">${text}</a></h${depth}>\n`;
		},
		code: ({ text, lang }) => copyable(text, lang),
		table(token) {
			const row = (cells, tag) => `<tr>${cells.map((cell) => `<${tag}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join('')}</tr>`;
			return `<div class="table" tabindex="0"><table><thead>${row(token.header, 'th')}</thead><tbody>${token.rows.map((cells) => row(cells, 'td')).join('')}</tbody></table></div>\n`;
		},
		link({ href, tokens }) {
			// links between the documents also work on GitHub
			const page = href.match(/^([\w-]+)\.md(#.*)?$/);
			if (page && !pages.some(({ slug }) => slug === page[1])) throw new Error(`there is no page ${href}`);
			return `<a href="${page ? resolve(`/docs/${page[1]}/`) + (page[2] ?? '') : href}">${this.parser.parseInline(tokens)}</a>`;
		}
	}
});

export const entries = () => pages.map(({ slug }) => ({ page: slug }));

/** Splits a page where examples are. */
const parts_of = (/** @type {string} */ html) =>
	html.split(/<!--(?:example )?(\w+)-->/).map((text, i) => {
		if (i % 2 === 0) return { html: text };
		if (text === 'results') return { benchmark };
		if (text === 'duel') return { duel };
		const source = sources[`../../../../../docs/examples/${text}.svelte`];
		if (!source) throw new Error(`there is no example ${text}`);
		return { example: text, html: highlight(source.trim(), 'svelte') };
	});

export function load({ params }) {
	const page = pages.find(({ slug }) => slug === params.page);
	const source = documents[`../../../../../docs/${params.page}.md`];
	if (!page || !source) error(404, 'There is no such page');
	const html = marked.parse(source);
	const sections = [...html.matchAll(/<h2 id="([^"]+)"><a [^>]+>(.*?)<\/a>/g)].map(([, id, title]) => ({ id, title }));
	// the title and the first paragraph are above the rest
	const [start, heading, lead] = html.match(/^<h1>(.*?)<\/h1>\s*<p>(.*?)<\/p>\s*/s) ?? error(500, `${params.page}.md has to start with a title and a paragraph`);
	return { page, heading, lead, parts: parts_of(html.slice(start.length)), sections };
}
