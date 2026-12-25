// The snippets in docs/blood-components.md work, and the package has all that it needs once npm packed it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const root = import.meta.dirname;

/** What the snippets without a script of their own use. */
const around = `<script lang="blood">
	struct Person { name: str }
	struct Item { id: i64, name: str }
	let count: i64 = $state(0)
	let user: Option<Person> = $state(.None)
	let items: Vec<Item> = $state([])
	let open: bool = $state(true)
	let color: str = $state("red")
	fn add() { count += 1 }
</script>
`;

test('the snippets of the docs build with the packed package', async () => {
	const folder = await mkdtemp(join(tmpdir(), 'blood-runes-pack-'));
	try {
		const packed = execFileSync(`npm pack --silent --pack-destination "${folder}"`, { shell: true, cwd: join(root, '../../npm'), encoding: 'utf8' }).trim().split('\n').pop();
		execFileSync('tar', ['xzf', packed], { cwd: folder });
		const load = (file) => import(pathToFileURL(join(folder, 'package/src', file)));
		const [{ compile }, { Builder }, { units }] = await Promise.all(['index.js', 'programs.js', 'units.js'].map(load));
		const builder = new Builder({ folder: join(folder, 'built') });
		const docs = await readFile(join(root, '../../docs/blood-components.md'), 'utf8');
		const snippets = [...docs.matchAll(/```svelte\n(.*?)```/gs)].map(([, text]) => text);
		assert.equal(snippets.length, 5);
		for (const text of snippets) {
			const { blood } = compile(text.includes('<script') ? text : around + text, { filename: 'Snippet.svelte' });
			await builder.build(units.list.get(blood.name));
		}
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});
