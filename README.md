# three-zig-lab

Evidence-driven Zig/WASM acceleration experiments for `three.js`.

This repository is a public learning lab built on top of a `three.js` fork. The goal is not to vaguely “rewrite three.js in Zig”. The goal is to answer a sharper question with code and benchmarks: **which parts of the three.js execution model actually benefit from Zig/WASM, under which workload shapes, and by how much?**

## Current status

The repo already has one important lesson:

- fine-grained JS to WASM hooks are usually regressions
- dense batch kernels can be real wins
- every claim in this repo should be backed by parity tests and benchmark output

Reference run on `darwin arm64`, Node `v22.22.0`:

| Benchmark | JS median | Zig median | Outcome |
| --- | ---: | ---: | --- |
| `Quaternion.setFromEuler` | `3.05 ms` | `16.38 ms` | `437%` slower |
| `Matrix4.compose` | `1.01 ms` | `13.00 ms` | `1190%` slower |
| `Matrix4.multiplyMatrices` | `2.30 ms` | `18.73 ms` | `714%` slower |
| `Vector3.applyMatrix4` | `0.87 ms` | `13.76 ms` | `1491%` slower |
| `composeMatricesBatchWithZig` | `26.26 ms` | `5.66 ms` | `4.64x` faster |
| `propagateWorldMatricesBatchWithZig` | `17.33 ms` | `11.29 ms` | `1.53x` faster |

## Learning path

If you are new to this repo, read in this order:

1. This README for the thesis and current measured state.
2. [Lessons learned](docs/zig-wasm/lessons.md) for the architectural takeaways so far.
3. [Benchmarking guide](docs/zig-wasm/benchmarking.md) for the reproduction workflow.
4. [Roadmap](docs/zig-wasm/roadmap.md) for the next named workloads.
5. [Maintenance guide](docs/zig-wasm/maintenance.md) for commit and PR discipline.

## Quickstart

```sh
PUPPETEER_SKIP_DOWNLOAD=1 npm ci
npm run build-zig-core
npm run test-unit -- --filter Zig
npm run benchmark-zig -- --json .artifacts/zig-benchmark-latest.json
```

Core commands:

- `npm run build-zig-core`: compile the Zig/WASM core
- `npm run test-unit -- --filter Zig`: run Zig-focused parity tests
- `npm run benchmark-zig`: run the benchmark suite with console output
- `npm run benchmark-zig -- --json .artifacts/zig-benchmark-latest.json`: emit a machine-readable report
- `node utils/benchmark/zig-runtime.mjs --baseline path/to/report.json --max-regression-pct 5`: compare against a saved baseline

## What exists today

- An opt-in Zig/WASM runtime for selected math paths
- Runtime telemetry for call counts, timings, and units processed
- A batched compose kernel that is materially faster than the JS reference path
- A topologically ordered world-matrix propagation kernel that is faster than the JS batch baseline
- Benchmark JSON output suitable for regression tracking and public artifacts

Public runtime controls exported from `THREE`:

- `initThreeZigRuntime`
- `enableThreeZigRuntime`
- `disableThreeZigRuntime`
- `composeMatricesBatchWithZig`
- `propagateWorldMatricesBatchWithZig`
- `setThreeZigTelemetryEnabled`
- `resetThreeZigTelemetry`
- `getThreeZigTelemetrySnapshot`

## Project rules

- No new Zig path lands without a parity test
- No optimization claim lands without a benchmark
- Regressions stay visible in the README and docs
- Batch-oriented kernels take priority over per-call method replacement
- Every meaningful commit should teach something: what changed, how to reproduce it, and what the result means

## Documentation

- [Lessons learned](docs/zig-wasm/lessons.md)
- [Benchmarking guide](docs/zig-wasm/benchmarking.md)
- [Roadmap](docs/zig-wasm/roadmap.md)
- [Maintenance guide](docs/zig-wasm/maintenance.md)
- [Contributing guidelines](.github/CONTRIBUTING.md)

## Relationship to upstream

This is still a `three.js`-derived codebase. The value of this fork is not “replacement” status. The value is a growing body of benchmarked evidence about what Zig/WASM is good at inside a browser-facing graphics library, and what it is bad at.
