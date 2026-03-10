# Lessons Learned

This file is the short version of what this repo has already proven.

## 1. Crossing the JS/WASM boundary is expensive

Replacing one `Quaternion`, `Matrix4`, or `Vector3` method at a time does not automatically help. In this repo, the per-call hooks are regressions. That is not a side note. It is a core architectural constraint.

## 2. Batch kernels are where Zig starts to matter

When one call moves a large amount of dense numeric work into WASM, the result can flip. The current batched compose and world-matrix propagation paths are the first credible wins in this codebase.

## 3. API shape matters as much as language choice

If the data arrives object-by-object, Zig often loses. If the data arrives in typed arrays and stays dense, Zig has a chance to win. The repo should prefer explicit batch APIs over hidden per-method interception.

## 4. Benchmarks are part of the product

This repo is only useful if a reader can reproduce the result. Every optimization claim should have:

- a named workload
- a parity test
- a command to run
- a benchmark artifact or README table entry

## 5. Regressions are valuable findings

A clean negative result is still a result. This repo should keep documenting where Zig does not help. That is part of what makes the positive results believable.

## 6. Baseline choice changes the story, so publish more than one

The new frustum-culling work is a good example. Zig can be dramatically faster than an object-oriented `three.js`-style culling path, and still only moderately faster than a typed-array JS baseline. Both numbers matter. This repo should keep publishing the scene-style comparison and the low-level JS comparison side by side.

## 7. Renderer prep likes precomputed keys and batch sorting

The renderer-prep kernel only became a strong result once the Zig side stopped doing comparator-heavy generic sorting and switched to radix-style passes over precomputed ordering keys. That is a useful research result on its own: data layout and sort strategy mattered more than “using WASM” in the abstract.
