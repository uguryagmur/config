# Getting started

How the tools fit together and how to get through a normal day with them. Each tool has its own
document for everything else: [tmux](tmux.md) · [nvim](nvim.md) · [pi](pi.md) · [Zed](zed.md) ·
[bash](bash.md) · [kitty](kitty.md).

## Who does what

| Tool | Its job | You notice it when |
|---|---|---|
| **kitty** (or the Fedora terminal) | the window: fonts, colors, images | you open a terminal |
| **bash** | runs commands; `t` and `dev` open your workspaces | you see the `❯` prompt |
| **tmux** | keeps everything running and splits the window into panes | you press `Ctrl+/` |
| **nvim** | reading and editing code, reviewing changes | you press `Space` |
| **pi** | the AI agent: reads, edits, runs commands, starts subagents | you type a request |
| **Zed** | a graphical editor with the same skills, instead of nvim + pi | you run `zed .` |

One key tells you who you are talking to: **`Ctrl+/` is tmux, `Space` is nvim (or Zed), and `/` at the
start of a prompt is a pi command.**

## Your first session

```bash
cd ~/Projects/myapp
dev                      # tmux session "myapp": nvim left, pi right
```

1. **Go to pi:** `Ctrl+/`, let go, then `l`. (`Ctrl+/` then `h` goes back to nvim.)
2. **Ask something:** *"How is the config file loaded? Only answer, do not change anything."* Then `Enter`.
3. **Ask for a change:** *"Add a `--quiet` flag that hides progress output. Add a test and run the test suite."*
   While pi works you can keep typing: `Enter` sends a correction, `Esc` `Esc` stops it.
4. **Look at the change in nvim:** `Ctrl+/` `h`, then `Space g v` shows every changed file
   (`Tab` = next file, `q` = close). nvim reloads files that pi edited.
5. **Keep or reject:** in a normal buffer `]h` jumps to the next change, `Space g k` keeps it,
   `Space g x` undoes it. Or tell pi what to redo. [Reviewing AI changes](nvim.md#reviewing-ai-changes) covers commits,
   commit messages and how to send your comments back.
6. **Commit** when you are happy: `/commit` in pi writes the messages for you (it does not push), or use `git commit` in
   a shell pane (`Ctrl+/` `-` opens one).
7. **Read the end of the answer:** what pi [needs from you and what went wrong](pi.md#what-you-get-at-the-end) are
   last. Above them are the goals, the changed files and the [cost](pi.md#what-a-request-cost); `/cost` shows the whole session.
8. **Leave:** `Ctrl+/` `d`. Everything keeps running. `dev` in the same folder brings it back.

## Which way of working?

Start with the smallest one that fits.

| Your task | Use | You do |
|---|---|---|
| a question, a fix, a change in a few files | just ask pi | review the diff |
| something fails and you do not know why | `/skill:debug <what fails>` | read the proven cause |
| check your changes before a commit or merge | `/skill:review-diff` | choose which findings to fix |
| understand a part of the code properly | `/skill:rpi-research <question>` | read the document |
| a change you want planned first | `/skill:rpi-plan <task>`, then `/skill:rpi-implement <plan>` | correct the plan |
| a bigger or risky change | [`/rpi <task>`](rpi.md), human mode | approve the research, the plan and the result |
| the same, while you sleep | [`/rpi auto <task>`](rpi.md#overnight) | read `summary.md` in the morning |
| a long list of small, well-described items | a [Ralph loop](rpi.md#ralph-loop) | write the specs, check the commits |
| "find a strategy or algorithm that ..." | `/rpi` as a [discovery task](rpi.md#discovery) | confirm how success is measured |

Your corrections are cheapest early: a wrong line in the research or the plan becomes hundreds of
wrong lines of code.

## Asking well

The Claude 5.6 models follow instructions closely and work things out themselves. That changes what a
good request looks like:

- **Give four things:** the goal, why you want it, how to tell it is done, and the limits. pi
  [asks for what is missing](pi.md#before-pi-starts-working) before it changes anything.
- **Say what you want and how to tell it is done**, not the steps. *"Uploads over 2 GB fail with a
  timeout. Find out why and fix it. Done when a 3 GB upload works and the tests pass."*
- **Say whether you want an answer or a change.** "Can you suggest ..." gets suggestions; "change ..."
  gets edits.
- **Name the limits and the reason:** *"Keep the JSON format, the mobile app reads it."*
- **Point to the start** if you know it: type `@` to pick a file.
- **Choose the depth with the thinking level**, not with "think hard": `Shift+Tab` cycles it. `high` is
  the default; `medium` or `low` is faster and cheaper for quick edits.
- **Start a new topic with `/new`.** Old context costs money and distracts.
- **Say who does the work when you ask how long something takes.** Otherwise the estimate assumes the model does it.

Rules that apply to every session in a project belong into its `AGENTS.md`, not into each prompt.
`/skill:project-context` writes a short, checked one.

## Before a session with subagents

Most subagents run on the Qwen server of a friend, at a public URL that only its API key protects. Store the key once (hidden input):

```bash
~/Shop/config/pi/scripts/set-api-key.sh qwen-local
```

Without the key, or if the server is unreachable, those subagents fail. `/orchestra show` in pi lists which model each
role uses; [pi-models.md](pi-models.md) explains the choice and the cost.

## When you are lost

| Situation | Do this |
|---|---|
| Keys do nothing or strange things in nvim or pi | you are in the wrong mode: `Esc` for commands, `i` to type |
| Which keys exist? | nvim: press `Space` and wait. tmux: `Ctrl+/` `?`. pi: `/hotkeys` |
| The pane is tiny | `Ctrl+/` `z` zooms it, the same again un-zooms |
| Everything froze after `Ctrl+S` | `Ctrl+Q` |
| The terminal window is gone | nothing is lost: open one, `cd` to the project, `dev` |
| pi went in the wrong direction | `Esc` `Esc`, then say what is wrong; or `/tree` to go back to an earlier message |
| pi changed something you do not want | `Space g x` on the change in nvim, or ask pi to undo it |
| A skill, key or setting you edited has no effect | pi: `/reload`. tmux: `Ctrl+/` `r`. bash: a new terminal |

More: [pi troubleshooting](pi.md#troubleshooting).
