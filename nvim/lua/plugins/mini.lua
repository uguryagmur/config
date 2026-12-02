-- mini.nvim: several tiny, fast modules from one maintained plugin.

-- Icons (also pretends to be nvim-web-devicons for nvim-tree / telescope)
local icons = require('mini.icons')
icons.setup({ style = vim.g.have_nerd_font and 'glyph' or 'ascii' })
icons.mock_nvim_web_devicons()

-- Statusline
require('mini.statusline').setup({ use_icons = vim.g.have_nerd_font })

-- Auto-close brackets and quotes
require('mini.pairs').setup()

-- Surround:  sa = add, sd = delete, sr = replace   e.g. saiw" , sd' , sr"'
require('mini.surround').setup()

-- Extra text objects: a/i + ( [ { " ' ` , f (function call), a (argument), t (tag), ...
require('mini.ai').setup({ n_lines = 500 })

-- Keep window layout when deleting buffers (used by <leader>bd)
require('mini.bufremove').setup()

-- Notifications in a small floating window (top right), including LSP progress
-- such as "clangd: indexing". History: <leader>fN
local notify = require('mini.notify')
notify.setup()
vim.notify = notify.make_notify()
vim.keymap.set('n', '<leader>fN', notify.show_history, { desc = 'Notification history' })

-- Vertical line showing the current indent scope (also: ii / ai textobjects, [i / ]i jumps)
require('mini.indentscope').setup({
  symbol = '│',
  draw = { delay = 50, animation = require('mini.indentscope').gen_animation.none() },
  options = { try_as_border = true },
})
vim.api.nvim_create_autocmd('FileType', {
  group = vim.api.nvim_create_augroup('user_indentscope', { clear = true }),
  pattern = { 'help', 'man', 'markdown', 'NvimTree', 'ministarter', 'mason', 'nvim-pack', 'qf', 'checkhealth' },
  callback = function(ev) vim.b[ev.buf].miniindentscope_disable = true end,
})
vim.api.nvim_create_autocmd('TermOpen', {
  group = 'user_indentscope',
  callback = function(ev) vim.b[ev.buf].miniindentscope_disable = true end,
})
vim.api.nvim_create_autocmd('User', {
  group = 'user_indentscope',
  pattern = 'MiniStarterOpened', -- the start screen sets its filetype without firing FileType
  callback = function() vim.b.miniindentscope_disable = true end,
})
vim.keymap.set('n', '<leader>ui', function()
  vim.g.miniindentscope_disable = not vim.g.miniindentscope_disable
  vim.notify('Indent guide ' .. (vim.g.miniindentscope_disable and 'off' or 'on'))
end, { desc = 'Toggle indent guide' })

-- Highlight TODO / FIXME / HACK / NOTE and show hex colors (#8ba4b0) in their color
local hipatterns = require('mini.hipatterns')
hipatterns.setup({
  highlighters = {
    fixme = { pattern = '%f[%w]()FIXME()%f[%W]', group = 'MiniHipatternsFixme' },
    hack = { pattern = '%f[%w]()HACK()%f[%W]', group = 'MiniHipatternsHack' },
    todo = { pattern = '%f[%w]()TODO()%f[%W]', group = 'MiniHipatternsTodo' },
    note = { pattern = '%f[%w]()NOTE()%f[%W]', group = 'MiniHipatternsNote' },
    hex_color = hipatterns.gen_highlighter.hex_color(),
  },
})

-- Start screen when Neovim is opened without a file.
-- Type the first letter of an action (or the number of a recent file) to run it.
local starter = require('mini.starter')
local telescope = function(picker, opts)
  return function() require('telescope.builtin')[picker](opts) end
end
starter.setup({
  evaluate_single = true,
  header = table.concat({
    '███╗   ██╗██╗   ██╗██╗███╗   ███╗',
    '████╗  ██║██║   ██║██║████╗ ████║',
    '██╔██╗ ██║██║   ██║██║██╔████╔██║',
    '██║╚██╗██║╚██╗ ██╔╝██║██║╚██╔╝██║',
    '██║ ╚████║ ╚████╔╝ ██║██║ ╚═╝ ██║',
    '╚═╝  ╚═══╝  ╚═══╝  ╚═╝╚═╝     ╚═╝',
  }, '\n'),
  items = {
    { section = 'Actions', name = 'Find file', action = telescope('find_files') },
    { section = 'Actions', name = 'Grep text', action = telescope('live_grep') },
    { section = 'Actions', name = 'Recent files', action = telescope('oldfiles') },
    { section = 'Actions', name = 'Explorer', action = function() require('nvim-tree.api').tree.open() end },
    { section = 'Actions', name = 'New file', action = 'enew | startinsert' },
    { section = 'Actions', name = 'Config', action = telescope('find_files', { cwd = vim.fn.stdpath('config') }) },
    { section = 'Actions', name = 'Update plugins', action = function() vim.pack.update() end },
    { section = 'Actions', name = 'Mason', action = 'Mason' },
    { section = 'Actions', name = 'Quit', action = 'qall' },
    starter.sections.recent_files(6, true, false),
  },
  content_hooks = {
    starter.gen_hook.adding_bullet('│ '),
    starter.gen_hook.indexing('all', { 'Actions' }),
    starter.gen_hook.aligning('center', 'center'),
  },
  footer = 'type a letter / number to choose · <Space> = leader · :q to quit',
})

-- Key hint popup (like which-key): press <Space>, g, z, [, ], <C-w>, " ... and wait
local clue = require('mini.clue')
clue.setup({
  triggers = {
    { mode = 'n', keys = '<Leader>' },
    { mode = 'x', keys = '<Leader>' },
    { mode = 'n', keys = 'g' },
    { mode = 'x', keys = 'g' },
    { mode = 'n', keys = '[' },
    { mode = 'n', keys = ']' },
    { mode = 'n', keys = 'z' },
    { mode = 'x', keys = 'z' },
    { mode = 'n', keys = '<C-w>' },
    { mode = 'n', keys = "'" },
    { mode = 'n', keys = '`' },
    { mode = 'n', keys = '"' },
    { mode = 'x', keys = '"' },
    { mode = 'i', keys = '<C-r>' },
    { mode = 'c', keys = '<C-r>' },
  },
  clues = {
    { mode = 'n', keys = '<Leader>b', desc = '+buffer' },
    { mode = 'n', keys = '<Leader>c', desc = '+code' },
    { mode = 'x', keys = '<Leader>c', desc = '+code' },
    { mode = 'n', keys = '<Leader>f', desc = '+find' },
    { mode = 'n', keys = '<Leader>g', desc = '+git' },
    { mode = 'n', keys = '<Leader>m', desc = '+markdown' },
    { mode = 'n', keys = '<Leader>p', desc = '+plugins' },
    { mode = 'n', keys = '<Leader>t', desc = '+terminal' },
    { mode = 'n', keys = '<Leader>u', desc = '+toggle' },
    clue.gen_clues.builtin_completion(),
    clue.gen_clues.g(),
    clue.gen_clues.marks(),
    clue.gen_clues.registers(),
    clue.gen_clues.windows(),
    clue.gen_clues.z(),
  },
  window = { delay = 300, config = { width = 'auto' } },
})
