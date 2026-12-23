# kitty

Config: [`kitty/`](../kitty), installed as `~/.config/kitty`. Reload after editing:
`Ctrl+Shift+F5`.

kitty is the recommended terminal for this setup. It looks like the Fedora terminal (Ptyxis), and in addition
shows images and Mermaid diagrams in nvim and sends every key correctly to pi. Open it, run `dev` in a project, and
use tmux for splits and tabs ([tmux.md](tmux.md)). From kitty itself you need little more than `Ctrl+=` / `Ctrl+-`
(font size), `Ctrl+Shift+C` / `Ctrl+Shift+V` (copy, paste) and `Ctrl+click` (open a link).

```bash
sudo dnf install kitty
./install.sh --links   # links kitty/ (or ./install.sh: everything, incl. the Nerd Font)
```

## Look: the same as the Fedora terminal

Ptyxis is set to **Symbols Nerd Font Mono 10**. That font only contains icons, so
Ptyxis takes the letters from the next font in line, **Noto Sans Mono**. kitty uses a
real **Nerd Font** instead (see "Nerd Font" below), with kitty's built-in Symbols Nerd
Font (`/usr/lib64/kitty/fonts/`) as the fallback:

| | Ptyxis | kitty |
|---|---|---|
| Letters | Noto Sans Mono 10 | `font_family "JetBrainsMono Nerd Font Mono"`, `font_size 10.0` |
| Icons | Symbols Nerd Font (fallback) | in the same font, built-in Symbols Nerd Font as fallback |
| Text / background | `#cfcfcf` on `#000000` (High Contrast, dark) | `themes/ptyxis-high-contrast.conf` |
| 16 colors | gnome-high-contrast palette | same values |
| Selection | GNOME accent color (yours: red) | `#e62d42` |
| Window | 158×69 characters | `initial_window_width/height 158c/69c` |
| Cursor | block, not blinking | `cursor_shape block`, `cursor_blink_interval -1` |
| Window titlebar | `#303030` | `wayland_titlebar_color #303030` |

### Nerd Font

A Nerd Font is a normal coding font with thousands of icons (file types, git, powerline
separators) patched in. nvim-tree, the statusline, tmux and pi draw those icons, so the terminal
font must have them. kitty uses **JetBrainsMono Nerd Font Mono**: the *Mono* family keeps every
icon exactly one cell wide, so nothing overlaps.

| Task | How |
|---|---|
| Install the font (once per machine) | `~/Shop/config/kitty/scripts/install-nerd-font.sh` (also offered by `bootstrap.sh`). Downloads the release from github.com/ryanoasis/nerd-fonts to `~/.local/share/fonts/NerdFonts/JetBrainsMono/` and runs `fc-cache`; safe to repeat |
| Use another font | `install-nerd-font.sh FiraCode` (also `Hack`, `CascadiaCode`, `Meslo`, `Iosevka`, `SourceCodePro`, ...), then change `font_family` in `kitty/kitty.conf` to its family name (`fc-list : family | grep -i "nerd font mono"`) and press `Ctrl+Shift+F5` |
| Pick interactively | `kitten choose-fonts` (run inside kitty): shows previews and writes the result into your config |
| Check which file kitty uses | `kitty +runpy 'from kitty.fonts.common import get_font_files; from kitty.config import load_config; print(get_font_files(load_config("$HOME/.config/kitty/kitty.conf"))["medium"]["path"])'` |
| Icons show as boxes | the font is not installed (kitty then falls back to its built-in Symbols font for icons only); install it and reload. In nvim `vim.g.have_nerd_font` must be `true` (it is) |
| Ligatures (`->` `=>` `!=` drawn as one glyph) bother you | `disable_ligatures always` in `kitty.conf` (or `cursor`: plain text on the cursor line) |

The font files are not in this repo (about 7 MB, licensed SIL OFL; machine-local like the other
fonts in `~/.local/share/fonts/`). The script fetches them, so a fresh machine only needs
`bootstrap.sh`.

Tweaks:
- **Font size**: `Ctrl+=` / `Ctrl+-` / `Ctrl+0` (also in the config), or `font_size`
  (fractions work: `9.5`).
- **Thicker or thinner text**: `modify_font cell_height 105%` or
  `text_composition_strategy 1.2 0`. Font *rendering* still differs slightly:
  kitty draws glyphs itself, VTE uses Pango.
- **Palette**: swap the `include` in `kitty.conf` to `themes/kanagawa-dragon.conf`
  (the nvim/tmux colors). [Gogh](https://gogh-co.github.io/Gogh/) has hundreds more.
- **Padding**: `window_padding_width 3 6` (top/bottom, left/right).

## What works where

| | kitty | Ptyxis |
|---|---|---|
| Ctrl+H / Ctrl+J in pi (INSERT mode) | native | through `terminal-keys` (pi extension) |
| Shift+Enter in pi | native, also in tmux | impossible (same byte as Enter) |
| Images: nvim (snacks.nvim), pi | yes | no (Ptyxis has no graphics protocol) |
| Mermaid in nvim | drawn as a picture | rendered text only ([browser view](pi.md#data-flow-reports)) |
| LaTeX formulas in markdown ($x^2$, $$...$$, ```math) | rendered as Unicode maths under the source | same |
| LaTeX formulas in pi messages | Unicode maths (pi renders them itself) | same |
| Mermaid in pi | text art | text art |
| True color, curly underlines, clickable links | yes | yes |
| `t`, `dev`, tmux sessions | yes | yes |
| Jump between prompts (`Ctrl+Shift+Z`/`X`), last output in a pager (`Ctrl+Shift+G`) | yes, kitty shell integration | messages only |
| Notification when a command >15 s finishes in an unfocused window | yes | no |

## Keys (kitty's defaults, plus what Ptyxis had)

| Keys | Action |
|---|---|
| `Ctrl+=` `Ctrl+-` `Ctrl+0` | Font bigger / smaller / reset |
| `Ctrl+Shift+T` / `Ctrl+Shift+W` | New tab / close tab |
| `Ctrl+PageDown` / `Ctrl+PageUp`, `Ctrl+Shift+>` / `<` | Next / previous tab |
| `Ctrl+Alt+Shift+>` / `<` | Move tab right / left |
| `Ctrl+Shift+C` / `Ctrl+Shift+V` | Copy / paste |
| `Ctrl+Shift+Up` / `Down` | Scroll |
| `Ctrl+Shift+Z` / `X` | Jump to the next / previous prompt (shell integration) |
| `Ctrl+Shift+G` | Show the last command's output in a pager |
| `Ctrl+click` | Open a link (a plain click only selects, like Ptyxis) |
| `Ctrl+Shift+F5` | Reload the config |
| `Ctrl+Shift+F2` | Open the full default config with all options documented |

Every key can be changed with `map`/`mouse_map` in `kitty.conf`; `kitten
choose-fonts` (run in a kitty window) picks a font interactively and prints it in
the right syntax. `kitty +kitten themes` previews color themes.

## Shift+Enter

```conf
map shift+enter send_text all \x1b[13;2u
```

In kitty every program already receives a distinct Shift+Enter, except behind
something that expects old-style keys. This map makes kitty send the extended
code unconditionally, so:

- **tmux** understands it and gives pi a real Shift+Enter (new line) - this is the
  one place where it is needed;
- **bash** gets a byte it would otherwise print as text; the bashrc binds it to
  `accept-line` (so Shift+Enter works as Enter);
- **nvim / pi** read it natively anyway.

## LaTeX formulas

Formulas are rendered as Unicode maths by render-markdown.nvim, using pi's own
renderer (`pi-latex`, linked into `~/.local/bin`), so nvim and pi agree and no TeX
installation is needed. Works in both terminals. Details, the 2-D layout option and
the image-based alternative: [nvim.md](nvim.md#formulas-latex).

## Images and Mermaid in nvim

`nvim/lua/plugins/images.lua` enables [snacks.nvim](https://github.com/folke/snacks.nvim)'s
image module (only that one; the picker, explorer etc. stay off).

- Markdown images and ```` ```mermaid ```` blocks are drawn inline in the buffer.
- `Space m i` / `:SnacksImage` shows the image under the cursor; `Space m I` opens
  a picker with all images in the project.
- Mermaid is converted with **mermaid-cli**, installed for your user only:
  `npm install -g --prefix ~/.local @mermaid-js/mermaid-cli` (≈1.1 GB with its
  bundled headless Chrome). Without it, mermaid blocks stay text; a notification
  says so. Remove it with
  `npm uninstall -g --prefix ~/.local @mermaid-js/mermaid-cli && rm -rf ~/.cache/puppeteer`.
- Inside tmux this needs `allow-passthrough on` (set in `tmux.conf`), and
  `images.lua` wraps the sequences itself: snacks' own tmux support only wraps
  them when it can name the client terminal, which does not work with
  `extended-keys on`.
- `:checkhealth snacks` reports what is missing.

## Make kitty the default terminal

bash, tmux, nvim and pi were all tested in it, also inside tmux. Bind it to `Ctrl+Alt+T` in GNOME
Settings → Keyboard → Custom Shortcuts:

```bash
kitty --single-instance        # new window; kitty starts fast either way
kitty --single-instance -d .   # new window in the current directory
```

`--single-instance` makes new windows open as tabs in the running kitty (like
Ptyxis). Start it from the app grid once, then bind the command above.
