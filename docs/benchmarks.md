# Benchmarks

The benchmark compiles the components of six libraries as they are on npm: `bits-ui`, `flowbite-svelte`, `layerchart`, `svelte-sonner`, `@skeletonlabs/skeleton-svelte` and `@threlte/extras`. It compares this compiler with the one in the published `svelte` package.

- **Same work.** Both compilers get the same files and options, and both make source maps. The benchmark stops if they disagree about the code of any file.
- **New processes.** A build compiles each file once, while JavaScript gets faster the longer it runs. So most numbers come from a new process that compiles every file once. One row shows the 12th time, for a server that has run for a while.
- **Taking turns.** The two compilers alternate, so that a busy moment of the machine does not hurt only one.
- **The native command** reads and writes files as well, and so does the script around Svelte's compiler that it is compared with. Svelte's compiler uses one thread, so there is a row for one thread too.

This is the time for compiling only. A whole build also bundles and minifies, which takes the same time as before.

To run it yourself:

```bash
npm ci --prefix bench --ignore-scripts
tools/build-wasm.sh
blood build runes.cli.main --release -o out/runes
node bench/run.mjs
```
