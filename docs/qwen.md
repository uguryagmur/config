# Local Qwen model (llama.cpp)

Most of pi's subagents (scouts, planner, implementers, ...) run on a model on this PC, so they cost nothing:
**Qwen4-35B-A3B** in llama.cpp, with the GPU through Vulkan. The scripts are in [`qwen/`](../qwen); the heavy
data (weights, TLS keys) is **not** in the repo.

## Daily use

```bash
qwen4-serve                               # in its own tmux window; Ctrl+C stops it
curl -s http://127.0.0.1:8080/health      # ready? (loading takes a while)
```

| You want | Do |
|---|---|
| let pi's subagents work | start it before `/rpi` or before asking for subagents |
| chat with it in pi | `/model`, search "qwen" ([limits](pi-models.md#local-model-qwen4-llamacpp)) |
| use it in Zed | pick the model once in the Agent Panel ([zed.md](zed.md#models)) |
| use it from the phone | `qwen4-lan` ([below](#sharing-on-the-home-wi-fi-qwen4-lan)) |
| free the memory | `Ctrl+C` in its window |

## The parts

| Part | Where | What |
|---|---|---|
| `qwen4-serve` | `qwen/qwen4-serve.sh`, command in `~/.local/bin` | starts the server on `http://127.0.0.1:8080/v1`; on the first run it installs llama and downloads the weights |
| `qwen4-models` | `qwen/qwen4-models.sh` | the catalogue of quantizations and the downloader |
| `install-llama` | `qwen/install-llama.sh` | installs llama (the llama.cpp app) |
| `qwen4-lan` | `qwen/qwen4-lan.sh` + `qwen/tools/` | shares the model on the home Wi-Fi over HTTPS (below) |
| weights, TLS keys | `~/Shop/qwen/models/`, `~/Shop/qwen/tls/` (`QWEN_HOME`) | machine-local, never committed |

## Fresh machine: what happens

`./install.sh` (see the [README](../README.md#fresh-fedora-or-after-a-reinstall)) installs the packages
the model needs (Vulkan drivers and tools, `bubblewrap`, `firewalld`, `NetworkManager`), links the
commands above, and installs **llama**. It does not download the weights (about 32 GB). Then:

```bash
qwen4-serve          # first run: downloads the weights (resumable), then starts the server
```

On a start without weights, `qwen4-serve` does this by itself:

1. **llama missing** → `install-llama` runs the official installer (<https://llama.app/install.sh>):
   it probes the machine (CUDA, ROCm, Vulkan, CPU features) and downloads the matching **prebuilt**
   binary to `~/.local/bin/llama` (no compiler, no root, no change to your shell files).
2. **weights missing** → `qwen4-models download <QUANT>` fetches them from Hugging Face into
   `~/Shop/qwen/models/<folder>/`:
   - refuses early if the disk is too small (download size + 5 GB margin);
   - **resumes** after an interrupted download (`curl -C -`, partial file `*.part`);
   - checks the **size and SHA-256** that Hugging Face publishes, and only then gives the file its
     final name, so a half-downloaded file is never loaded;
   - downloads the **pinned commit** of each repo (`rev` in the catalogue), not `main`: a later push to
     the repo (or a hijacked repo) cannot change what a fresh install fetches; `QWEN_REV=main` takes the newest;
   - **hard-links** a file whose SHA-256 already exists under another quantization (the 11.5 GB
     n-gram table is shared by several), so a second quantization costs only the part that differs.
3. the server starts (loading 30 GB from SSD takes a while; the first token comes after `/health` is ok).

Download up front instead: `./install.sh --download-model [QUANT]` or `qwen4-models download [QUANT]`.
Skip the automatic download: `QWEN_NO_DOWNLOAD=1 qwen4-serve`. A `MODEL=/your/file.gguf` of your own is
never replaced by a download. Private or gated repos: `HF_TOKEN=...`.

## Quantizations (`QUANT=...`)

`QUANT=<name> qwen4-serve`; the default is `unsloth`. `qwen4-models list` shows which are on disk.

| QUANT | Weights (Hugging Face repo) | Notes |
|---|---|---|
| `unsloth` (default) | `unsloth/Qwen4-35B-A3B-GGUF`, UD-IQ4_XS | 20.5 GB + 11.5 GB n-gram table (stays on SSD) |
| `localweights` | `localweights/Qwen4-35B-A3B-MTP-IMAT-IQ4_XS-Q8nextn-GGUF` | Apache-2.0, imatrix, Q8 MTP head embedded; measured 26-28 tok/s with MTP=1 |
| `heretic-v3` | `OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF`, UD-IQ4_XS | uncensored; served as `qwen4-35b-a3b-uncensored`; `qwen4-lan` needs `ALLOW_UNCENSORED_LAN=1` |
| `ora-3.5`, `ora-2.6` | `oracomputing/Qwen4-35B-A3B-Ora-GGUF` | smaller (15.5 / 11.9 GB + the shared table) |
| `dealign-q4`, `dealign-iq2` | `dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF` (+ its MTP draft file) | uncensored; **license forbids serving it to others**: `qwen4-lan` refuses it |
| `rvn-q4` | `0bserverx/Qwen3.8-27B-Heretic-Abliterated-Uncensored-GGUF` | dense 27B, adults-only per its card; LAN only with opt-in |

The catalogue (repo, folder, files) is `quant_info` in `qwen/qwen4-models.sh`; every entry was checked
against the Hugging Face API and the file sizes on this PC. `pi/tests/qwen.test.sh` checks that it
agrees with the paths in `qwen4-serve.sh`.

## Settings (environment variables of `qwen4-serve`)

| Variable | Default | Meaning |
|---|---|---|
| `QUANT` | `unsloth` | which weights (table above) |
| `SLOTS` | 2 | parallel requests (pi's subagents); each slot has its own context |
| `CTX_PER_SLOT` | 49152 | context tokens per slot (about 28 MB per 1000 tokens) |
| `MTP` | 1 | multi-token-prediction draft depth (+25 % decode speed, lossless); 0 = off |
| `UBATCH` | 1024 | prompt batch size (2048 is ~3 % faster but needs ~1.1 GB more) |
| `PORT`, `HOST` | 8080, 127.0.0.1 | non-loopback hosts are refused (no TLS, no login: use `qwen4-lan`) |
| `QWEN_HOME` | `~/Shop/qwen` | data folder (`models/`, `tls/`) |
| `LLAMA` | `~/.local/bin/llama` | the llama binary |
| `MODEL` | (from QUANT) | a GGUF path of your own |
| `SANDBOX` | 1 | `0` turns the bwrap sandbox off (needed only to pass host paths to llama) |
| `QWEN_NO_DOWNLOAD` | 0 | `1`: never install or download anything |
| `CORS_ORIGINS` | `localhost` | origins the server accepts from browsers (`qwen4-lan` adds its own) |
| `QWEN_REV` | pinned per QUANT | Hugging Face revision to download (`main` = newest; see below) |

The memory check at the start warns when RAM is short. Defaults were measured on a Ryzen AI 7 PRO 350
with a Radeon 860M iGPU and 27 GiB of shared RAM: all layers on the iGPU, the n-gram table lazily
on SSD (`--lazy-mode on`; loading it into RAM gets the process OOM-killed). On other hardware adjust
`SLOTS` / `CTX_PER_SLOT` first. More notes at the end of `qwen/qwen4-serve.sh`.

Settings of the other commands:

| Variable | Command | Meaning |
|---|---|---|
| `QWEN_DRY_RUN=1` | `qwen4-models` | only say what would be downloaded |
| `QWEN_FREE_GB_MARGIN` | `qwen4-models` | free space required on top of the download (default 5 GB) |
| `HF_ENDPOINT`, `HF_TOKEN` | `qwen4-models` | another Hugging Face mirror (default `https://huggingface.co`); an access token for private repos |
| `LAN_PORT` (8443), `PORT` (8080) | `qwen4-lan` | the HTTPS port on the Wi-Fi and the loopback llama port behind it |
| `HOME_CONN` | `qwen4-lan`, `lan-firewall-setup.sh` | the home Wi-Fi connection (see above) |
| `FORCE_UPDATE=1`, `LLAMA_VERSION` | `install-llama` | reinstall / pin a llama release (`--update` sets the first) |

## With pi

`pi/models.json` has the provider `qwen-local` (`http://127.0.0.1:8080/v1`, model `qwen4-35b-a3b`,
49 152 tokens of context, no reasoning, cost 0); `pi/orchestra.json` puts most roles on it
([pi-models.md](pi-models.md#local-model-qwen4-llamacpp)). Start `qwen4-serve` before `/rpi`.
Ralph loops use the model you select with `/model`.

## With Zed

`zed/settings.json` has the provider `llama.cpp` pointing at `http://127.0.0.1:8080` with a 49 152-token context; start `qwen4-serve`, then pick the model once in Zed's Agent Panel ([zed.md](zed.md#models)).

## Security

`qwen4-serve` listens on loopback only and runs llama in a **bwrap sandbox**: no access to `$HOME`
(no `~/.ssh`, no pi `auth.json`), read-only filesystem, a RAM-only `/tmp`, so chats and caches are
never written to disk. `--no-slots` hides what other clients are doing; `--cors-origins localhost`
stops web pages from using the server.

## Sharing on the home Wi-Fi (`qwen4-lan`)

Gives phones and laptops on the home Wi-Fi the built-in chat UI at `https://<this PC>:8443/` and an
OpenAI-compatible API at `https://<this PC>:8443/v1` (model `qwen4-35b-a3b`, any API key).

**Once per machine**: tell it which connection is your home Wi-Fi: the line `HOME_CONN=<name>` in
`~/Shop/qwen/lan.conf` (names: `nmcli -t -f NAME,TYPE connection show --active`) or `HOME_CONN=<name>` in
the environment. Then `sudo ~/Shop/config/qwen/tools/lan-firewall-setup.sh` (`DRY_RUN=1` previews,
`--undo` removes). It creates the firewall zone `qwen-home` for the home connection and rejects the
ports 8443 and 8080 on every other network.

**Every time**: `qwen4-lan` (Ctrl-C stops everything). It prints the address and the fingerprint of the
home CA. `QUANT`, `SLOTS`, `CTX_PER_SLOT`, ... are passed on to `qwen4-serve`. It starts only while the
home Wi-Fi is the active connection and stops by itself within 5 seconds when that changes.

**Connect a device (once per device)**: copy `~/Shop/qwen/tls/qwen-home-ca.crt` to it (it is public),
check that its SHA-256 matches the fingerprint `qwen4-lan` prints, then trust it:

| Device | Where |
|---|---|
| Android | Settings → Security & privacy → More security settings → Encryption & credentials → Install a certificate → CA certificate |
| iPhone / iPad | open the file → Settings → Profile Downloaded → Install; then General → About → Certificate Trust Settings → on |
| Windows | double-click → Install Certificate → Current User → Trusted Root Certification Authorities |
| macOS | Keychain Access → import into login → double-click → Trust → Always Trust |
| Firefox (own store) | Settings → Privacy & Security → Certificates → View Certificates → Authorities → Import |

Chats stay in that browser only (IndexedDB). The CA can only vouch for addresses in the home subnet
(X.509 name constraints), so trusting it does not let anyone intercept other sites even if
`tls/ca.key` leaked. **Keep `tls/` out of git** (it holds the CA's private key).

| Threat | Protection |
|---|---|
| Laptop on another network | ports rejected in the default firewall zone; the TLS front listens on the home address only; `qwen4-lan` refuses to start and stops within 5 s unless the home Wi-Fi is active, private and in zone `qwen-home` |
| Someone reading Wi-Fi traffic | TLS 1.2/1.3 only, certificate from the home CA |
| Requests from outside the home subnet | firewall rich rules (IPv4 subnet only, IPv6 rejected); the TLS front drops other peers before the handshake |
| A web page abusing the server (CSRF, DNS rebinding) | llama rejects foreign `Origin` and unknown `Host`; a rebound name also fails the certificate check |
| Seeing other people's chats | `/slots`, `/metrics`, `POST /props` disabled; no tools or MCP on the server |
| Chats piling up on the PC, a bug in llama | the bwrap sandbox (llama and the TLS front); logs contain timings only |

Limits: **no login**, so anyone on the Wi-Fi can use it (put guests on the router's guest network);
recent prompts stay in RAM while it runs (prompt cache); two requests at a time (more wait); the address
comes from DHCP (the certificate is reissued by itself, reserve the address in the router; if the subnet
changes delete `tls/` and reinstall the CA on the devices).

## Troubleshooting

| Problem | Fix |
|---|---|
| `llama not found` / install fails | `install-llama`; no prebuilt binary for the machine → build llama.cpp from source and set `LLAMA` |
| Download stops or fails | run `qwen4-serve` (or `qwen4-models download`) again: it resumes; `*.part` files are the partial downloads |
| `need ~N GB free` | free disk space; weights are 32 GB for the default, `QWEN_HOME` can point to another disk |
| `SHA-256 mismatch` | the file is removed; run again. Persistent: the repo changed; report it / check `qwen4-models list` |
| Out of memory / very slow | lower `SLOTS` or `CTX_PER_SLOT`; close apps (the iGPU shares RAM); check `llama serve --list-devices` shows `Vulkan0` |
| No GPU in the list | `vulkaninfo --summary` (package `vulkan-tools`); install `mesa-vulkan-drivers` |
| pi roles fail with a connection error | the server is not running (`qwen4-serve`) |
| Old scripts in `~/Shop/qwen` | `./install.sh --links` replaces them with links to the repo (the old files go to `~/.config-backup/`) |

Checked by `pi/tests/qwen.test.sh` (a fake Hugging Face on localhost: resume, checksum, hard links, free
space, the first-run download in `qwen4-serve.sh`); no real weights or llama needed.
