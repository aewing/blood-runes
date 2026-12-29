// What `runes lint` says about comments such as `eslint-disable` that do nothing, against ESLint.
// Build runes.cli.main into out/runes first. node tests/lint-unused.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const folder = join(root, 'out/lint/unused');
const { Linter } = createRequire(join(import.meta.dirname, 'lint/x.js'))('eslint');
const on = { 'no-debugger': 'error', 'no-empty': 'error', 'no-extra-boolean-cast': 'error' };
const cases = [];
const code = ['debugger;', 'if (a) {}', 'if (!!a) { a; }', 'a;'];
const names = ['no-debugger', 'no-empty', 'no-debugger, no-empty', 'no-empty , no-debugger,no-extra-boolean-cast', "'no-empty'", '"no-debugger", no-empty', 'no-empty,, no-debugger', 'no-debugger, no-debugger', 'no-debugger -- why', 'no-debugger, no-empty -- no-empty, why'];
for (const line of code) {
  for (const name of names) {
    cases.push(`${line} // eslint-disable-line ${name}\n${line}`);
    cases.push(`${line}\n  // eslint-disable-next-line ${name}\n  ${line}\n`);
    cases.push(`/* eslint-disable ${name} */\n${line}\n/* eslint-enable ${name} */\n${line}\n`);
    cases.push(`/* eslint-disable-next-line\n  ${name}\n*/\n${line}\n`);
    cases.push(`/* eslint-disable ${name} */ ${line} // eslint-disable-line ${name}\n`);
    cases.push(`${line}\n/* eslint-enable ${name} */\n`);
  }
}
for (const [a, b] of [['', 'no-empty'], ['no-empty', ''], ['no-empty', 'no-debugger'], ['', '']]) {
  // A comment for all rules can be for one that isn't here, so ESLint alone calls it unused.
  cases.push(`if (a) {} debugger;\n/* eslint-disable ${a} */\nif (a) {} debugger;\n/* eslint-enable ${b} */\n/* eslint-enable ${b} */\nif (a) {}`);
  cases.push(`/* eslint-disable ${a} */ /* eslint-disable ${b} */ if (a) {} debugger; /* eslint-enable no-empty */ /* eslint-enable */`);
  cases.push(`/* eslint-disable no-empty */ /* eslint-disable no-empty */ if (a) {} // eslint-disable-line ${b}`);
}
cases.push('// eslint-disable no-empty\n/* eslint-disable-line no-empty\n*/\na;', '/* eslint-disable no-debugger */\n/* eslint no-debugger: 0 */\n/* eslint-disable-next-line no-empty */ // eslint-disable-line no-empty\nif (a) {}');

rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
cases.forEach((text, i) => writeFileSync(join(folder, `${i}.svelte.js`), text));
writeFileSync(join(folder, 'runes-lint.json'), JSON.stringify({ rules: on }));
const lint = (...more) => JSON.parse(spawnSync(join(root, 'out/runes'), ['lint', '-f', 'json', ...more, '.'], { cwd: folder, encoding: 'utf8', maxBuffer: 1e8 }).stdout);
const plain = ({ ruleId, line, column, endLine, message, severity, fix }) => JSON.stringify({ ruleId, line, column, endLine, message, severity, fix });
const found = new Map(lint().map((file) => [Number(/(\d+)\.svelte\.js$/.exec(file.filePath)[1]), file.messages.map(plain)]));
const linter = new Linter();
const config = [{ files: ['**'], rules: on, linterOptions: { reportUnusedDisableDirectives: 'warn' } }];
let wrong = 0, same = 0;
cases.forEach((text, i) => {
  const expected = linter.verify(text, config, { filename: `${i}.js` }).filter((item) => item.message !== 'Unused eslint-disable directive (no problems were reported).').filter((item) => !(item.ruleId === null && text.includes('no-debugger: 0') && item.message.includes("'no-debugger'"))).map(plain);
  const actual = found.get(i) ?? [];
  if (JSON.stringify(expected) === JSON.stringify(actual)) { same += expected.length; return; }
  if (++wrong <= 5) console.log(`${text}\n  ESLint: ${expected.join('\n          ')}\n  here:   ${actual.join('\n          ')}\n`);
});
// The same with `noInlineConfig`, where such comments do nothing
writeFileSync(join(folder, 'runes-lint.json'), JSON.stringify({ rules: on, noInlineConfig: true }));
const without = new Map(lint().map((file) => [Number(/(\d+)\.svelte\.js$/.exec(file.filePath)[1]), file.messages.map(plain)]));
const strict = [{ ...config[0], linterOptions: { noInlineConfig: true } }];
const unlike = cases.filter((text, i) => JSON.stringify(linter.verify(text, strict, { filename: `${i}.js` }).map(plain)) !== JSON.stringify(without.get(i) ?? []));
for (const text of unlike.slice(0, 3)) console.log(`with noInlineConfig: ${text}\n  ESLint: ${linter.verify(text, strict, { filename: 'x.js' }).map(plain).join('\n          ')}\n  here:   ${(without.get(cases.indexOf(text)) ?? []).join('\n          ')}`);
wrong += unlike.length;
writeFileSync(join(folder, 'runes-lint.json'), JSON.stringify({ rules: on }));
lint('--fix');
const again = lint('--fix').flatMap((file) => file.messages).filter((item) => item.fix).length;
console.log(`${cases.length} texts, ${wrong} differ, with ${same} findings. ${again} fixes are left after a repair.`);
process.exit(wrong || again ? 1 : 0);
