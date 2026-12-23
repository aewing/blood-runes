const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Thrown when the WebAssembly module stops on a bug of its own, rather than on bad input. */
export class InternalError extends Error {
	name = 'InternalError';
}

/**
 * Runs text jobs on a compiled Blood module. A trap leaves an instance in an unknown state,
 * so the next job after one gets a fresh instance.
 */
export class BloodModule {
	#module;
	#exports;

	/** @param {BufferSource} bytes */
	constructor(bytes) {
		this.#module = new WebAssembly.Module(bytes);
	}

	/**
	 * @param {string} name an export that takes UTF-8 text and returns a result handle
	 * @param {string} input
	 * @returns {string}
	 */
	run(name, input) {
		const wasm = (this.#exports ??= this.#start());

		try {
			const source = encoder.encode(input);
			const source_at = this.#write(wasm, source);
			const handle = wasm[name](source_at, source.length);
			wasm.blood_free(source_at, source.length);

			const size = wasm.runes_len(handle) >>> 0;
			const result_at = this.#allocate(wasm, size);
			wasm.runes_take(handle, result_at, size);
			const result = decoder.decode(new Uint8Array(wasm.memory.buffer, result_at, size));
			wasm.blood_free(result_at, size);

			return result;
		} catch (error) {
			this.#exports = undefined;
			throw new InternalError(`${name} stopped unexpectedly`, { cause: error });
		}
	}

	/** Bytes of memory the current instance holds. */
	get memory() {
		return this.#exports?.memory.buffer.byteLength ?? 0;
	}

	#start() {
		const { exports } = new WebAssembly.Instance(this.#module, {});
		exports.__wasm_call_ctors?.();
		return exports;
	}

	#allocate(wasm, size) {
		// a zero-length slice still needs a valid address
		const at = wasm.blood_alloc(Math.max(size, 1), 16) >>> 0;
		if (at === 0) throw new RangeError(`out of memory allocating ${size} bytes`);
		return at;
	}

	#write(wasm, bytes) {
		const at = this.#allocate(wasm, bytes.length);
		new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
		return at;
	}
}
