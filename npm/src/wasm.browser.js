// Browsers can't read a file while they wait, so importing the package takes until the module is there.
// Bundlers find the file by this exact form of its address.
const response = await fetch(new URL('../dist/runes.wasm', import.meta.url));
if (!response.ok) throw new Error(`blood-runes could not load its compiler: ${response.status} ${response.url}`);
// not `compileStreaming`, which fails on servers that don't know the type of the file
const module = await WebAssembly.compile(await response.arrayBuffer());

export const load = () => module;
