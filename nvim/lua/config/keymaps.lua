-- General keymaps (plugin keymaps live next to each plugin's config).
-- Tip: press <Space> and wait - a popup (mini.clue) lists everything.
local map = vim.keymap.set

-- Basics
map('n', '<Esc>', '<cmd>nohlsearch<cr>', { desc = 'Clear search highlight' })
map('n', '<leader>w', '<cmd>write<cr>', { desc = 'Save file' })
map('n', '<leader>q', '<cmd>quit<cr>', { desc = 'Quit window' })
map('n', '<leader>Q', '<cmd>qall<cr>', { desc = 'Quit all' })

-- Move by display lines when wrapped (keeps counts like 5j working)
map({ 'n', 'x' }, 'j', "v:count == 0 ? 'gj' : 'j'", { expr = true, silent = true })
map({ 'n', 'x' }, 'k', "v:count == 0 ? 'gk' : 'k'", { expr = true, silent = true })

-- Keep cursor centered when jumping
map('n', '<C-d>', '<C-d>zz', { desc = 'Half page down' })
map('n', '<C-u>', '<C-u>zz', { desc = 'Half page up' })
map('n', 'n', 'nzzzv', { desc = 'Next match' })
map('n', 'N', 'Nzzzv', { desc = 'Prev match' })

-- Windows
map('n', '<C-h>', '<C-w>h', { desc = 'Window left' })
map('n', '<C-j>', '<C-w>j', { desc = 'Window down' })
map('n', '<C-k>', '<C-w>k', { desc = 'Window up' })
map('n', '<C-l>', '<C-w>l', { desc = 'Window right' })
map('n', '<C-Up>', '<cmd>resize +2<cr>', { desc = 'Increase height' })
map('n', '<C-Down>', '<cmd>resize -2<cr>', { desc = 'Decrease height' })
map('n', '<C-Left>', '<cmd>vertical resize -2<cr>', { desc = 'Decrease width' })
map('n', '<C-Right>', '<cmd>vertical resize +2<cr>', { desc = 'Increase width' })
map('n', '<leader>-', '<cmd>split<cr>', { desc = 'Split below' })
map('n', '<leader>|', '<cmd>vsplit<cr>', { desc = 'Split right' })

-- Buffers ([b / ]b are built-in for prev/next buffer)
map('n', '<leader>bd', function() require('mini.bufremove').delete() end, { desc = 'Delete buffer' })
map('n', '<leader>bo', function()
  local cur = vim.api.nvim_get_current_buf()
  for _, b in ipairs(vim.api.nvim_list_bufs()) do
    if b ~= cur and vim.bo[b].buflisted then require('mini.bufremove').delete(b) end
  end
end, { desc = 'Delete other buffers' })

-- Editing
map('x', '<', '<gv', { desc = 'Indent left (keep selection)' })
map('x', '>', '>gv', { desc = 'Indent right (keep selection)' })
map('x', '<A-j>', ":m '>+1<cr>gv=gv", { desc = 'Move selection down', silent = true })
map('x', '<A-k>', ":m '<-2<cr>gv=gv", { desc = 'Move selection up', silent = true })
map('n', '<A-j>', '<cmd>m .+1<cr>==', { desc = 'Move line down' })
map('n', '<A-k>', '<cmd>m .-2<cr>==', { desc = 'Move line up' })
map('x', '<leader>p', '"_dP', { desc = 'Paste without yanking selection' })

-- Diagnostics ([d / ]d are built-in)
map('n', '<leader>cd', vim.diagnostic.open_float, { desc = 'Line diagnostics' })
map('n', '<leader>cq', vim.diagnostic.setloclist, { desc = 'Diagnostics to loclist' })

-- Terminal
map('n', '<leader>tt', '<cmd>botright 15split | terminal<cr>', { desc = 'Terminal (bottom)' })
map('n', '<leader>tv', '<cmd>botright vsplit | terminal<cr>', { desc = 'Terminal (right)' })
map('t', '<Esc><Esc>', [[<C-\><C-n>]], { desc = 'Exit terminal mode' })

-- Toggles (<leader>u...)
local function toggle(opt, name)
  return function()
    vim.opt_local[opt] = not vim.opt_local[opt]:get()
    vim.notify(name .. (vim.opt_local[opt]:get() and ' on' or ' off'))
  end
end
map('n', '<leader>uw', toggle('wrap', 'Wrap'), { desc = 'Toggle wrap' })
map('n', '<leader>us', toggle('spell', 'Spell'), { desc = 'Toggle spell' })
map('n', '<leader>un', toggle('relativenumber', 'Relative numbers'), { desc = 'Toggle relative numbers' })
map('n', '<leader>ud', function()
  vim.diagnostic.enable(not vim.diagnostic.is_enabled())
end, { desc = 'Toggle diagnostics' })
map('n', '<leader>uh', function()
  vim.lsp.inlay_hint.enable(not vim.lsp.inlay_hint.is_enabled({ bufnr = 0 }), { bufnr = 0 })
end, { desc = 'Toggle inlay hints' })

-- Plugin management (vim.pack)
map('n', '<leader>pu', function() vim.pack.update() end, { desc = 'Update plugins' })
map('n', '<leader>pm', '<cmd>Mason<cr>', { desc = 'Mason (LSP/tool installer)' })
