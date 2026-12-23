const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

/** Thrown when the compiler stops on a bug of its own, rather than on a mistake in the component. */
export class InternalError extends Error {
	name = 'InternalError';
}

/**
 * Calls a compiled Blood module. A trap leaves an instance in an unknown state, so the next call
 * after one gets a fresh instance.
 */
export class BloodModule {
	#module;
	#exports;

	/** @param {BufferSource} bytes */
	constructor(bytes) {
		this.#module = new WebAssembly.Module(bytes);
	}

	/**
	 * Runs an export that takes texts, bytes and numbers and gives a handle to JSON, which it returns.
	 * @param {string} name
	 * @param {(string | number | bigint | Uint8Array)[]} args
	 * @param {(question: any) => string} [answer] what to answer when the compiler asks something
	 */
	call(name, args, answer) {
		let wasm = (this.#exports ??= this.#start());
		const run = (/** @type {() => any} */ job) => {
			try {
				return job();
			} catch (error) {
				this.#exports = undefined;
				const reason = error.name === 'RangeError' ? 'This file is nested too deeply' : `${name} stopped unexpectedly`;
				throw new InternalError(reason, { cause: error });
			}
		};

		let handle = run(() => this.#pass(wasm, name, args));
		if (answer && run(() => wasm.runes_asks(handle))) {
			const question = JSON.parse(run(() => this.#read(wasm, handle)));
			let reply;
			try {
				// this runs code of the user, which can use the compiler too
				reply = answer(question);
			} catch (error) {
				if (this.#exports === wasm) run(() => wasm.runes_drop(handle));
				throw error;
			}
			handle = run(() => this.#pass(wasm, 'runes_resume', [handle, reply]));
		}
		return run(() => {
			const text = this.#read(wasm, handle);
			wasm.runes_drop(handle);
			return text;
		});
	}

	/** Bytes of memory the current instance holds. */
	get memory() {
		return this.#exports?.memory.buffer.byteLength ?? 0;
	}

	#start() {
		const { exports } = new WebAssembly.Instance(this.#module, {});
		exports.__wasm_call_ctors?.();
		return /** @type {any} */ (exports);
	}

	#pass(wasm, name, args) {
		const texts = [];
		const passed = args.flatMap((value) => {
			if (typeof value === 'number' || typeof value === 'bigint') return [value];
			// `instanceof` is no help here: tests that simulate a browser have a `Uint8Array` of their own
			const bytes = typeof value === 'string' ? encode(value) : value;
			const at = this.#allocate(wasm, bytes.length);
			new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
			texts.push([at, bytes.length]);
			return [at, bytes.length];
		});
		const handle = wasm[name](...passed);
		for (const [at, size] of texts) wasm.blood_free(at, size);
		return handle;
	}

	#read(wasm, handle) {
		const size = wasm.runes_len(handle) >>> 0;
		const at = this.#allocate(wasm, size);
		wasm.runes_take(handle, at, size);
		const text = decoder.decode(new Uint8Array(wasm.memory.buffer, at, size));
		wasm.blood_free(at, size);
		return text;
	}

	#allocate(wasm, size) {
		// a zero-length slice still needs a valid address
		const at = wasm.blood_alloc(Math.max(size, 1), 16) >>> 0;
		if (at === 0) throw new RangeError(`out of memory allocating ${size} bytes`);
		return at;
	}
}

/** UTF-8, with lone surrogates kept as if it allowed them. `TextEncoder` would replace them. */
function encode(text) {
	if (text.isWellFormed?.() ?? true) return encoder.encode(text);
	const bytes = [];
	for (const character of text) {
		const code = /** @type {number} */ (character.codePointAt(0));
		if (code >= 0xd800 && code <= 0xdfff) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
		else bytes.push(...encoder.encode(character));
	}
	return Uint8Array.from(bytes);
}
