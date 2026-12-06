# Rubik's Cube Solver — Two-Phase

[![make.fun bounty](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/anko65126/rubiks-cube-solver-two-phase/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/anko65126/rubiks-cube-solver-two-phase/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

A Rubik's Cube solver built on Kociemba's two-phase algorithm, implemented
from scratch in a single dependency-free file. The six basic moves are
derived geometrically (each facelet is modeled by its 3D position and
normal, and quarter turns are rotations of the touching layer), so no move
table is taken on faith. Phase 1 drives corner twist, edge flip, and the
UD-slice combination to the half-turn subgroup using BFS pruning tables
(twist×slice and flip×slice); phase 2 then solves corner permutation,
UD-edge permutation, and slice permutation optimally inside that subgroup
with corner×slice and edge×slice pruning. Phase-1 solutions are enumerated
in increasing depth and each is finished with an optimal phase-2 search,
keeping the shortest total found. The search is fully deterministic —
budgets are node counts, never wall-clock based — so two runs produce
byte-identical output.

## Run it

```
node main.ts
```

Reads every instance directory under `MAKEFUN_INPUT_DIR` (default
`/input`), where each `<id>/cube.txt` holds a 54-letter facelet string in
U, R, F, D, L, B order, and writes `<id>/solution.txt` under
`MAKEFUN_OUTPUT_DIR` (default `/output`) with the solution as
space-separated moves in half-turn metric. Requires Node 22+; no
dependencies.

## About this entry

Submitted to the [make.fun bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?ref=m2a7shmr&campaign=rubiks-cube-solver-01-run-20261206)
"Build the best Rubik's Cube solver, 6 December 2026". New to make.fun?
Join through the referral link above (ref=m2a7shmr).
