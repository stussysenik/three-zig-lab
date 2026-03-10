# Benchmarking

This project treats benchmarks as part of the product surface.

## Commands

Build the Zig/WASM core:

```sh
npm run build-zig-core
```

Run the benchmark suite:

```sh
npm run benchmark-zig
```

Run only the culling scenarios:

```sh
npm run benchmark-zig-culling
```

Run only the renderer-prep scenarios:

```sh
npm run benchmark-zig-renderer-prep
```

Write machine-readable JSON and Markdown reports:

```sh
npm run benchmark-zig-report
```

Capture a CPU profile for the headline culling workload:

```sh
npm run benchmark-zig-profile
```

The profile is written under `.artifacts/profiles/`.

Compare the current run to a saved baseline:

```sh
node utils/benchmark/zig-runtime.mjs \
  --baseline .artifacts/zig-benchmark-latest.json \
  --max-regression-pct 5
```

## How to read results

Each benchmark is classified as one of:

- `boost`: Zig median is materially faster than JS.
- `neutral`: the difference is within the configured noise band.
- `regression`: Zig median is materially slower than JS.

Current interpretation rules:

- Per-call JS/WASM hooks are expected to be slow unless the workload is unusually heavy.
- Batched kernels are the main path to meaningful wins.
- Current local wins are batched compose, batched matrix-world propagation, the experimental `ZigLab` culling kernel, and the experimental renderer-prep kernel.
- For culling workloads, publish both comparisons:
  object-oriented three.js-style baseline and typed-array JS baseline.
- For renderer-prep workloads, publish extraction cost, typed-array JS prep, and end-to-end extracted comparisons.
- Public claims should be based on median timing, not best-case timing.

## Benchmark discipline

- Use representative workloads, not toy scalar math only.
- Separate microbenchmarks from culling, renderer-prep, and other batch workloads.
- Keep environment metadata in every JSON report.
- Save reports when publishing claims or opening performance-related pull requests.

## Telemetry

The runtime exposes:

- `setThreeZigTelemetryEnabled`
- `resetThreeZigTelemetry`
- `getThreeZigTelemetrySnapshot`

Telemetry exists to explain Zig usage patterns, not to replace benchmarks. Use telemetry to show call counts, processed units, and rough runtime distribution. Use benchmarks to decide whether a change is worth keeping.
