# Neovim

Config: [`nvim/`](../nvim) → `~/.config/nvim` (Neovim **0.12+**, uses the built-in plugin manager `vim.pack`).

## The two keys to remember

- **Leader = `Space`.** Most custom keys start with it: `Space f f` = find files.
- **Press `Space` and wait.** A popup lists every key that can follow, grouped
  (`+find`, `+git`, `+code`...). The same works for `g`, `z`, `[`, `]`, `Ctrl+W`,
  `"` (registers), `'` and `` ` `` (marks), and `Ctrl+R` in insert mode.
  When you forget a key, start typing and read the popup.

`Space f k` searches all key mappings by description.

## Start screen

Opening `nvim` without a file shows a start screen. Type the **first letter** of an
action, or the **number** of a recent file in this folder, and it runs immediately:

`f` find file · `g` grep text · `r` recent files · `e` explorer · `n` new file ·
`c` config · `u` update plugins · `m` Mason · `q` quit · `1`–`6` recent files.

## Files layout

```
init.lua                   leader keys, global flags, loads everything below
lua/config/options.lua     editor options, diagnostics look
lua/config/keymaps.lua     general keymaps
lua/config/autocmds.lua    automatic behaviors (see "Automatic behaviors")
lua/plugins/init.lua       plugin list (vim.pack) + build hooks
lua/plugins/*.lua          one file per area: lsp, completion, telescope, tree, git, mini, ...
nvim-pack-lock.json        exact plugin versions (commit it)
```

## Plugins

| Area | Plugin |
|---|---|
| Plugin manager | built-in `vim.pack` |
| Fuzzy finder | telescope.nvim + telescope-fzf-native |
| File tree | nvim-tree.lua |
| Syntax & folding | nvim-treesitter (`main` branch) |
| LSP | nvim-lspconfig + mason.nvim + mason-lspconfig |
| Completion | blink.cmp + friendly-snippets |
| Formatting | conform.nvim |
| Git | gitsigns.nvim |
| Markdown | render-markdown.nvim (also renders LaTeX formulas as Unicode) |
| Images, Mermaid in buffers | snacks.nvim (image module only) |
| Small tools | mini.nvim: icons, statusline, pairs, surround, ai, bufremove, clue, notify, indentscope, hipatterns, starter |
| Themes | kanagawa (default: **kanagawa-dragon**), tokyonight, catppuccin, nightfox/carbonfox |

Language servers (installed automatically by Mason): **clangd** (C/C++),
**basedpyright** + **ruff** (Python), **rust-analyzer** (Rust), **lua_ls** (Lua).

---

## Keymaps

`<leader>` = `Space`. `C-x` = `Ctrl+X`, `A-x` = `Alt+X`, `S-x` = `Shift+X`.

### Basics

| Keys | Action |
|---|---|
| `<leader>w` | Save |
| `<leader>q` / `<leader>Q` | Quit window / quit all |
| `Esc` | Clear search highlight |
| `C-d` / `C-u` | Half page down / up (cursor stays centered) |
| `n` / `N` | Next / previous search match (centered) |
| `j` / `k` | Move by screen line in wrapped text (counts like `5j` still work) |
| `u` / `C-r` | Undo / redo (undo history survives restarts) |

### Windows (splits) and buffers (open files)

| Keys | Action |
|---|---|
| `<leader>\|` / `<leader>-` | Split right / split below |
| `C-h` `C-j` `C-k` `C-l` | Move to the window left / down / up / right |
| `C-Up` `C-Down` `C-Left` `C-Right` | Resize window |
| `C-w o` / `C-w q` / `C-w =` | Only this window / close window / equalize sizes |
| `<leader><leader>` or `<leader>fb` | Pick an open buffer (most recent first; `C-d` closes the highlighted one) |
| `[b` / `]b` | Previous / next buffer |
| `<leader>bd` | Close buffer (keeps the window layout) |
| `<leader>bo` | Close all other buffers |

The focused window is the one with the highlighted cursor line.

These `C-h/j/k/l` move between **nvim** windows. To move between **tmux** panes
use `Ctrl+/` then `h/j/k/l` (see [tmux.md](tmux.md)).

### Editing

| Keys | Action |
|---|---|
| `gcc` / `gc{motion}` / `gc` (visual) | Toggle comment: line / motion (`gcip` = paragraph) / selection |
| `A-j` / `A-k` | Move line (or selection) down / up |
| `<` / `>` (visual) | Indent left / right and keep the selection |
| `<leader>p` (visual) | Paste over the selection without losing what you copied |
| `[Space` / `]Space` | Add an empty line above / below |
| `zc` `zo` `za` `zR` `zM` | Fold close / open / toggle / open all / close all (treesitter folds) |
| `:%s/old/new/g` | Replace in the file; the result previews live in a split while you type |

Brackets and quotes close automatically (`mini.pairs`).

**Surround** (`mini.surround`):

| Keys | Action | Example |
|---|---|---|
| `sa{motion}{char}` | Add | `saiw"` → wrap word in `"…"`; visual `sa)` wraps the selection |
| `sd{char}` | Delete | `sd'` removes the surrounding `'…'` |
| `sr{old}{new}` | Replace | `sr"'` turns `"…"` into `'…'` |
| `sf` / `sF` | Find next / previous surrounding | |
| `sh` | Highlight surrounding | |

`f` = function call (`saiwf` then type the name), `t` = HTML tag.

**Text objects** (use after an operator like `d`, `c`, `y`, `v`; `a` = around, `i` = inside):

| Object | Selects |
|---|---|
| `i(` `a(` `ib` `ab` | Inside / around brackets: `(` `[` `{` (`b` = any bracket) |
| `i"` `a"` `iq` `aq` | Inside / around quotes (`q` = any quote) |
| `if` `af` | Function **call** (`cif` = change arguments) |
| `ia` `aa` | Function **argument** (`daa` = delete argument and its comma) |
| `it` `at` | HTML/XML tag |
| `ii` `ai` | Current **indent scope** (body / with the border lines) |
| `in(` `il(` … | The next / last such object, even if the cursor is not inside |

`[i` / `]i` jump to the start / end of the current indent scope, which is shown
as a thin `│` line.

### Find (Telescope)

| Keys | Find |
|---|---|
| `<leader>ff` | Files (hidden files included, `.gitignore` respected) |
| `<leader>fF` | Files including ignored ones |
| `<leader>fg` | Text in the project (live grep) |
| `<leader>fw` | The word under the cursor in the project |
| `<leader>f/` | Text in the current file |
| `<leader>fr` | Recent files |
| `<leader>fb` / `<leader><leader>` | Open buffers |
| `<leader>fd` | Diagnostics (errors/warnings) |
| `<leader>fs` / `<leader>fS` | Symbols in this file / in the workspace |
| `<leader>fh` | Help pages |
| `<leader>fk` | Keymaps |
| `<leader>fc` | **Colorscheme** with live preview (your choice is remembered) |
| `<leader>fq` | Quickfix list |
| `<leader>fR` | Resume the last search |
| `<leader>fn` | Neovim config files |
| `<leader>fN` | Notification history |

Inside the picker:

| Keys | Action |
|---|---|
| type | Fuzzy filter (`'exact`, `^start`, `end$`, `!exclude`) |
| `C-j` / `C-k` (or `C-n` / `C-p`, arrows) | Move down / up |
| `Enter` | Open |
| `C-v` / `C-x` / `C-t` | Open in vertical split / horizontal split / tab |
| `Tab` | Mark multiple entries |
| `C-q` | Send results (or marked ones) to the **quickfix list** |
| `C-u` / `C-d` | Scroll the preview |
| `Esc` then `?` | Show all picker keys (normal mode); `Esc` again closes |
| `C-c` | Close |

**Search and replace in the whole project:** `<leader>fg`, type the text, press `C-q`, then
`:cdo s/old/new/g | update`.

### File tree (nvim-tree)

| Keys | Action |
|---|---|
| `<leader>e` | Toggle the tree |
| `<leader>E` | Open the tree at the current file |

Inside the tree (`g?` shows all keys):

| Keys | Action | Keys | Action |
|---|---|---|---|
| `Enter` / `o` / double-click | Open | `a` | New file (end with `/` for a folder) |
| `Tab` | Preview (stay in tree) | `r` / `e` | Rename / rename without extension |
| `C-v` / `C-x` / `C-t` | Open in vsplit / split / tab | `d` / `D` | Delete / move to trash |
| `BS` | Close folder | `x` / `c` / `p` | Cut / copy / paste |
| `P` | Go to parent folder | `y` / `Y` / `gy` | Copy name / relative path / absolute path |
| `-` / `C-]` | Root one level up / root here | `H` / `I` | Toggle dotfiles / git-ignored files |
| `E` / `W` | Expand all / collapse all | `f` / `F` | Filter by name / clear filter |
| `[c` / `]c` | Previous / next git change | `R` | Refresh |
| `[e` / `]e` | Previous / next diagnostic | `s` | Open with the system app |
| `m` | Mark (then `bd` delete / `bmv` move marked) | `q` | Close the tree |

### Code: LSP (C/C++, Python, Rust, Lua)

| Keys | Action |
|---|---|
| `K` | Hover documentation (press again to enter the window) |
| `gd` / `gD` | Go to definition / declaration |
| `grr` | References |
| `gri` | Implementations |
| `grt` | Type definition |
| `grn` or `<leader>cr` | Rename symbol everywhere |
| `gra` or `<leader>ca` | Code action (quick fixes, imports...) |
| `gO` or `<leader>cs` | Symbols in this file |
| `<leader>ci` / `<leader>co` | Incoming / outgoing calls |
| `<leader>ch` | C/C++: switch between source and header |
| `C-s` (insert mode) | Signature help |
| `C-o` / `C-i` | Jump back / forward (after `gd` etc.) |

**Diagnostics** (errors and warnings, shown at the end of the line and in the sign column):

| Keys | Action |
|---|---|
| `]d` / `[d` | Next / previous diagnostic |
| `]D` / `[D` | Last / first diagnostic in the file |
| `<leader>cd` or `C-w d` | Show the full message under the cursor |
| `<leader>cq` | All diagnostics of this file in the location list |
| `<leader>fd` | All diagnostics in a picker |

**C/C++:** clangd needs a `compile_commands.json` to understand real projects.
Generate it with `cmake -DCMAKE_EXPORT_COMPILE_COMMANDS=ON` or `bear -- make`.
`.cu` files work too.

### Completion (blink.cmp)

The menu opens as you type. Nothing is selected until you choose:

| Keys | Action |
|---|---|
| `Tab` / `S-Tab` | Select next / previous (also jumps through snippet fields) |
| `C-n` / `C-p`, `Down` / `Up` | Select next / previous |
| `Enter` | Accept the selection (inserts a newline if nothing is selected) |
| `C-Space` | Open the menu / toggle the documentation |
| `C-e` | Close the menu |
| `C-b` / `C-f` | Scroll the documentation |
| `C-k` | Toggle function signature help |

### Formatting (conform.nvim)

| Keys | Action |
|---|---|
| `<leader>cf` | Format the file (or the selection) |
| `<leader>uf` | Toggle format-on-save |

Formatters: clang-format (C/C++), ruff (Python), rustfmt (Rust), LSP for the rest.
C/C++ is formatted on save **only if** the project has a `.clang-format` file, so
existing code is never reformatted by surprise.

### Git (gitsigns + Telescope)

Changed lines are marked in the sign column.

| Keys | Action |
|---|---|
| `]h` / `[h` | Next / previous changed block (hunk) |
| `<leader>gp` | Preview the hunk |
| `<leader>gs` / `<leader>gr` | Stage / reset the hunk (or the selected lines in visual mode) |
| `<leader>gS` / `<leader>gR` | Stage / reset the whole file |
| `<leader>gb` | Blame for the current line (full commit) |
| `<leader>gB` | Toggle inline blame on every line |
| `<leader>gd` | Diff against the index |
| `<leader>gc` / `<leader>gC` | Commits (project / this file) |
| `<leader>gt` | Git status (changed files) |
| `ih` (with `d`, `y`, `v`...) | The hunk as a text object |

### Markdown

Markdown renders inside the buffer (headings, tables, code blocks, checkboxes).
The line under the cursor shows the raw text, and so does insert mode.

| Keys | Action |
|---|---|
| `<leader>mr` | Toggle rendering |
| `<leader>mp` | Rendered preview in a side window |

#### Formulas (LaTeX)

`$E = mc^2$`, `$$\int_0^1 x^2\,dx$$` and ```` ```math ```` blocks are rendered as
Unicode maths on a line under the source; the source text stays editable.

```text
  1   Inline $E = mc^2$ and $a^2+b^2=c^2$ mid-text.
             E = mc²        a²+b² = c²
  3 $$
  4 \int_0^1 x^2\,dx = \frac{1}{3}
  5 $$
      ∫₀¹ x² dx = 1/3
```

- The converter is `pi-latex` (`nvim/scripts/pi-latex`, linked into `~/.local/bin`),
  which calls **pi's own renderer**, so pi and nvim show formulas identically.
  Fallback: `latex2text` (install with
  `python3 -m venv ~/.local/venvs/latex && ~/.local/venvs/latex/bin/pip install pylatexenc`).
- **No LaTeX distribution is needed** and it works in every terminal (kitty, Ptyxis,
  inside tmux), because the result is text, not an image.
- What it does: superscripts/subscripts, Greek, operators, roots, `\frac` → `(a+b)/c`,
  sums/integrals with limits, matrices as `⎛ a │ b ⎞`. What it cannot do: stacked
  fractions, multi-line integration limits, custom macros - it is a reading aid,
  not a typesetter.
- `.tex` files get syntax highlighting (treesitter `latex` parser). Formula
  rendering applies to markdown only.
- Nothing to install for pi itself: it already renders formulas in messages this way.

Prefer the 2-D layout (stacked fractions, limits under the sum/integral)? Run a
second symlink under the name `pi-latex-display` and point the converter at it in
`lua/plugins/markdown.lua`:

```lua
converter = { 'pi-latex-display', 'latex2text' },
```

```text
\frac{a+b}{c}                                        pi-latex:  (a+b)/c
                                                      pi-latex-display:  a+b
                                                                         ───
                                                                          c
```

That makes long formulas read like typeset maths, at the cost of several lines per
formula - noisy for `$x^2$` in a sentence. pi does exactly this for `$$...$$` blocks
and keeps inline formulas on one line.

For typeset-quality images inside kitty instead, a TeX engine is required
(`texlive-scheme-basic`, or a `tectonic` binary) plus re-enabling snacks' math
renderer (`math = { enabled = true }` in `lua/plugins/images.lua`).

**Images and Mermaid** (snacks.nvim's image module, `lua/plugins/images.lua`): in
kitty, `![alt](image.png)` and ```` ```mermaid ```` blocks are drawn as pictures
right in the buffer; inside tmux too (`allow-passthrough on`). Mermaid needs
mermaid-cli once: `npm install -g --prefix ~/.local @mermaid-js/mermaid-cli`.
Ptyxis cannot display images, so there the source stays text.

| Keys | Action |
|---|---|
| `<leader>mi` | Image under the cursor, in a float (`:SnacksImage`) |
| `<leader>mI` | Picker with every image in the project |

Full setup and why: [kitty.md](kitty.md#images-and-mermaid-in-nvim).

### Terminal

| Keys | Action |
|---|---|
| `<leader>tt` / `<leader>tv` | Terminal at the bottom / on the right |
| `Esc Esc` | Back to normal mode (to scroll / copy); `i` to type again |

In tmux it is usually easier to use a tmux pane (`Ctrl+/` then `-` or `|`).

### Toggles (`<leader>u…`)

| Keys | Toggle |
|---|---|
| `<leader>uw` | Line wrap |
| `<leader>us` | Spell check (`]s` next error, `z=` suggestions) |
| `<leader>un` | Relative line numbers |
| `<leader>ud` | Diagnostics |
| `<leader>uh` | Inlay hints (types and parameter names inline; on by default for Rust) |
| `<leader>uf` | Format on save |
| `<leader>ui` | Indent scope line |

### Plugins

| Keys | Action |
|---|---|
| `<leader>pu` | Update plugins: review the list, `:w` to apply, `:q` to cancel |
| `<leader>pm` | Mason: install/update language servers and tools (`g?` for help) |

---

## Automatic behaviors

- **Files changed outside nvim** (by pi, git...) reload when you come back to nvim.
- The cursor returns to where it was when a file is reopened.
- Yanked (copied) text flashes briefly.
- The system clipboard is used for `y` / `p` (`unnamedplus`).
- Saving a file in a folder that doesn't exist creates the folder.
- `q` closes help, quickfix, man pages and other helper windows.
- Markdown / text / git commit messages wrap lines.
- Splits are equalized when the terminal is resized.
- The cursor line shows only in the focused window and hides while typing.
- `TODO`, `FIXME`, `HACK`, `NOTE` are highlighted, and colors like `#8ba4b0` are
  shown in their own color.
- Messages and LSP progress (e.g. "clangd: indexing") appear briefly at the top right.
- Man pages open in nvim (`man ls`): `gO` shows an outline, `K` on a word opens its page, and `q` quits.

## Maintenance

| Task | How |
|---|---|
| Update plugins | `<leader>pu` → review → `:w` → restart nvim |
| Health check | `:checkhealth vim.pack vim.lsp nvim-treesitter telescope blink.cmp` |
| Add a treesitter language | `:TSInstall <lang>` or add it to `lua/plugins/treesitter.lua` |
| Add a language server | `:Mason`, install it (enabled automatically); settings go in `lua/plugins/lsp.lua` |
| Change the colorscheme | `<leader>fc` (remembered). Default for new machines: `lua/plugins/colorscheme.lua` |
| Remove a plugin | delete its line in `lua/plugins/init.lua`, restart, `:lua vim.pack.del({'name'})` |
| No Nerd Font? | set `vim.g.have_nerd_font = false` in `init.lua` (plain icons) |

**Requirements** (Fedora): `sudo dnf install neovim git gcc make ripgrep fd-find tree-sitter-cli nodejs wl-clipboard`
plus a Nerd Font (the Symbols Nerd Font in `~/.local/share/fonts` is enough).
