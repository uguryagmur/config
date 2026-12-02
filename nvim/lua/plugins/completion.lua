-- blink.cmp: fast completion (Rust fuzzy matcher, prebuilt binary).
-- It registers its LSP capabilities automatically.
--   <Tab>/<S-Tab> or <C-n>/<C-p> select | <CR> accept | <C-e> close
--   <C-Space> open menu / toggle docs | <C-b>/<C-f> scroll docs | <C-k> signature
require('blink.cmp').setup({
  keymap = {
    preset = 'enter',
    ['<Tab>'] = { 'select_next', 'snippet_forward', 'fallback' },
    ['<S-Tab>'] = { 'select_prev', 'snippet_backward', 'fallback' },
  },
  appearance = { nerd_font_variant = 'mono' },
  completion = {
    -- Nothing is selected until you choose; <CR> on an untouched menu inserts a newline.
    list = { selection = { preselect = false, auto_insert = true } },
    documentation = { auto_show = true, auto_show_delay_ms = 300 },
    menu = { draw = { treesitter = { 'lsp' } } },
  },
  signature = { enabled = true },
  sources = {
    default = { 'lsp', 'path', 'snippets', 'buffer' },
  },
  fuzzy = { implementation = 'prefer_rust_with_warning' },
})
