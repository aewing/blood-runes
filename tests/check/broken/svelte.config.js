// Without preprocessors, `svelte-check` keeps errors of the compiler for itself if there is a `lang`.
export default { preprocess: [{ markup: ({ content }) => ({ code: content }) }] };
