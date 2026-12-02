-- LSP: language servers are installed by Mason (:Mason) and started automatically.
--   C/C++  -> clangd          (needs compile_commands.json for real projects:
--                              cmake -DCMAKE_EXPORT_COMPILE_COMMANDS=ON, or `bear -- make`)
--   Python -> basedpyright (types) + ruff (lint, imports)
--   Rust   -> rust-analyzer   (needs a Rust toolchain: rustup)
--   Lua    -> lua_ls          (for editing this config)
--
-- Built-in Neovim LSP keys (always available):
--   K hover | grn rename | gra code action | grr references | gri implementation
--   grt type definition | gO document symbols | <C-s> (insert) signature help
--   [d / ]d prev/next diagnostic

require('mason').setup()

-- Per-server settings (merged on top of nvim-lspconfig's defaults)
vim.lsp.config('clangd', {
  cmd = {
    'clangd',
    '--background-index',
    '--clang-tidy',
    '--header-insertion=iwyu',
    '--completion-style=detailed',
    '--function-arg-placeholders',
    '--fallback-style=llvm',
  },
})

vim.lsp.config('basedpyright', {
  settings = {
    basedpyright = {
      analysis = { typeCheckingMode = 'standard' }, -- default 'recommended' is very noisy
    },
  },
})

vim.lsp.config('rust_analyzer', {
  settings = {
    ['rust-analyzer'] = {
      check = { command = 'clippy' }, -- lint on save with clippy
    },
  },
})

vim.lsp.config('lua_ls', {
  settings = {
    Lua = {
      runtime = { version = 'LuaJIT' },
      workspace = { checkThirdParty = false, library = { vim.env.VIMRUNTIME } },
      telemetry = { enable = false },
    },
  },
})

-- Install (once) and auto-enable these servers
require('mason-lspconfig').setup({
  ensure_installed = { 'clangd', 'basedpyright', 'ruff', 'rust_analyzer', 'lua_ls' },
  automatic_enable = true,
})

-- Non-LSP tools installed via Mason (formatters)
local tools = { 'clang-format' }
vim.defer_fn(function()
  local registry = require('mason-registry')
  registry.refresh(function()
    for _, name in ipairs(tools) do
      local ok, pkg = pcall(registry.get_package, name)
      if ok and not pkg:is_installed() then pkg:install() end
    end
  end)
end, 100)

-- Buffer-local keymaps when a server attaches
vim.api.nvim_create_autocmd('LspAttach', {
  group = vim.api.nvim_create_augroup('user_lsp_attach', { clear = true }),
  callback = function(ev)
    local client = vim.lsp.get_client_by_id(ev.data.client_id)
    if not client then return end
    local tb = require('telescope.builtin')
    local map = function(lhs, rhs, desc, mode)
      vim.keymap.set(mode or 'n', lhs, rhs, { buffer = ev.buf, desc = 'LSP: ' .. desc })
    end

    map('gd', tb.lsp_definitions, 'Goto definition')
    map('gD', vim.lsp.buf.declaration, 'Goto declaration')
    map('grr', tb.lsp_references, 'References')
    map('gri', tb.lsp_implementations, 'Goto implementation')
    map('grt', tb.lsp_type_definitions, 'Goto type definition')
    map('<leader>ca', vim.lsp.buf.code_action, 'Code action', { 'n', 'x' })
    map('<leader>cr', vim.lsp.buf.rename, 'Rename symbol')
    map('<leader>cs', tb.lsp_document_symbols, 'Document symbols')
    map('<leader>ci', tb.lsp_incoming_calls, 'Incoming calls')
    map('<leader>co', tb.lsp_outgoing_calls, 'Outgoing calls')

    if client.name == 'clangd' then
      map('<leader>ch', '<cmd>LspClangdSwitchSourceHeader<cr>', 'Switch source/header')
    end

    -- Let basedpyright handle hover in Python
    if client.name == 'ruff' then
      client.server_capabilities.hoverProvider = false
    end

    -- Inlay hints: on for Rust (very helpful while learning), toggle anywhere with <leader>uh
    if client.name == 'rust_analyzer' and client:supports_method('textDocument/inlayHint') then
      vim.lsp.inlay_hint.enable(true, { bufnr = ev.buf })
    end

    -- Make the key-hint popup aware of the new buffer-local mappings
    pcall(function() require('mini.clue').ensure_buf_triggers(ev.buf) end)
  end,
})
