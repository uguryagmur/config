local group = vim.api.nvim_create_augroup('user_config', { clear = true })
local au = function(event, opts)
  opts.group = group
  vim.api.nvim_create_autocmd(event, opts)
end

-- Briefly highlight yanked text
au('TextYankPost', { callback = function() vim.hl.on_yank() end })

-- Reopen files at the last cursor position
au('BufReadPost', {
  callback = function(ev)
    local mark = vim.api.nvim_buf_get_mark(ev.buf, '"')
    local lines = vim.api.nvim_buf_line_count(ev.buf)
    if mark[1] > 0 and mark[1] <= lines and vim.bo[ev.buf].filetype ~= 'gitcommit' then
      pcall(vim.api.nvim_win_set_cursor, 0, mark)
    end
  end,
})

-- Show the cursorline only in the focused window (makes the active split obvious)
au({ 'WinEnter', 'BufEnter', 'InsertLeave' }, {
  callback = function()
    if vim.w.auto_cursorline then
      vim.wo.cursorline = true
      vim.w.auto_cursorline = nil
    end
  end,
})
au({ 'WinLeave', 'InsertEnter' }, {
  callback = function()
    if vim.wo.cursorline and vim.bo.filetype ~= 'NvimTree' then
      vim.w.auto_cursorline = true
      vim.wo.cursorline = false
    end
  end,
})

-- Keep splits equal when the terminal is resized
au('VimResized', { command = 'tabdo wincmd =' })

-- Reload files changed outside of Neovim (e.g. by an AI agent)
au({ 'FocusGained', 'TermClose', 'TermLeave' }, { command = 'silent! checktime' })

-- Close helper windows with q (quits Neovim if it is the last window,
-- e.g. man pages opened through MANPAGER='nvim +Man!')
au('FileType', {
  pattern = { 'help', 'qf', 'man', 'checkhealth', 'lspinfo', 'nvim-pack' },
  callback = function(ev)
    vim.bo[ev.buf].buflisted = false
    vim.keymap.set('n', 'q', function()
      if not pcall(vim.cmd.close) then vim.cmd.quit() end
    end, { buffer = ev.buf, silent = true, desc = 'Close window' })
  end,
})

-- Prose-friendly settings for markdown/text
au('FileType', {
  pattern = { 'markdown', 'text', 'gitcommit' },
  callback = function()
    vim.opt_local.wrap = true
    vim.opt_local.linebreak = true
  end,
})

-- Terminal buffers: no numbers, start in insert mode
au('TermOpen', {
  callback = function()
    vim.opt_local.number = false
    vim.opt_local.relativenumber = false
    vim.opt_local.signcolumn = 'no'
    vim.cmd.startinsert()
  end,
})

-- Create missing parent directories on save
au('BufWritePre', {
  callback = function(ev)
    if ev.match:match('^%w%w+:[\\/][\\/]') then return end
    local file = vim.uv.fs_realpath(ev.match) or ev.match
    vim.fn.mkdir(vim.fn.fnamemodify(file, ':p:h'), 'p')
  end,
})
