// Errors and warnings with the shape that they have in Svelte.

const link = (code, message) => `${message}\nhttps://svelte.dev/e/${code}`;

class CompileDiagnostic {
	name = 'CompileDiagnostic';

	constructor(found) {
		this.code = found.code;
		this.message = found.message;
		if (found.filename !== undefined) this.filename = found.filename;
		if (found.position) {
			this.position = found.position;
			this.start = found.start;
			this.end = found.end;
			this.frame = found.frame;
		}
	}

	toString() {
		let out = `${this.code}: ${this.message}`;
		if (this.filename) {
			out += `\n${this.filename}`;
			if (this.start) out += `:${this.start.line}:${this.start.column}`;
		}
		if (this.frame) out += `\n${this.frame}`;
		return out;
	}

	toJSON() {
		const { code, message, filename, start, end, position, frame } = this;
		return { code, message, filename, start, end, position, frame };
	}
}

export class CompileWarning extends CompileDiagnostic {
	name = 'CompileWarning';
}

export class CompileError extends Error {
	#diagnostic;

	constructor(found) {
		super(found.message);
		// Tools that copy an error only see enumerable properties. As a class field, which is how Svelte does
		// it, V8 in Node 22 stops making it enumerable once this code is optimised, after some 3,000 errors.
		Object.defineProperty(this, 'message', { enumerable: true });
		// where the compiler threw it is noise
		this.stack = '';
		this.#diagnostic = new CompileDiagnostic(found);
		Object.assign(this, this.#diagnostic);
		this.name = 'CompileError';
	}

	toString() {
		return this.#diagnostic.toString();
	}

	toJSON() {
		return this.#diagnostic.toJSON();
	}
}

/**
 * An error about the compiler options. It has no place.
 * @param {string} code
 * @param {string} message
 * @param {string | undefined} filename
 */
export function option_error(code, message, filename) {
	return new CompileError({ code, message: link(code, message), filename });
}

/**
 * @param {string} code
 * @param {string} message
 * @param {string | undefined} filename
 */
export function option_warning(code, message, filename) {
	return new CompileWarning({ code, message: link(code, message), filename });
}
