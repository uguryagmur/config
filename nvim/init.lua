-- ~/.config/nvim/init.lua
-- Neovim 0.12+ config using the built-in plugin manager (vim.pack).

-- Leader keys must be set before any mapping is defined.
vim.g.mapleader = ' '
vim.g.maplocalleader = '\\'

-- Set to false if icons show up as boxes / question marks.
vim.g.have_nerd_font = true

-- nvim-tree replaces netrw.
vim.g.loaded_netrw = 1
vim.g.loaded_netrwPlugin = 1

-- Cache byte-compiled Lua modules for faster startup.
vim.loader.enable()

require('config.options')
require('config.keymaps')
require('config.autocmds')
require('plugins') -- installs (first run) + configures all plugins
