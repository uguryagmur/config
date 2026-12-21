-- Plugin list, managed by Neovim's built-in vim.pack.
--   Update:  <leader>pu  (or :lua vim.pack.update())  -> review, then :write to apply
--   Remove:  delete the line below, restart, then :lua vim.pack.del({ 'name' })
-- Exact versions are pinned in ~/.config/nvim/nvim-pack-lock.json.

local gh = function(repo) return 'https://github.com/' .. repo end

-- Build steps. Must be registered before vim.pack.add().
vim.api.nvim_create_autocmd('PackChanged', {
  callback = function(ev)
    local name, kind, path = ev.data.spec.name, ev.data.kind, ev.data.path
    if kind ~= 'install' and kind ~= 'update' then return end

    if name == 'telescope-fzf-native.nvim' then
      local res = vim.system({ 'make' }, { cwd = path }):wait()
      if res.code ~= 0 then
        vim.notify('telescope-fzf-native build failed:\n' .. (res.stderr or ''), vim.log.levels.WARN)
      end
    elseif name == 'nvim-treesitter' and kind == 'update' then
      if not ev.data.active then vim.cmd.packadd('nvim-treesitter') end
      vim.cmd('TSUpdate') -- parsers must match the plugin version
    end
  end,
})

vim.pack.add({
  -- Colorschemes (only the active one is loaded; pick with <leader>fc)
  gh('rebelot/kanagawa.nvim'),
  gh('folke/tokyonight.nvim'),
  { src = gh('catppuccin/nvim'), name = 'catppuccin' },
  gh('EdenEast/nightfox.nvim'), -- includes 'carbonfox' (high contrast)

  -- Library of small modules: icons, statusline, pairs, surround, textobjects, key hints
  gh('nvim-mini/mini.nvim'),

  -- File tree
  gh('nvim-tree/nvim-tree.lua'),

  -- Fuzzy finder
  gh('nvim-lua/plenary.nvim'),
  gh('nvim-telescope/telescope.nvim'),
  gh('nvim-telescope/telescope-fzf-native.nvim'),

  -- Syntax (treesitter parsers; the 'main' branch targets Neovim 0.12)
  { src = gh('nvim-treesitter/nvim-treesitter'), version = 'main' },

  -- LSP + completion + formatting
  gh('neovim/nvim-lspconfig'),
  gh('mason-org/mason.nvim'),
  gh('mason-org/mason-lspconfig.nvim'),
  { src = gh('saghen/blink.cmp'), version = vim.version.range('1.*') }, -- stable tags ship prebuilt binaries
  gh('rafamadriz/friendly-snippets'),
  gh('stevearc/conform.nvim'),

  -- Git
  gh('lewis6991/gitsigns.nvim'),
  gh('sindrets/diffview.nvim'),

  -- Markdown
  gh('MeanderingProgrammer/render-markdown.nvim'),
  -- Images and mermaid diagrams in kitty (only the 'image' module; see plugins/images.lua)
  { src = gh('folke/snacks.nvim'), version = vim.version.range('2.*') },
}, { confirm = false })

require('plugins.colorscheme')
require('plugins.mini')
require('plugins.tree')
require('plugins.telescope')
require('plugins.treesitter')
require('plugins.lsp')
require('plugins.completion')
require('plugins.format')
require('plugins.git')
require('plugins.diffview')
require('plugins.markdown')
require('plugins.images')
