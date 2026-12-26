-- snacks.nvim, only its image module: pictures and Mermaid diagrams inside nvim.
-- Works in kitty (also inside tmux, which needs `allow-passthrough on` in our
-- tmux.conf); Ptyxis cannot display images at all.
--   :lua Snacks.image.hover()      the image under the cursor (or the one on this line)
--   :lua Snacks.picker.images()    picker with every image in the project
--   :checkhealth snacks            what is missing
-- In markdown, images and mermaid code blocks are drawn inline. Mermaid needs
-- mermaid-cli:  npm install -g --prefix ~/.local @mermaid-js/mermaid-cli
require('snacks').setup({
  image = {
    -- Inside tmux, wrap the graphics sequences in tmux passthrough so the
    -- outer terminal draws them. snacks' built-in tmux support only wraps when
    -- it can name the client terminal, and with `extended-keys on` (needed for
    -- pi) Neovim never sees that reply, so its images reach tmux unescaped and
    -- are lost. pi renders mermaid itself, so no tmux query here either.
    env = { TERM = 'tmux' }, -- no TMUX flag: skips snacks' client-termname lookup
    detect = false, -- ... and overrides what it detected from $TERM
    -- Formulas are rendered as Unicode text by render-markdown (plugins/markdown.lua),
    -- so do not draw them as pictures too (that would need a TeX distribution).
    math = { enabled = false },
  },
})

-- Apply the tmux passthrough at the point where every graphics sequence is
-- written (snacks only consults its detect-time transform when it happens to
-- have seen the terminal reply).
local terminal = require('snacks.image.terminal')
if vim.env.TMUX then
  local passthrough = terminal.transform or function(data)
    return '\27Ptmux;' .. data:gsub('\27', '\27\27') .. '\27\\'
  end
  terminal.request = function(opts)
    local msg = {}
    for k, v in pairs(opts) do
      if k ~= 'data' then msg[#msg + 1] = string.format('%s=%s', k, v) end
    end
    if opts.q == nil then msg[#msg + 1] = 'q=2' end -- silent: kitty does not answer
    local data = '\27_G' .. table.concat(msg, ',') .. (opts.data and (';' .. opts.data) or '') .. '\27\\'
    terminal.write(passthrough(data))
  end
end

-- :SnacksImage - show the image under the cursor in a float
vim.api.nvim_create_user_command('SnacksImage', function() Snacks.image.hover() end, { desc = 'Image under cursor' })
vim.keymap.set('n', '<leader>mi', function() Snacks.image.hover() end, { desc = 'Image: hover under cursor' })
vim.keymap.set('n', '<leader>mI', function()
  Snacks.picker.files({ ft = { 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg' } })
end, { desc = 'Image: picker (project)' })
