-- Colorschemes. Pick one with <leader>fc (live preview); the choice is remembered.
-- Good high-contrast picks: kanagawa-wave, kanagawa-dragon, tokyonight-night,
-- catppuccin-mocha, carbonfox.

local default = 'kanagawa-dragon' -- matches the tmux status bar colors
local state_file = vim.fn.stdpath('state') .. '/colorscheme'

-- Theme options are applied lazily, right before a theme is loaded,
-- so unused themes cost nothing at startup.
local setups = {
  kanagawa = function()
    require('kanagawa').setup({
      compile = false,
      colors = { theme = { all = { ui = { bg_gutter = 'none' } } } },
    })
  end,
  tokyonight = function() require('tokyonight').setup({ style = 'night' }) end,
  catppuccin = function()
    require('catppuccin').setup({
      flavour = 'mocha',
      integrations = { blink_cmp = true, gitsigns = true, mason = true, nvimtree = true, render_markdown = true },
    })
  end,
}
local done = {}

local group = vim.api.nvim_create_augroup('user_colorscheme', { clear = true })
vim.api.nvim_create_autocmd('ColorSchemePre', {
  group = group,
  callback = function(ev)
    for prefix, setup in pairs(setups) do
      if not done[prefix] and vim.startswith(ev.match, prefix) then
        done[prefix] = true
        setup()
      end
    end
  end,
})

-- Remember the last colorscheme
vim.api.nvim_create_autocmd('ColorScheme', {
  group = group,
  callback = function(ev)
    if vim.v.vim_did_enter == 1 then
      vim.fn.writefile({ ev.match }, state_file)
    end
  end,
})

local saved = vim.fn.filereadable(state_file) == 1 and vim.fn.readfile(state_file)[1] or nil
if not (saved and pcall(vim.cmd.colorscheme, saved)) then
  pcall(vim.cmd.colorscheme, default)
end
