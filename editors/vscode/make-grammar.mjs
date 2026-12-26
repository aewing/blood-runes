// Writes the grammars in `syntaxes`. The one of Blood is the site's.
import fs from 'node:fs';

const script = (language, scope) => ({
	begin: `(?i)(<)(script)(?=[^>]*\\slang\\s*=\\s*["']?${language}\\b)`,
	...embedded(scope, 'script')
});
const style = (language, scope) => ({ begin: `(?i)(<)(style)(?=[^>]*\\slang\\s*=\\s*["']?${language}\\b)`, ...embedded(scope, 'style') });
function embedded(scope, tag) {
	return {
		beginCaptures: { 1: { name: 'punctuation.definition.tag.begin.svelte' }, 2: { name: 'entity.name.tag.svelte' } },
		end: `(?i)(</)(${tag})\\s*(>)`,
		endCaptures: { 1: { name: 'punctuation.definition.tag.begin.svelte' }, 2: { name: 'entity.name.tag.svelte' }, 3: { name: 'punctuation.definition.tag.end.svelte' } },
		name: `meta.${tag}.svelte`,
		patterns: [
			{ begin: '\\G', end: '(>)', endCaptures: { 1: { name: 'punctuation.definition.tag.end.svelte' } }, patterns: [{ include: '#attributes' }] },
			{ begin: `(?i)(?<=>)(?!</${tag})`, end: `(?i)(?=</${tag})`, contentName: scope, patterns: [{ include: scope }] }
		]
	};
}
const braces = { 1: { name: 'punctuation.section.embedded.begin.svelte' } };
const closing = { 1: { name: 'punctuation.section.embedded.end.svelte' } };
const expression = [{ include: 'source.ts#expression' }];

const svelte = {
	name: 'Svelte',
	scopeName: 'source.svelte',
	patterns: [{ include: '#scripts' }, { include: '#styles' }, { include: '#comment' }, { include: '#template' }],
	repository: {
		scripts: { patterns: [script('blood', 'source.blood'), script('(?:ts|typescript)', 'source.ts'), { begin: '(?i)(<)(script)(?=[\\s>]|$)', ...embedded('source.js', 'script') }] },
		styles: { patterns: [style('scss', 'source.css.scss'), style('less', 'source.css.less'), { begin: '(?i)(<)(style)(?=[\\s>]|$)', ...embedded('source.css', 'style') }] },
		comment: { begin: '<!--', end: '-->', name: 'comment.block.svelte' },
		template: { patterns: [{ include: '#blocks' }, { include: '#tags' }, { include: '#expression' }, { include: '#entities' }] },
		entities: { match: '&(?:#[xX][\\da-fA-F]+|#\\d+|[a-zA-Z]\\w*);', name: 'constant.character.entity.svelte' },
		blocks: {
			patterns: [
				{ match: '(\\{)\\s*(/)(if|each|await|key|snippet)\\s*(\\})', captures: { 1: braces[1], 2: { name: 'keyword.control.svelte' }, 3: { name: 'keyword.control.svelte' }, 4: closing[1] } },
				{
					begin: '(\\{)\\s*(#|:)(if|else if|else|each|await|then|catch|key|snippet)\\b',
					beginCaptures: { ...braces, 2: { name: 'keyword.control.svelte' }, 3: { name: 'keyword.control.svelte' } },
					end: '(\\})',
					endCaptures: closing,
					patterns: [{ match: '(?<=[\\s)\\]}])(as|then|catch)(?=\\s+[\\w$\\[{])', name: 'keyword.control.svelte' }, ...expression, { match: ',', name: 'punctuation.separator.svelte' }]
				},
				{
					begin: '(\\{)\\s*(@)(html|render|const|debug|attach)\\b',
					beginCaptures: { ...braces, 2: { name: 'keyword.control.svelte' }, 3: { name: 'keyword.control.svelte' } },
					end: '(\\})',
					endCaptures: closing,
					patterns: expression
				}
			]
		},
		expression: { begin: '(\\{)', beginCaptures: braces, end: '(\\})', endCaptures: closing, contentName: 'meta.embedded.expression.svelte', patterns: expression },
		tags: {
			begin: '(</?)(?:(svelte)(:)([a-z]+)|([A-Z][\\w$.]*|[a-z_$][\\w$]*\\.[\\w$.]+)|([a-zA-Z][\\w:.-]*))',
			beginCaptures: {
				1: { name: 'punctuation.definition.tag.begin.svelte' },
				2: { name: 'keyword.control.svelte' },
				3: { name: 'punctuation.definition.keyword.svelte' },
				4: { name: 'entity.name.tag.svelte' },
				5: { name: 'support.class.component.svelte' },
				6: { name: 'entity.name.tag.svelte' }
			},
			end: '(/?>)',
			endCaptures: { 1: { name: 'punctuation.definition.tag.end.svelte' } },
			patterns: [{ include: '#attributes' }]
		},
		attributes: {
			patterns: [
				{ include: '#blocks' },
				{ include: '#expression' },
				{ begin: '/\\*', end: '\\*/', name: 'comment.block.svelte' },
				{
					match: '(bind|on|use|transition|in|out|animate|class|style|let)(:)([\\w$-]+)((?:\\|\\w+)*)',
					captures: { 1: { name: 'keyword.control.svelte' }, 2: { name: 'punctuation.definition.keyword.svelte' }, 3: { name: 'entity.other.attribute-name.svelte' }, 4: { name: 'entity.other.attribute-name.svelte' } }
				},
				{
					begin: '(=)\\s*(")',
					beginCaptures: { 1: { name: 'punctuation.separator.key-value.svelte' }, 2: { name: 'string.quoted.double.svelte' } },
					end: '"',
					endCaptures: { 0: { name: 'string.quoted.double.svelte' } },
					contentName: 'string.quoted.double.svelte',
					patterns: [{ include: '#expression' }, { include: '#entities' }]
				},
				{
					begin: "(=)\\s*(')",
					beginCaptures: { 1: { name: 'punctuation.separator.key-value.svelte' }, 2: { name: 'string.quoted.single.svelte' } },
					end: "'",
					endCaptures: { 0: { name: 'string.quoted.single.svelte' } },
					contentName: 'string.quoted.single.svelte',
					patterns: [{ include: '#expression' }, { include: '#entities' }]
				},
				{ match: '(=)\\s*([^\\s"\'{>=]+)', captures: { 1: { name: 'punctuation.separator.key-value.svelte' }, 2: { name: 'string.unquoted.svelte' } } },
				{ match: '=', name: 'punctuation.separator.key-value.svelte' },
				{ match: '[^\\s"\'{}<>/=]+', name: 'entity.other.attribute-name.svelte' }
			]
		}
	}
};

/** For those who keep the grammar of the official extension. */
const injection = {
	scopeName: 'source.svelte.blood',
	injectionSelector: 'L:source.svelte -comment -meta.script.svelte -source.js -source.ts',
	patterns: [script('blood', 'source.blood')],
	repository: { attributes: { patterns: [{ match: '[^\\s"\'=>]+', name: 'entity.other.attribute-name.svelte' }, { match: '("[^"]*"|\'[^\']*\')', name: 'string.quoted.svelte' }] } }
};

const write = (name, grammar) => fs.writeFileSync(new URL(`syntaxes/${name}.tmLanguage.json`, import.meta.url), `${JSON.stringify(grammar, null, '\t')}\n`);
write('svelte', svelte);
write('svelte-blood', injection);
fs.copyFileSync(new URL('../../site/src/lib/blood.tmLanguage.json', import.meta.url), new URL('syntaxes/blood.tmLanguage.json', import.meta.url));
