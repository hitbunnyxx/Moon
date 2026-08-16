# Moon Architecture

## Target architecture

- React Native + Expo, Android-first.
- Supabase will own structured data, authentication, storage, and server-side work.
- DeepSeek will be a language intelligence layer with Parser, Reasoner, and Conversation modes.
- A deterministic action layer will validate and execute proposed mutations.
- A handoff engine will schedule resurfacing; push will be one delivery channel, not the handoff itself.

## Boundaries

- Structured memory lives outside the LLM.
- Computation belongs to code.
- LLM proposes; the system executes.
- Changing model provider must not erase Moon's memory.
- Time precision must preserve reality.

## Implemented now

A single Expo TypeScript app with React Navigation bottom tabs and an Expo development client for Android testing without Expo Go. Tennis v0.1 follows `parser -> deterministic action validation -> repository -> Supabase/local cache -> derived heatmap`. Supabase anonymous Authentication and RLS isolate each user's rows. Same-day records stay as separate immutable session rows and are summed only when deriving statistics and heat levels. DeepSeek is not configured; when added server-side, it may only propose `{ activity, date, duration_minutes }` for the same action validator to accept or reject.
