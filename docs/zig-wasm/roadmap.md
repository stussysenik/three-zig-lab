# Roadmap

## Guiding principle

Zig belongs where the work is dense, predictable, and batchable. JS remains the API and orchestration layer.

## Priority order

1. Batched transform compose and local-matrix generation
2. Matrix-world propagation over object batches
3. Frustum culling and visibility filtering
4. Renderer-prep kernels such as draw packet construction
5. Geometry or skinning batches if benchmarks justify them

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
- `M3`: prove culling win on scene-scale workloads
- `M4`: prove renderer-prep win with stable JSON regression reports

## What would make this commercially interesting later

- a repeatable pattern of wins in renderer-adjacent workloads
- convincing benchmark artifacts on more than one machine class
- a stable story for integration into real scenes
- a body of public engineering evidence that makes consulting or advanced tooling credible
