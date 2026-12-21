-- diffview.nvim: full-file diff views, mostly for reviewing what pi wrote.
--   :DiffviewOpen HEAD~1..HEAD   one /rpi phase (last commit only)
--   :DiffviewOpen main...HEAD    the whole run branch vs the default branch
--   :DiffviewOpen HEAD~1         last commit + uncommitted work
-- Inside a view: g? shows every key, q closes the view.
local actions = require('diffview.actions')
require('diffview').setup({
  enhanced_diff_hl = true, -- stronger intra-line diff highlight; easier review
  keymaps = {
    -- Defaults stay as they are; only add q to close the view from the diff
    -- and file panels too (the plugin only maps q in its help/option panels).
    view = {
      { 'n', 'q', actions.close, { desc = 'Close Diffview' } },
    },
    file_panel = {
      { 'n', 'q', '<cmd>DiffviewClose<cr>', { desc = 'Close Diffview' } },
    },
    file_history_panel = {
      { 'n', 'q', '<cmd>DiffviewClose<cr>', { desc = 'Close Diffview' } },
    },
  },
})

-- Default branch for branch reviews. Ask git for origin/HEAD first, then fall
-- back to main, then master (checked as local or remote-tracking branches).
local function default_branch()
  local sym = vim.system({ 'git', 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD' }, { text = true }):wait()
  if sym.code == 0 then
    local ref = vim.trim(sym.stdout or ''):gsub('^origin/', '')
    if ref ~= '' then return ref end
  end
  for _, name in ipairs({ 'main', 'master' }) do
    for _, ref in ipairs({ 'refs/heads/' .. name, 'refs/remotes/origin/' .. name }) do
      vim.fn.system({ 'git', 'rev-parse', '--verify', '--quiet', ref })
      if vim.v.shell_error == 0 then return name end
    end
  end
  return 'main'
end

-- Top-level directory of the current git repo (nil outside a repo).
local function git_root()
  local out = vim.fn.systemlist({ 'git', 'rev-parse', '--show-toplevel' })
  if vim.v.shell_error ~= 0 or not out[1] then return nil end
  return out[1]
end

-- Global keymaps (<leader>g is the git group; existing keys stay untouched).
local map = vim.keymap.set
map('n', '<leader>gv', function()
  vim.cmd('DiffviewOpen')
end, { desc = 'Diffview: working tree changes' })
map('n', '<leader>gV', function()
  pcall(vim.cmd, 'DiffviewClose')
end, { desc = 'Diffview: close' })
map('n', '<leader>gh', function()
  vim.cmd('DiffviewFileHistory %')
end, { desc = 'Diffview: history of this file' })
map('n', '<leader>gH', function()
  vim.cmd('DiffviewFileHistory')
end, { desc = 'Diffview: history of the repo' })
map('n', '<leader>gl', function()
  vim.cmd('DiffviewOpen HEAD~1..HEAD')
end, { desc = 'Diffview: last commit (one /rpi phase)' })
map('n', '<leader>gm', function()
  vim.cmd('DiffviewOpen ' .. default_branch() .. '...HEAD')
end, { desc = 'Diffview: branch vs default branch (a /rpi run)' })

-- Commands:
--   :RpiReview [phase|run|<run-id>]  phase = last commit (default)
--                                    run   = current branch vs default branch
--                                    <id>  = default branch vs rpi/<id>
--   :RpiRun [run-id]                 jump to a run directory under thoughts/rpi/
vim.api.nvim_create_user_command('RpiReview', function(opts)
  local arg = opts.args ~= '' and opts.args or 'phase'
  if arg == 'phase' then
    vim.cmd('DiffviewOpen HEAD~1..HEAD')
  elseif arg == 'run' then
    vim.cmd('DiffviewOpen ' .. default_branch() .. '...HEAD')
  else
    vim.cmd('DiffviewOpen ' .. default_branch() .. '...rpi/' .. arg)
  end
end, {
  nargs = '?',
  desc = 'Review pi output: phase (last commit), run (branch), or a run id',
  complete = function(arg_lead)
    -- List rpi/* branches but complete only the run id after rpi/.
    local out = vim.fn.systemlist({ 'git', 'for-each-ref', '--format=%(refname:short)', 'refs/heads/rpi' })
    local ids = {}
    for _, ref in ipairs(out) do
      local id = ref:match('^rpi/(.+)$')
      if id and id:sub(1, #arg_lead) == arg_lead then ids[#ids + 1] = id end
    end
    table.sort(ids)
    return ids
  end,
})

-- Open a run's directory (plan.md, decision.md, research/, reviews/) in
-- nvim-tree, so the docs are one keystroke away from the code.
vim.api.nvim_create_user_command('RpiRun', function(opts)
  local root = git_root()
  if not root then
    vim.notify('RpiRun: not inside a git repository', vim.log.levels.WARN)
    return
  end
  local base = root .. '/thoughts/rpi'
  local id = opts.args ~= '' and opts.args or nil
  if not id then
    -- Run ids start with a timestamp, so a lexicographic sort picks the newest;
    -- fall back to mtime for hand-made names.
    local entries = {}
    for _, name in ipairs(vim.fn.readdir(base)) do
      local path = base .. '/' .. name
      if vim.fn.isdirectory(path) == 1 then
        local st = vim.uv.fs_stat(path)
        entries[#entries + 1] = { name = name, mtime = st and st.mtime.sec or 0 }
      end
    end
    if #entries == 0 then
      vim.notify('RpiRun: no run directories in ' .. base, vim.log.levels.WARN)
      return
    end
    table.sort(entries, function(a, b)
      if a.mtime == b.mtime then return a.name < b.name end
      return a.mtime < b.mtime
    end)
    id = entries[#entries].name
  end
  local dir = base .. '/' .. id
  if vim.fn.isdirectory(dir) == 0 then
    vim.notify('RpiRun: no such run directory ' .. dir, vim.log.levels.WARN)
    return
  end
  require('nvim-tree.api').tree.open({ path = dir })
end, {
  nargs = '?',
  desc = 'Open a pi /rpi run directory in nvim-tree (default: newest)',
})
