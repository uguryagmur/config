-- Treesitter: better syntax highlighting + folding.
-- Parsers are compiled locally (needs `tree-sitter` CLI and a C compiler).
-- Add a language: append it below, or run :TSInstall <lang>.
local ensure = {
  'c', 'cpp', 'python', 'rust', 'lua', 'luadoc', 'vim', 'vimdoc', 'query',
  'markdown', 'markdown_inline', 'bash', 'json', 'toml', 'yaml', 'cmake', 'make',
  'diff', 'gitcommit', 'git_rebase', 'gitignore', 'regex', 'html', 'doxygen', 'printf',
  'latex', -- .tex files; also lets render-markdown find $math$ in markdown
}

local ts = require('nvim-treesitter')
local installed = ts.get_installed()
local missing = vim.tbl_filter(function(p) return not vim.list_contains(installed, p) end, ensure)
if #missing > 0 then ts.install(missing) end -- async, only on first run

vim.api.nvim_create_autocmd('FileType', {
  group = vim.api.nvim_create_augroup('user_treesitter', { clear = true }),
  callback = function(ev)
    local lang = vim.treesitter.language.get_lang(ev.match)
    if not lang or not pcall(vim.treesitter.start, ev.buf, lang) then return end
    vim.wo[0][0].foldmethod = 'expr'
    vim.wo[0][0].foldexpr = 'v:lua.vim.treesitter.foldexpr()'
  end,
})
