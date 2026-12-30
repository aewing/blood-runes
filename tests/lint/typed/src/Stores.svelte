<script lang="ts">
  import type { Readable } from 'svelte/store';

  interface Props {
    names: Readable<string[]>;
    maybe?: Readable<number>;
    title: string;
    close: () => void;
    load: () => Promise<string>;
    onopen: () => void;
  }
  let { names, maybe, title, close, load, onopen }: Props = $props();
  const label = (id: string) => `${title}-${id}`;
</script>

{#if maybe}{$maybe}{/if}
{#if names}<p {title} data-names={names}>{label(title)}</p>{/if}
<button onclick={close} ondblclick={load} onfocus={onopen}>{`${names}`}</button>
