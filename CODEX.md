# CODEX

This repository is a public research fork built on top of upstream `three.js`. Treat it like a benchmarked systems project, not a rewrite fantasy.

## Thesis

The point of `three-zig-lab` is to answer a narrow question with code and evidence:

- which `three.js` workloads benefit from Zig/WASM
- which ones regress
- what data shape makes the difference

The repo is valuable only if the answer stays reproducible.

## Working rules

- Do not add a Zig path without a named workload.
- Do not describe a Zig change as an optimization unless the benchmark shows a win.
- Do not hide regressions. Keep them visible in `README.md` and docs.
- Prefer explicit batch APIs under `THREE.ZigLab` over silent per-method interception.
- Preserve the upstream-facing JS API unless the experiment is explicitly branded as `ZigLab`.

## Benchmark discipline

Every meaningful Zig change should ship with:

- parity coverage
- a reproduction command
- JSON/Markdown benchmark artifacts
- a README or docs update if the public claim changes

Core commands:

```sh
npm run build-zig-core
npm run test-unit -- --filter Zig
npm run benchmark-zig-report
npm run benchmark-zig-renderer-prep
```

Generated reports live under `.artifacts/`.

## Commit standard

Use Conventional Commits and write commits as teaching artifacts.

Recommended scopes:

- `docs(codex)`
- `docs(readme)`
- `feat(ziglab)`
- `feat(bench)`
- `perf(kernel)`
- `fix(parity)`
- `chore(sync)`

Commit body template:

- `Why`
- `What changed`
- `How to reproduce`
- `What you learn`

## Public claim rules

- Publish object-oriented and lower-level JS baselines side by side when both are relevant.
- Prefer median timing over best-case timing.
- If Zig only wins on the dense kernel but loses end-to-end, say that directly.
- If Zig wins end-to-end, say which extraction path and which scenario produced the win.

## Priority order

1. Visibility and renderer-prep kernels
2. Scene-to-SoA packing when it unlocks the next batch win
3. Geometry or skinning kernels if benchmarks justify them
4. Avoid expanding fine-grained hooks unless new evidence says otherwise

## Upstream posture

This repo benefits from upstream `three.js` because the public surface and behavior are already credible. Keep the experimental work concentrated, benchmarked, and easy to diff against upstream.
