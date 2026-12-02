local o = vim.opt

-- UI
o.number = true
o.relativenumber = true
o.cursorline = true
o.signcolumn = 'yes'
o.showmode = false -- mode is shown in the statusline
o.laststatus = 3 -- single global statusline
o.termguicolors = true
o.winborder = 'rounded' -- borders for all floating windows (hover, diagnostics, ...)
o.pumheight = 12
o.scrolloff = 8
o.sidescrolloff = 8
o.smoothscroll = true
o.wrap = false
o.linebreak = true
o.breakindent = true
o.list = true
o.listchars = { tab = '» ', trail = '·', nbsp = '␣' }
o.fillchars = { eob = ' ', fold = ' ', foldopen = '\u{f47c}', foldclose = '\u{f460}', foldsep = ' ' }
o.shortmess:append('I') -- no intro screen
o.splitright = true
o.splitbelow = true

-- Editing
o.mouse = 'a'
o.expandtab = true
o.shiftwidth = 4
o.tabstop = 4
o.softtabstop = 4
o.shiftround = true
o.virtualedit = 'block'
o.confirm = true -- ask instead of failing on :q with unsaved changes
o.undofile = true
o.ignorecase = true
o.smartcase = true
o.inccommand = 'split' -- live preview of :s substitutions
o.updatetime = 250
o.timeoutlen = 400
o.completeopt = { 'menu', 'menuone', 'noselect' }

-- Folding (treesitter sets foldexpr per buffer; start with everything open)
o.foldlevel = 99
o.foldlevelstart = 99
o.foldtext = ''

-- System clipboard (scheduled: it can slow down startup)
vim.schedule(function()
  o.clipboard = 'unnamedplus'
end)

-- Diagnostics
local sev = vim.diagnostic.severity
vim.diagnostic.config({
  severity_sort = true,
  update_in_insert = false,
  underline = true,
  virtual_text = { spacing = 2, source = 'if_many', prefix = '●' },
  float = { source = 'if_many' },
  signs = vim.g.have_nerd_font and {
    text = {
      [sev.ERROR] = '\u{f015a} ',
      [sev.WARN] = '\u{f002a} ',
      [sev.INFO] = '\u{f02fd} ',
      [sev.HINT] = '\u{f0336} ',
    },
  } or true,
})
