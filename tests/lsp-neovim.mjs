// Runs `runes lsp` in Neovim, with the setup from docs/editors.md.
// usage: node tests/lsp-neovim.mjs [NVIM]. Needs Neovim 0.11, out/runes, and `npm ci --prefix tests/check --ignore-scripts`.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const project = path.join(root, 'tests/check/blood');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'runes-nvim-'));
const setup = /```lua\n([^]*?)```/.exec(fs.readFileSync(path.join(root, 'docs/editors.md'), 'utf8'))[1];
fs.writeFileSync(path.join(home, 'init.lua'), `${setup}
local function wait(what, test)
  if not vim.wait(20000, test, 50) then print('WRONG: ' .. what); vim.cmd('cquit 1') end
  print('right: ' .. what)
end
local function problems() return #vim.diagnostic.get(0, { severity = { min = vim.diagnostic.severity.WARN } }) end
local function ask(method, line, column)
  local params = { textDocument = vim.lsp.util.make_text_document_params(), position = { line = line, character = column } }
  local answers = vim.lsp.buf_request_sync(0, method, params, 10000) or {}
  for _, answer in pairs(answers) do if answer.result then return answer.result end end
end
vim.api.nvim_create_autocmd('VimEnter', { callback = function() vim.schedule(function()
  vim.cmd.edit('src/Parent.svelte')
  wait('a parent knows the props of a component with Blood', function() return problems() == 8 end)
  wait('definition', function() local found = ask('textDocument/definition', 5, 1); return found and vim.inspect(found):find('Typed.svelte') end)
  wait('hover', function() local found = ask('textDocument/hover', 3, 6); return found and vim.inspect(found):find('value') end)
  vim.cmd.edit('src/Counter.svelte')
  vim.api.nvim_buf_set_lines(0, -1, -1, false, { '{#await count}{/await}' })
  wait('a problem in Blood before it is saved', function() return problems() == 1 end)
  vim.cmd('qall!')
end) end })
`);
const { status, stdout, stderr } = spawnSync(process.argv[2] ?? 'nvim', ['--headless', '-u', path.join(home, 'init.lua')], { cwd: project, encoding: 'utf8', timeout: 60000, env: { ...process.env, PATH: `${path.join(root, 'out')}:${process.env.PATH}`, XDG_STATE_HOME: home, XDG_DATA_HOME: home, XDG_CONFIG_HOME: home } });
console.log((stdout + stderr).replaceAll('\r', '').replace(/(?<=.)(?=right:|WRONG:)/g, '\n').trim());
fs.rmSync(home, { recursive: true, force: true });
process.exit(status ?? 1);
