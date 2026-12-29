// `runes lint` against ESLint in whole projects, with the recommended rules of eslint-plugin-svelte.
// node tests/lint-projects.mjs PROJECT... [--limit N] [--config tests/lint/others.json], for the rules of a config
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { plain } from './lint/fixtures.mjs';

const root = join(import.meta.dirname, '..');
const out = join(root, 'out/lint');
mkdirSync(out, { recursive: true });
const run = promisify(execFile);
const args = process.argv.slice(2);
const config = args.includes('--config') ? resolve(args.splice(args.indexOf('--config'), 2)[1]) : join(import.meta.dirname, 'lint/recommended.json');
const limit = args.includes('--limit') ? Number(args.splice(args.indexOf('--limit'), 2)[1]) : 30;

function components(folder, found = []) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) components(path, found);
    else if (/\.svelte(\.[jt]s)?$/.test(entry.name)) found.push(path);
  }
  return found;
}

for (const project of args.map((path) => resolve(path))) {
  const files = components(project).sort();
  const hash = createHash('sha256').update(readFileSync(join(import.meta.dirname, 'lint/package.json'))).update(readFileSync(join(import.meta.dirname, 'lint/project.mjs'))).update(readFileSync(config));
  for (const file of files) hash.update(file).update(readFileSync(file));
  const saved = join(out, `project-${hash.digest('hex').slice(0, 16)}.json`);
  if (!existsSync(saved)) {
    const list = `${saved}.files`;
    writeFileSync(list, JSON.stringify(files));
    const started = performance.now();
    const parts = await Promise.all(cpus().map(async (_, part, { length }) => {
      const file = `${saved}.${part}`;
      await run(process.execPath, ['--max-old-space-size=3000', join(import.meta.dirname, 'lint/project.mjs'), list, String(part), String(length), file, config], { maxBuffer: 1e9, cwd: project });
      const found = JSON.parse(readFileSync(file, 'utf8'));
      rmSync(file);
      return found;
    }));
    rmSync(list);
    writeFileSync(saved, JSON.stringify(parts.flat()));
    console.log(`ESLint took ${((performance.now() - started) / 1000).toFixed(1)} s with ${cpus().length} processes`);
  }
  const expected = new Map(JSON.parse(readFileSync(saved, 'utf8')));
  const started = performance.now();
  const { stdout, stderr } = await run(join(root, 'out/runes'), ['lint', '--format', 'json', '--config', config, project], { maxBuffer: 1e9 }).catch((error) => error);
  const seconds = ((performance.now() - started) / 1000).toFixed(2);
  if (!stdout) throw new Error(stderr);
  const ours = new Map(JSON.parse(stdout).map((file) => [file.filePath, file.messages.map(plain)]));
  let same = 0;
  const missing = [], extra = [];
  for (const file of files) {
    const rest = (ours.get(file) ?? []).map((m) => JSON.stringify(m));
    for (const m of expected.get(file).map((m) => JSON.stringify(m))) {
      const at = rest.indexOf(m);
      if (at < 0) missing.push(`${relative(project, file)} ${m}`);
      else { same++; rest.splice(at, 1); }
    }
    for (const m of rest) extra.push(`${relative(project, file)} ${m}`);
  }
  for (const line of missing.slice(0, limit)) console.log(`  - ${line}`);
  for (const line of extra.slice(0, limit)) console.log(`  + ${line}`);
  const count = (lines) => Object.entries(Object.groupBy(lines, (l) => l.match(/"rule":(?:"([^"]+)"|null)/)[1] ?? 'parsing')).map(([rule, l]) => `${rule} ${l.length}`).join(', ');
  console.log(`${relative(process.cwd(), project)}: ${files.length} files in ${seconds} s, ${same} findings are the same, ${missing.length} missing (${count(missing)}), ${extra.length} extra (${count(extra)})`);
  if (missing.length || extra.length) process.exitCode = 1;
}
