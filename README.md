# three-zig-lab

Evidence-driven Zig/WASM acceleration experiments for `three.js`.

This repository is a public learning lab built on top of a `three.js` fork. The goal is not to vaguely “rewrite three.js in Zig”. The goal is to answer a sharper question with code and benchmarks: **which parts of the three.js execution model actually benefit from Zig/WASM, under which workload shapes, and by how much?**

## Current status

The repo already has one important lesson:

- fine-grained JS to WASM hooks are usually regressions
- dense batch kernels can be real wins
- explicit experimental batch APIs are a better fit than hiding everything behind normal methods
- every claim in this repo should be backed by parity tests and benchmark output

Reference run on `darwin arm64`, Node `v22.22.0`:

| Benchmark | JS median | Zig median | Outcome |
| --- | ---: | ---: | --- |
| `Quaternion.setFromEuler` | `3.68 ms` | `24.97 ms` | `579%` slower |
| `Matrix4.compose` | `1.27 ms` | `21.24 ms` | `1575%` slower |
| `Matrix4.multiplyMatrices` | `2.92 ms` | `33.63 ms` | `1050%` slower |
| `Vector3.applyMatrix4` | `1.10 ms` | `27.52 ms` | `2396%` slower |
| `composeMatricesBatchWithZig` | `50.10 ms` | `10.27 ms` | `4.88x` faster |
| `propagateWorldMatricesBatchWithZig` | `32.03 ms` | `19.96 ms` | `1.60x` faster |
| `ZigLab` culling, object baseline, `mostly-culled-131072` | `224.83 ms` | `3.74 ms` | `60.19x` faster |
| `ZigLab` culling, typed baseline, `mostly-culled-131072` | `8.02 ms` | `3.74 ms` | `2.15x` faster |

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
npm run benchmark-zig-report
```

Core commands:

- `npm run build-zig-core`: compile the Zig/WASM core
- `npm run test-unit -- --filter Zig`: run Zig-focused parity tests
- `npm run benchmark-zig`: run the benchmark suite with console output
- `npm run benchmark-zig-culling`: run the culling scenario corpus only
- `npm run benchmark-zig-report`: emit machine-readable JSON and Markdown reports
- `npm run benchmark-zig-profile`: capture a CPU profile for the headline culling workload
- `node utils/benchmark/zig-runtime.mjs --baseline path/to/report.json --max-regression-pct 5`: compare against a saved baseline

## What exists today

- An opt-in Zig/WASM runtime for selected math paths
- Runtime telemetry for call counts, timings, and units processed
- A batched compose kernel that is materially faster than the JS reference path
- A topologically ordered world-matrix propagation kernel that is faster than the JS batch baseline
- An experimental `THREE.ZigLab` API for batch frustum culling of bounding spheres
- A SIMD-enabled culling runtime that posts real wins against both object-oriented and typed-array JS baselines
- Benchmark JSON output suitable for regression tracking and public artifacts

Public runtime controls exported from `THREE`:

- `initThreeZigRuntime`
- `enableThreeZigRuntime`
- `disableThreeZigRuntime`
- `getThreeZigRuntimeInfo`
- `composeMatricesBatchWithZig`
- `propagateWorldMatricesBatchWithZig`
- `setThreeZigTelemetryEnabled`
- `resetThreeZigTelemetry`
- `getThreeZigTelemetrySnapshot`
- `ZigLab`

Experimental `THREE.ZigLab` surface:

- `extractFrustumPlanes`
- `cullBoundingSpheresFrustumBatch`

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
