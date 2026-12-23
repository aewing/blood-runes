import type { AST, Namespace } from './ast.js';

export type { AST } from './ast.js';

/** The version of Svelte whose compiler this one equals. The runtime of the app must fit it. */
export const VERSION: string;

/** Compiles a component into a JavaScript module. Components always have runes mode. */
export function compile(source: string, options: CompileOptions): CompileResult;

/** Compiles a `.svelte.js` or `.svelte.ts` file, which can have runes, into a JavaScript module. */
export function compileModule(source: string, options: ModuleCompileOptions): CompileResult;

/** Parses a component. Without `modern` the tree has the form that it had in Svelte 4. */
export function parse(source: string, options: ParseOptions & { modern: true }): AST.Root;
export function parse(source: string, options?: ParseOptions): Record<string, any>;

/** Parses a stylesheet. */
export function parseCss(source: string): AST.CSS.StyleSheetFile;

/** Writes a tree from `parse` with `modern: true`, or a part of one, as the source of a component. */
export function print(ast: AST.SvelteNode, options?: PrintOptions): { code: string; map: any };

/** Runs preprocessors over the markup and over what is inside `<script>` and `<style>`. */
export function preprocess(
	source: string,
	preprocessor: PreprocessorGroup | PreprocessorGroup[],
	options?: { filename?: string }
): Promise<Processed>;

/**
 * Rewrites a component from before Svelte 5 to use runes, event attributes and snippets, as well as that
 * can be done without knowing the rest of the app.
 */
export function migrate(source: string, options?: { filename?: string; use_ts?: boolean }): { code: string };

/** @deprecated Always fails, as in Svelte 5. Use `walk` from `estree-walker` or `zimmerframe`. */
export function walk(): never;

/** Thrown when the compiler stops on a bug of its own, rather than on a mistake in the component. */
export class InternalError extends Error {}

export interface ModuleCompileOptions {
	/** Adds checks and messages for development. The default is `false`. */
	dev?: boolean;
	/** Whether the code is for the browser or the server. With `false` there are only warnings. The default is `'client'`. */
	generate?: 'client' | 'server' | false;
	/** Shown in messages and source maps. */
	filename?: string;
	/** Taken off the start of `filename`, so that the output does not show it. The default is the working directory. */
	rootDir?: string;
	/** Says which warnings to keep. */
	warningFilter?: (warning: Warning) => boolean;
	experimental?: {
		/** Allows `await` in components. */
		async?: boolean;
		/**
		 * Renders to something other than the DOM. `true` lets components choose a renderer with
		 * `<svelte:options customRenderer="…" />`. A string names the module of the default one, and a function
		 * can give each file another, or `null` for the DOM.
		 */
		customRenderer?: true | string | ((options: { filename: string }) => string | null);
	};
}

export interface CompileOptions extends ModuleCompileOptions {
	/** The name of the function in the output. The default comes from `filename`. */
	name?: string;
	/** Makes a custom element. The default is `false`. */
	customElement?: boolean | ((options: { filename: string }) => boolean);
	/** @deprecated Has no effect in runes mode. */
	accessors?: boolean;
	/** @deprecated Has no effect in runes mode. */
	immutable?: boolean;
	/** The kind of elements that a component without a clear one has. The default is `'html'`. */
	namespace?: Namespace;
	/**
	 * `'external'` gives the styles in the result, and `'injected'` puts them into the JavaScript, as custom
	 * elements always do. The default is `'external'`.
	 */
	css?: 'injected' | 'external' | ((options: { filename: string }) => 'injected' | 'external');
	/** Gives the class that scopes the styles. The default is `svelte-` with a hash of `filename`, or else of the styles. */
	cssHash?: CssHashGetter;
	/** Keeps HTML comments. The default is `false`. */
	preserveComments?: boolean;
	/** Keeps white space as it is written. The default is `false`. */
	preserveWhitespace?: boolean;
	/** How elements are made: from HTML, or one by one, for pages that forbid `innerHTML`. The default is `'html'`. */
	fragments?: 'html' | 'tree';
	/**
	 * Whether components have runes mode or legacy mode, the syntax of Svelte 4. By default, a component
	 * that uses runes has runes mode, and every other one has legacy mode.
	 */
	runes?: boolean | undefined | ((options: { filename: string }) => boolean | undefined);
	/** Tells the page which version of Svelte it has. The default is `true`. */
	discloseVersion?: boolean;
	/** @deprecated For apps that are not done with moving to Svelte 5. */
	compatibility?: {
		/** With `4`, components are classes, as they were in Svelte 4. The default is `5`. */
		componentApi?: 4 | 5;
	};
	/** The source map of a preprocessor, which the one of the result is joined with. */
	sourcemap?: object | string;
	/** Where the JavaScript goes, for the paths in its source map. */
	outputFilename?: string;
	/** Where the CSS goes, for the paths in its source map. */
	cssOutputFilename?: string;
	/** Lets a component be replaced while the app runs. The default is `false`. */
	hmr?: boolean;
	/** Whether `ast` in the result has the form of Svelte 5. The default is `false`. */
	modernAst?: boolean;
}

export type CssHashGetter = (options: {
	name: string;
	filename: string;
	css: string;
	hash: (input: string) => string;
}) => string;

export interface ParseOptions {
	/** @deprecated Has no effect. */
	filename?: string;
	/** Goes on after mistakes where it can, for editors. */
	loose?: boolean;
	/** Whether the tree has the form of Svelte 5. The default is `false`. */
	modern?: boolean;
}

export interface CompileResult {
	js: {
		code: string;
		map: SourceMap;
	};
	/** The styles, unless there are none or they are in the JavaScript. */
	css: null | {
		code: string;
		map: SourceMap;
		/** Whether some of the rules are for the whole page. */
		hasGlobal: boolean;
	};
	/** The program of a component with `<script lang="blood">`, which `blood-runes/vite` builds. */
	blood?: { name: string; code: string };
	warnings: Warning[];
	metadata: {
		/** Whether it was compiled in runes mode, and not in legacy mode. */
		runes: boolean;
	};
	/** The tree of the component after compiling. It is `null` for a module. */
	ast: any;
}

export interface SourceMap {
	version: number;
	file: string;
	names: string[];
	sources: string[];
	sourcesContent?: string[];
	mappings: string;
	/** The map as JSON. */
	toString(): string;
	/** The map as a `data:` URL. */
	toUrl(): string;
}

/** What warnings and errors have. */
export interface Diagnostic {
	code: string;
	message: string;
	stack?: string;
	filename?: string;
	start?: Location;
	end?: Location;
	/** Where it is, in characters from the start of the file. */
	position?: [start: number, end: number];
	/** The lines around it. */
	frame?: string;
}

export interface Warning extends Diagnostic {}

/** What `compile`, `compileModule`, `parse` and `parseCss` throw for a mistake in the source or the options. */
export interface CompileError extends Diagnostic {}

export interface Location {
	line: number;
	column: number;
	character: number;
}

export interface PrintOptions {
	/** The comments to write before a node of a script or an expression. */
	getLeadingComments?: (node: any) => Comment[] | undefined;
	/** The comments to write after a node of a script or an expression. */
	getTrailingComments?: (node: any) => Comment[] | undefined;
	/** What one step to the right is. The default is a tab. */
	indent?: string;
}

export interface Comment {
	type: 'Line' | 'Block';
	value: string;
	start?: number;
	end?: number;
}

/** What a preprocessor gives. Without a result the code stays as it was. */
export interface Processed {
	code: string;
	/** From the new code to the old. */
	map?: string | object;
	/** Other files that the result depends on. */
	dependencies?: string[];
	/** The attributes that a script or style gets instead of its own. */
	attributes?: Record<string, string | boolean>;
	toString?: () => string;
}

/** Changes a whole component. */
export type MarkupPreprocessor = (options: {
	content: string;
	filename?: string;
}) => Processed | void | Promise<Processed | void>;

/** Changes what is inside a script or style. */
export type Preprocessor = (options: {
	content: string;
	attributes: Record<string, string | boolean>;
	/** The whole component. */
	markup: string;
	filename?: string;
}) => Processed | void | Promise<Processed | void>;

export interface PreprocessorGroup {
	name?: string;
	markup?: MarkupPreprocessor;
	style?: Preprocessor;
	script?: Preprocessor;
}
