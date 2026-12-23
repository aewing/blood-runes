import { error } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { Marked } from 'marked';
import { highlight } from '#lib/highlight.server.js';
import { pages } from '#lib/pages.js';
import benchmark from '../../../../../bench/results.json';

const documents = import.meta.glob('../../../../../docs/*.md', { query: '?raw', import: 'default', eager: true });

const id_of = (/** @type {string} */ text) => text.toLowerCase().replace(/<[^>]+>|[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

const marked = new Marked({
	renderer: {
		heading({ tokens, depth }) {
			const text = this.parser.parseInline(tokens);
			return `<h${depth} id="${id_of(text)}">${text}</h${depth}>\n`;
		},
		code: ({ text, lang }) => highlight(text, lang),
		table(token) {
			const row = (cells, tag) => `<tr>${cells.map((cell) => `<${tag}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join('')}</tr>`;
			return `<div class="table"><table><thead>${row(token.header, 'th')}</thead><tbody>${token.rows.map((cells) => row(cells, 'td')).join('')}</tbody></table></div>\n`;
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

export function load({ params }) {
	const page = pages.find(({ slug }) => slug === params.page);
	const source = documents[`../../../../../docs/${params.page}.md`];
	if (!page || !source) error(404, 'There is no such page');
	return { page, html: marked.parse(source), benchmark: page.slug === 'benchmarks' ? benchmark : undefined };
}
