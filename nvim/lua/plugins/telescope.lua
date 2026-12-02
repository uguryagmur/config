-- Telescope: fuzzy finder (uses ripgrep + fd when installed; fzf-native for fast sorting).
local telescope = require('telescope')
local actions = require('telescope.actions')

-- Show dotfiles but skip .git; respects .gitignore
local find_command
if vim.fn.executable('fd') == 1 then
  find_command = { 'fd', '--type', 'f', '--hidden', '--exclude', '.git', '--color', 'never' }
elseif vim.fn.executable('rg') == 1 then
  find_command = { 'rg', '--files', '--hidden', '--glob', '!.git' }
end

telescope.setup({
  defaults = {
    prompt_prefix = vim.g.have_nerd_font and '\u{f002}  ' or '> ',
    selection_caret = '> ',
    path_display = { 'truncate' },
    sorting_strategy = 'ascending',
    layout_config = {
      horizontal = { prompt_position = 'top', preview_width = 0.55 },
      width = 0.9,
      height = 0.85,
    },
    mappings = {
      i = {
        ['<C-j>'] = actions.move_selection_next,
        ['<C-k>'] = actions.move_selection_previous,
        ['<C-q>'] = actions.smart_send_to_qflist + actions.open_qflist,
      },
    },
  },
  pickers = {
    find_files = { find_command = find_command },
    live_grep = { additional_args = { '--hidden', '--glob', '!.git' } },
    grep_string = { additional_args = { '--hidden', '--glob', '!.git' } },
    buffers = {
      sort_mru = true,
      ignore_current_buffer = true,
      mappings = { i = { ['<C-d>'] = actions.delete_buffer } },
    },
    colorscheme = { enable_preview = true, ignore_builtins = true },
  },
  extensions = {
    fzf = {},
  },
})
pcall(telescope.load_extension, 'fzf')

local b = require('telescope.builtin')
local map = function(lhs, rhs, desc) vim.keymap.set('n', lhs, rhs, { desc = desc }) end

map('<leader><leader>', b.buffers, 'Find buffers')
map('<leader>ff', b.find_files, 'Find files')
map('<leader>fF', function() b.find_files({ hidden = true, no_ignore = true }) end, 'Find files (all, incl. ignored)')
map('<leader>fg', b.live_grep, 'Grep in project')
map('<leader>fw', b.grep_string, 'Grep word under cursor')
map('<leader>fb', b.buffers, 'Find buffers')
map('<leader>fr', b.oldfiles, 'Recent files')
map('<leader>f/', b.current_buffer_fuzzy_find, 'Search in current buffer')
map('<leader>fh', b.help_tags, 'Help')
map('<leader>fk', b.keymaps, 'Keymaps')
map('<leader>fc', b.colorscheme, 'Colorscheme (live preview)')
map('<leader>fd', b.diagnostics, 'Diagnostics')
map('<leader>fs', b.lsp_document_symbols, 'Symbols (document)')
map('<leader>fS', b.lsp_dynamic_workspace_symbols, 'Symbols (workspace)')
map('<leader>fq', b.quickfix, 'Quickfix list')
map('<leader>fR', b.resume, 'Resume last search')
map('<leader>fn', function() b.find_files({ cwd = vim.fn.stdpath('config') }) end, 'Neovim config files')
map('<leader>gc', b.git_commits, 'Git commits')
map('<leader>gC', b.git_bcommits, 'Git commits (buffer)')
map('<leader>gt', b.git_status, 'Git status')
