# Contributing to three-zig-lab

This repository is a benchmark-first engineering lab for Zig/WASM acceleration inside a `three.js`-derived codebase. Contributions are welcome, but the bar is explicit: **correctness first, evidence second, claims last**.

## Setup

Install:

- Node.js
- Git
- Zig `0.15.2`

Then:

```sh
git clone https://github.com/stussysenik/three-zig-lab.git
cd three-zig-lab
PUPPETEER_SKIP_DOWNLOAD=1 npm ci
```

## Core commands

```sh
npm run build-zig-core
npm run test-unit -- --filter Zig
npm run benchmark-zig-report
npm run benchmark-zig-renderer-prep
npm run build-module
```

Use `npm run test` and the full e2e suite when your changes touch broader behavior. For Zig or benchmark work, the benchmark command is not optional.

## Contribution rules

- Do not add a Zig path unless you can name the workload it is meant to improve.
- Do not describe a Zig change as an optimization unless the benchmark shows a win.
- Add or update parity coverage for every Zig kernel.
- Keep local generated reports in `.artifacts/`; do not commit them by default.
- Keep README and docs aligned with the real measured state of the project.
- Keep `CODEX.md` aligned with the actual benchmark and commit workflow.

## Commit format

Use commits as teaching artifacts, not just change containers. Each meaningful commit should be understandable on its own.

Use Conventional Commits with explicit scopes:

- `feat(zig)`
- `feat(bench)`
- `feat(telemetry)`
- `perf(kernel)`
- `fix(parity)`
- `docs(readme)`
- `chore(sync)`

Examples:

- `perf(kernel): add batched matrix compose path`
- `feat(bench): emit json regression reports`
- `fix(parity): align zig quaternion output with js reference`

Recommended commit body structure:

- `Why`
- `What changed`
- `How to reproduce`
- `What you learn`

## Pull requests

Performance-related pull requests should include:

- workload tested
- JS median
- Zig median
- percentage delta
- classification: `boost`, `neutral`, or `regression`
- tests added or updated

If a change is valuable for architecture or observability but not for performance, say that directly.

## Build files

`build/` is tracked in this repository. If your change affects exported runtime behavior or public package surface, regenerate the relevant build outputs before finishing.

## Upstream sync

Treat upstream sync as deliberate maintenance work:

- sync on a named branch
- rerun parity checks
- rerun benchmark suite
- record benchmark deltas in the PR description
