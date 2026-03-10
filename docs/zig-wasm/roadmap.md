# Roadmap

## Guiding principle

Zig belongs where the work is dense, predictable, and batchable. JS remains the API and orchestration layer.

## Priority order

1. Batched packing from object-oriented scene data into SoA inputs
2. Visibility filtering beyond sphere culling
3. Renderer-prep kernels beyond partitioning and sort-key preparation
4. Geometry or skinning batches if benchmarks justify them
5. Avoid expanding per-call math hooks unless a benchmark says otherwise

## Non-goals for now

- Rewriting arbitrary JS methods one by one
- Advertising every Zig path as an optimization
- Claiming full engine replacement status

## Merge criteria

A new Zig kernel should land only when all of the following are true:

- parity coverage exists
- benchmark coverage exists
- the workload is named and reproducible
- the result is at least a clear local win

Default standard for calling something a success:

- at least `20%` median improvement on a representative workload

## Public milestones

- `M1`: complete, batch compose and telemetry discipline proven
- `M2`: complete, matrix-world propagation benchmark shows a local Zig win
- `M3`: complete, experimental `ZigLab` culling wins on scene-style and typed-array workloads
- `M4`: complete, renderer-prep batch sorting wins against object-style, typed-array, and end-to-end JS baselines
- `M5`: reduce scene extraction cost so more of the renderer-prep win survives direct upstream integration

## What would make this commercially interesting later

- a repeatable pattern of wins in renderer-adjacent workloads
- convincing benchmark artifacts on more than one machine class
- a stable story for integration into real scenes
- a body of public engineering evidence that makes consulting or advanced tooling credible
