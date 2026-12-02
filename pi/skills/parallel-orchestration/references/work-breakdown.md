# Work breakdown: <task>

## Changes needed
| # | Change | Modifies | Reads / relies on | Creates contract |
|---|---|---|---|---|

## Hub files (never split; wave 0)
- `path` - why it is shared

## Waves
### Wave 0 - contracts (sequential)
- Owner: me / worker
- Files:
- Result: builds with the new contracts in place

### Wave 1 - parallel
| Task | Agent | Owns | Reads (earlier waves only) | Shared resources | Verify |
|---|---|---|---|---|---|

Orthogonality check:
- [ ] no path (or parent folder / glob) in two Owns columns
- [ ] nothing reads output of the same wave
- [ ] no shared generated files, build dirs, ports, DBs, caches, lockfiles
- [ ] every task verifiable alone
- [ ] callers of every changed symbol are inside the same task, or the contract stays compatible

### Wave 2 - parallel
...

### Integration (one agent)
- Full build: `...`
- Full tests: `...`

### Review wave (read-only, parallel by area)
