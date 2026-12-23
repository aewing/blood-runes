import * as ours from 'blood-runes';
import { blood } from 'blood-runes/vite';
import type * as theirs from 'svelte/compiler';

// The types fit where those of Svelte do. tests/types.sh checks this file.

// what vite-plugin-svelte takes
const compiler: Pick<typeof theirs, 'compile' | 'compileModule' | 'preprocess'> = ours;
// everything else
const rest: Pick<typeof theirs, 'parse' | 'parseCss' | 'print' | 'migrate' | 'VERSION' | 'walk'> = ours;
const back: Pick<typeof ours, 'compile' | 'compileModule' | 'preprocess' | 'parse' | 'print' | 'migrate'> = {} as typeof theirs;

const root: ours.AST.Root = ours.parse('<p>hello</p>', { modern: true });
const theirRoot: theirs.AST.Root = {} as any as ours.AST.Root;
const old = ours.parse('<p>hello</p>').html;
const result = ours.compile('<p>hello</p>', { filename: 'A.svelte', cssHash: ({ hash, css }) => hash(css), generate: 'server' });
const url: string = result.js.map.toUrl();
const group: ours.PreprocessorGroup = { script: async ({ content }) => ({ code: content }) };
const { code } = await ours.preprocess('', group);
const printed: string = ours.print(root.fragment, { indent: '  ' }).code;
const program: string | undefined = result.blood?.code;
const plugin = blood({ optimize: 's' });
// @ts-expect-error unknown option
blood({ optimize: 4 });
// @ts-expect-error unknown option
ours.compile('', { nope: true });
for (const node of root.fragment.nodes) if (node.type === 'RegularElement') node.attributes[0]?.type satisfies string;
export { program, plugin, compiler, rest, back, old, url, code, printed, theirRoot };
