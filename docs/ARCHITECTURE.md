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

A single Expo TypeScript app with React Navigation bottom tabs and an Expo development client for Android testing without Expo Go. Tennis v0.1 follows `parser -> deterministic action validation -> repository -> Supabase/local cache -> derived heatmap`. Supabase anonymous Authentication and RLS isolate each user's rows. Same-day records stay as separate immutable session rows and are summed only when deriving statistics and heat levels. Finance v0.2 uses `Supabase Edge Function/DeepSeek -> fixed response schema -> client deterministic preflight -> explicit confirmation -> atomic on-device repository update -> single derived Finance view model`. The Edge Function has no database client and cannot mutate Finance state. Finance recognizes income, living-budget/checkpoint, allocation/goal, and recurring/fixed obligation concepts. Obligation definitions are cross-month objects; their completion is recorded per month and may omit an unknown amount. Salary, other income, and living-expense reservation remain one value per month. Living-expense checkpoints remain append-only, while fund projects are upserted by month and title. A versioned on-device envelope lazily reads v0.1 month arrays without deleting them. Money is stored as integer cents. Conversation context is limited to the current in-memory planning session and is not long-term memory.
