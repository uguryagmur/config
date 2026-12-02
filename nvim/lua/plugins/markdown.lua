-- render-markdown.nvim: renders markdown inside the buffer (headings, tables,
-- code blocks, checkboxes, callouts...). The line under the cursor and insert
-- mode show raw text, so editing stays natural.
--   <leader>mr  toggle rendering
--   <leader>mp  side-by-side rendered preview
require('render-markdown').setup({
  file_types = { 'markdown' },
  completions = { lsp = { enabled = true } }, -- callout / checkbox completions in blink
  heading = { sign = false, width = 'block', left_pad = 1, right_pad = 2 },
  code = { sign = false, width = 'block', left_pad = 1, right_pad = 2 },
  pipe_table = { preset = 'round' },
})

vim.keymap.set('n', '<leader>mr', '<cmd>RenderMarkdown toggle<cr>', { desc = 'Markdown: toggle render' })
vim.keymap.set('n', '<leader>mp', '<cmd>RenderMarkdown preview<cr>', { desc = 'Markdown: side preview' })
