class SourceMap {
	version = 3;

	toString() {
		return JSON.stringify(this);
	}

	toUrl() {
		const bytes = new TextEncoder().encode(this.toString());
		let binary = '';
		for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
		return `data:application/json;charset=utf-8;base64,${btoa(binary)}`;
	}
}

// The keys are in the order that the libraries behind Svelte give them.

export function js_map(map, source) {
	const { sources, names, mappings, ignoreList } = map;
	return Object.assign(new SourceMap(), { names, sources, sourcesContent: [source || null], mappings }, ignoreList && { ignoreList });
}

export function css_map(map, source) {
	const { file, sources, names, mappings, ignoreList } = map;
	return Object.assign(new SourceMap(), { file, sources, sourcesContent: [source], names, mappings }, ignoreList && { ignoreList });
}

export function preprocessor_map(map) {
	const { file, mappings, names, ignoreList, sources } = map;
	return Object.assign(new SourceMap(), file && { file }, { mappings, names, ignoreList, sources });
}
