-- nvim-tree: file explorer.  Inside the tree press g? for all keys.
-- Common: <CR>/o open, a create (end with / for dir), d delete, r rename,
--         x cut, c copy, p paste, H toggle dotfiles, I toggle gitignored, R refresh,
--         <C-v>/<C-x> open in vsplit/split, - go up a directory.
require('nvim-tree').setup({
  hijack_cursor = true,
  sync_root_with_cwd = true,
  update_focused_file = { enable = true }, -- highlight the current file in the tree
  view = { width = 34 },
  renderer = {
    group_empty = true, -- compact "src/main/java" style chains
    highlight_git = 'name',
    indent_markers = { enable = true },
    icons = { show = { file = vim.g.have_nerd_font, folder = vim.g.have_nerd_font } },
  },
  diagnostics = { enable = true, show_on_dirs = true },
  filters = { dotfiles = false, custom = { '^.git$' } },
  actions = { open_file = { quit_on_open = false } },
})

local api = require('nvim-tree.api')
vim.keymap.set('n', '<leader>e', function() api.tree.toggle({ focus = true }) end, { desc = 'File tree' })
vim.keymap.set('n', '<leader>E', function() api.tree.find_file({ open = true, focus = true }) end,
  { desc = 'File tree: reveal current file' })
