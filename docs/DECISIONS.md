# Moon Decisions

## ADR-001 — Native Android-first app

**Decision:** React Native with Expo, targeting Android first.

**Why:** Android is the primary device and notifications are central to Moon's eventual handoff experience.

## ADR-002 — External structured memory

**Decision:** Conversations and model context will not be the source of truth.

**Why:** Moon must retain reliable memory across conversations and model-provider changes.

## ADR-003 — Bounded model authority

**Decision:** The LLM may interpret and propose; deterministic code validates and acts.

**Why:** Scheduling, mutations, calculations, and interruption eligibility must remain predictable and auditable.

## ADR-004 — One task, one diff

**Decision:** Build in small, real-device-verifiable increments and checkpoint known-good states.

**Why:** Small diffs protect working behavior and keep product intent aligned with the repository.

## ADR-005 — Local-first prototype state

**Decision:** Persist the first handoff's completion on-device before introducing a remote database.

**Why:** The smallest useful lifecycle can be validated without committing the product to a sync model prematurely.
