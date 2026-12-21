-- gitsigns: git changes in the sign column, hunk actions, blame.
require('gitsigns').setup({
  on_attach = function(buf)
    local gs = require('gitsigns')
    local map = function(mode, lhs, rhs, desc)
      vim.keymap.set(mode, lhs, rhs, { buffer = buf, desc = desc })
    end

    map('n', ']h', function() gs.nav_hunk('next') end, 'Next git hunk')
    map('n', '[h', function() gs.nav_hunk('prev') end, 'Prev git hunk')
    map('n', '<leader>gp', gs.preview_hunk, 'Preview hunk')
    map('n', '<leader>gs', gs.stage_hunk, 'Stage/unstage hunk')
    map('x', '<leader>gs', function() gs.stage_hunk({ vim.fn.line('.'), vim.fn.line('v') }) end, 'Stage selection')
    map('n', '<leader>gr', gs.reset_hunk, 'Reset hunk')
    map('x', '<leader>gr', function() gs.reset_hunk({ vim.fn.line('.'), vim.fn.line('v') }) end, 'Reset selection')

    -- Review keep/reject: same as gs/gr, then jump to the next hunk so a whole
    -- file can be accepted or undone hunk by hunk without moving the cursor.
    -- stage_hunk/reset_hunk take a callback that runs after the async action.
    map('n', '<leader>gk', function()
      gs.stage_hunk(nil, nil, function() gs.nav_hunk('next') end)
    end, 'Keep hunk (stage) + next')
    map('x', '<leader>gk', function()
      gs.stage_hunk({ vim.fn.line('.'), vim.fn.line('v') }, nil, function() gs.nav_hunk('next') end)
    end, 'Keep selection (stage) + next')
    map('n', '<leader>gx', function()
      gs.reset_hunk(nil, nil, function() gs.nav_hunk('next') end)
    end, 'Reject hunk (reset) + next')
    map('x', '<leader>gx', function()
      gs.reset_hunk({ vim.fn.line('.'), vim.fn.line('v') }, nil, function() gs.nav_hunk('next') end)
    end, 'Reject selection (reset) + next')

    -- Toggle comparing every buffer against the previous commit (HEAD~1), so
    -- one /rpi phase shows up as gitsigns hunks in the normal buffers.
    -- change_base(nil, true) restores the default index base for all buffers.
    map('n', '<leader>gD', function()
      if vim.g.rpi_base_head1 then
        gs.change_base(nil, true)
        vim.g.rpi_base_head1 = false
        vim.notify('Gitsigns base: index (restored)')
      else
        gs.change_base('HEAD~1', true)
        vim.g.rpi_base_head1 = true
        vim.notify('Gitsigns base: HEAD~1 (last commit)')
      end
    end, 'Toggle diff base HEAD~1')

    map('n', '<leader>gS', gs.stage_buffer, 'Stage buffer')
    map('n', '<leader>gR', gs.reset_buffer, 'Reset buffer')
    map('n', '<leader>gb', function() gs.blame_line({ full = true }) end, 'Blame line')
    map('n', '<leader>gB', gs.toggle_current_line_blame, 'Toggle inline blame')
    map('n', '<leader>gd', gs.diffthis, 'Diff against index')
    map({ 'o', 'x' }, 'ih', gs.select_hunk, 'Inner git hunk')
  end,
})
