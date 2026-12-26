-- conform.nvim: formatting.
--   <leader>cf  format buffer/selection
--   <leader>uf  toggle format-on-save (global)
-- C/C++ is only auto-formatted on save when the project has a .clang-format file,
-- so existing codebases are never reformatted by surprise.
local conform = require('conform')

conform.setup({
  formatters_by_ft = {
    c = { 'clang_format' },
    cpp = { 'clang_format' },
    python = { 'ruff_organize_imports', 'ruff_format' },
    rust = { 'rustfmt' },
  },
  default_format_opts = { lsp_format = 'fallback' },
  format_on_save = function(buf)
    if vim.g.disable_autoformat or vim.b[buf].disable_autoformat then return end
    local ft = vim.bo[buf].filetype
    if (ft == 'c' or ft == 'cpp' or ft == 'cuda') and not vim.fs.root(buf, { '.clang-format', '_clang-format' }) then
      return
    end
    return { timeout_ms = 1000 }
  end,
})

vim.o.formatexpr = "v:lua.require'conform'.formatexpr()" -- gq uses conform

vim.keymap.set({ 'n', 'x' }, '<leader>cf', function() conform.format({ async = true }) end, { desc = 'Format' })
vim.keymap.set('n', '<leader>uf', function()
  vim.g.disable_autoformat = not vim.g.disable_autoformat
  vim.notify('Format on save ' .. (vim.g.disable_autoformat and 'off' or 'on'))
end, { desc = 'Toggle format on save' })
