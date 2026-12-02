# ADR-0004: Rules Engine Before LLM

**Status**: Accepted · **Date**: 2025-11-30

## Context

The original idea proposed an "AI expert" generating insights on strategy,
emotions, patience, and risk. Two problems: (1) trade journals are sparse,
noisy data — LLMs hallucinate patterns on small samples; (2) traders need
explainable, testable insights, not confident-sounding narratives.

## Decision

- v1 insights are **deterministic rules**: each has a threshold, computes a
  metric, and cites the trades that triggered it
- Every insight carries sample size (n) and is **suppressed below n=30**
- LLM (if added in v2+) only *narrates* verified rule outputs — it never
  generates findings independently

## Alternatives Considered

- **LLM-first insights** — rejected: unexplainable, hallucinates on small n,
  erodes trust when wrong (and it will be wrong sometimes)
- **Pure statistics dashboard, no insights** — rejected: traders need
  guidance, not just charts; rules bridge stats → action

## Consequences

+ Every insight is unit-testable and explainable in one sentence
+ Trust is built through statistical honesty (insufficient-data states)
− Slower to feel "intelligent"; rules require manual tuning
− Insight coverage limited to what rules encode (accepted — expand iteratively)
