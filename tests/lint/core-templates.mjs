// Components of our own for the rules about names, as the original tests have none with a template.
const names = [
  '<Foo a={1} let:zed>x</Foo><Bar.baz />',
  '<svelte:component this={Qux} /><svelte:element this={tag}></svelte:element>',
  '<div use:act use:lib.act={n} transition:tr in:inn|local={{ a: 1 }} out:outt></div>',
  '{#each [1] as x (x)}<p animate:ani>{x}</p>{/each}',
  '<p style:qq style:color={cc} class:kk class:big={bb} {shorty} {...spread} {@attach att}></p>',
  '<script>\n\timport Foo from "./Foo.svelte";\n\timport { act, tr } from "./a.js";\n\tlet qq = 1, kk = 2;\n</script>\n<Foo /><p use:act transition:tr style:qq class:kk></p>',
  '<script>\n\timport * as lib from "./a.js";\n\timport Unused from "./Unused.svelte";\n</script>\n<lib.Foo /><p use:lib.act></p>',
  '{#each [1] as item, i}{item}{/each}\n{#each [1] as item, j (j)}{item}{/each}\n{#each [1] as { a, b }, k}{b}{/each}\n{#each [1] as item, l}{l}{/each}',
  '{#each items as Foo}<Foo />{/each}<Foo />',
  '{#await p then v}{/await}{#await p}{:then w}{w}{:catch e}{/await}',
  '{#snippet s(x, y)}{y}{/snippet}{#snippet t()}{/snippet}{@render t()}',
  '<script>\n\timport Comp from "./Comp.svelte";\n\tlet { q } = $props();\n</script>\n<Comp let:item={yy} let:zz={{ q, r }} let:other={[s, ...t]}>{q}{s}</Comp>{q}',
  '{@debug foo, bar}{@debug}',
  '{typeof nope}{#if $store}{/if}{@html html}{#key key}{/key}',
  '<input bind:value bind:this={el}><svelte:window bind:innerWidth={width} on:click={handle} />',
  '<script lang="ts" generics="T extends X, U = Y<T>">\n\tlet { a, b }: { a: T; b: U } = $props();\n</script>\n{a}{b}',
  '<script lang="ts" generics="T extends { [K in keyof Q]: (a: string, b?: Zz) => R }, const U extends 1 | \'a\', V extends T extends 1 ? 2 : never = Array<Lib.Item>, Unused">\n\tlet { a, b, c }: { a: T; b: U; c: V } = $props();\n</script>\n{a}{b}{c}',
  '<script lang="ts" generics="T extends any">\n\tlet { a }: { a: T } = $props();\n</script>\n{a}',
];
const writes = [
  '<script lang="ts">\n\tlet n: number | undefined = 1;\n\tconst f = () => { n!++; };\n</script>\n{n}{f}',
  '<script lang="ts">\n\tlet n: unknown = 1, m = 2, k = 3;\n\tconst f = () => { (n as number) = 2; (<any>m) = 3; };\n</script>\n{n}{m}{k}{f}',
  '<script lang="ts">\n\tlet n: unknown = 1;\n\tconst f = () => { (n satisfies unknown) = 2; };\n</script>\n{n}{f}',
  '<script>\n\tlet className = "a";\n\tlet other = "b";\n\texport { className as class };\n</script>\n<p class={className}>{other}</p>',
  '<script lang="ts">\n\tlet el: unknown;\n</script>\n<p bind:this={el as HTMLElement}></p>{el}',
  '<script>\n\texport let a = 1;\n\tlet b = 1, c = 2;\n\tlet el;\n</script>\n<input bind:value={b} bind:this={el}>{a}{c}',
];
const parts = [
  '{#each [1] as item}{@const Icon = item.icon}<Icon />{/each}',
  '<script>\n\tlet Icon = 1, act = 2, qq = 3, unused = 4;\n\tlet text = 5;\n</script>\n<Icon /><p use:act style:qq>{text}</p>',
];
export const templates = {
  'no-undef': [...names, ...writes], 'no-unused-vars': [...names, ...writes], '@typescript-eslint/no-unused-vars': [...names, ...writes], 'prefer-const': [...names, ...writes], 'svelte/prefer-const': [...names, ...writes],
  'no-useless-assignment': [...names, ...writes, ...parts], 'no-unassigned-vars': writes, '@typescript-eslint/no-explicit-any': names,
};
