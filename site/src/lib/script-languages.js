import { language as js } from 'monaco-editor/languages/definitions/javascript/javascript';
import { conf, language as ts } from 'monaco-editor/languages/definitions/typescript/typescript';

export const scriptConfiguration = conf;

/** Monaco's rules, and two that it lacks: a word after a dot is no keyword, as in `$.get(x)`, and calls have a colour. */
const refine = (language) => ({
	...language,
	tokenizer: {
		...language.tokenizer,
		common: [
			[/(\.)(#?[\w$]+)(?=\s*\()/, ['delimiter', 'function']],
			[/(\.)(#?[a-z_$][\w$]*)/, ['delimiter', 'identifier']],
			[/[a-z_$][\w$]*(?=\s*\()/, { cases: { '@keywords': 'keyword', '@default': 'function' } }],
			...language.tokenizer.common
		]
	}
});

export const javascript = refine(js);
export const typescript = refine(ts);
