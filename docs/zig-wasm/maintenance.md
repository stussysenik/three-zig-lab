# Maintenance

## Project posture

This repository is run as a public engineering lab. The quality bar is closer to a benchmarked systems project than to a casual experiment dump.

`CODEX.md` is the internal operating guide. Keep it aligned with the real benchmark workflow and repo standards.

## Commit format

Use Conventional Commits with these scopes:

- `feat(zig)`
- `feat(bench)`
- `feat(telemetry)`
- `perf(kernel)`
- `fix(parity)`
- `docs(readme)`
- `docs(roadmap)`
- `chore(sync)`

Examples:

- `perf(kernel): add batched compose wasm path`
- `feat(bench): emit json benchmark reports`
- `fix(parity): align quaternion euler order handling`

Recommended body template for learner-value commits:

- `Why`
- `What changed`
- `How to reproduce`
- `What you learn`

## Pull request standard

Every performance-oriented PR should include:

- workload name
- JS median
- Zig median
- delta
- whether the change is a `boost`, `neutral`, or `regression`
- parity tests added or updated

## README and release hygiene

- Keep the README benchmark table current.
- Document known regressions as plainly as known wins.
- Link every public performance claim to a reproducible command.
- Treat benchmark JSON output as first-class evidence.

## Upstream sync

- Sync from upstream on a deliberate cadence, not ad hoc.
- Keep Zig changes concentrated and benchmarked.
- Re-run parity and benchmark suites after each sync.

## Artifact policy

- `.artifacts/` is for generated local reports and should not be committed by default.
- Commit curated benchmark reports only when they are part of a public release note or methodology writeup.
