# Run directory

```
<artifacts>/rpi/<run-id>/
  task.md            the task (read first)            state.json / log.md     managed by the rpi tools
  decisions.md       rpi_record + human feedback       handoff.md              your notes at the last compaction
  discovery/                frame, dossier-<n>-<topic>.md, dossier, ideas/<role>-<lens>.md, ideas,
                            shortlist, screen-a.md / screen-b.md, prereg-<id>.md + prereg.lock,
                            experiments/<id>/, results-/audit-/redteam-<id>.md,
                            discovery/decision.md (go / no-go), graveyard.md   (size discovery)
  research/01-baseline.md   code map, commands, current test result
  research/repo-map.md      ranked definitions (large/brownfield), the scouts' starting map
  research/02-impact.md     references, public API, dependency depth
  research/03-probe-<idea>.md   Mikado graph: what really breaks, leaves first
  research/00-questions.md, area-<n>-<slug>.md, idea-<n>-<slug>.md
  decision.md        chosen idea of the research (the discovery run's is discovery/decision.md)
  plan.md, progress.md, summary.md
  agents-md-proposal.md     verified commands, constraints, pitfalls for the project's AGENTS.md
  costs.jsonl / costs.md    cost per subagent task / per role at the end (rpi_status shows the total)
  reviews/           every review document             agents/   full subagent reports
```

