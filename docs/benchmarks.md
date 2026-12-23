# Benchmarks

Blood Runes compiles components almost four times as fast as Svelte's compiler. A whole Vite build of our example app is only twice as fast, because Vite also has to bundle and minify. Expect less in your own app: this one consists almost entirely of components.

## Results

[The numbers](../bench/results.json)

## The whole build

This is the time you actually wait for. Vite builds an app that imports everything from four libraries: `bits-ui`, `flowbite-svelte`, `layerchart` and `svelte-sonner`. Together they have 695 components.

Both builds use the same settings, and only the compiler changes. The two bundles have to be identical, or the benchmark stops.

Component libraries suit a fast compiler. The more plain JavaScript, images and plugins your app has, the smaller the difference.

## The compiler alone

The other rows compile 1,213 components without Vite. They come from the same four libraries plus `@skeletonlabs/skeleton-svelte` and `@threlte/extras`, exactly as published on npm.

- **Both compilers do the same work.** They get the same files and options, and both make source maps. The benchmark stops if any generated code differs.
- **Each run starts a new process.** JavaScript speeds up as it runs, but a build compiles each file only once. The row for the 12th time shows a process that has warmed up, like a dev server.
- **The compilers take turns**, so if the machine is briefly busy, it affects both.
- **The native command also reads and writes files.** It is compared with a script that does the same using Svelte's compiler, on one thread. That is why it has a row for one thread as well.

## Run them yourself

```bash
npm ci --prefix bench --ignore-scripts
tools/build-wasm.sh
blood build runes.cli.main --release -o out/runes
node bench/run.mjs
node bench/build.mjs
```

We have also compared it with [the ports in Rust](questions.md#why-not-one-of-the-ports-in-rust).
