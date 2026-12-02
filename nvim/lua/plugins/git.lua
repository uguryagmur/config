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
    map('n', '<leader>gS', gs.stage_buffer, 'Stage buffer')
    map('n', '<leader>gR', gs.reset_buffer, 'Reset buffer')
    map('n', '<leader>gb', function() gs.blame_line({ full = true }) end, 'Blame line')
    map('n', '<leader>gB', gs.toggle_current_line_blame, 'Toggle inline blame')
    map('n', '<leader>gd', gs.diffthis, 'Diff against index')
    map({ 'o', 'x' }, 'ih', gs.select_hunk, 'Inner git hunk')
  end,
})
