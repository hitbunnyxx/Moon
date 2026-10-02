# Moon Current

## Working now

- Expo + TypeScript project initialized.
- Android-first app identity configured as Moon v0.0.1.
- Bottom navigation switches between Days, Journal, and Moon screens.
- Moon development client installed and launched on the Android test device without Expo Go.
- Days shows one hardcoded local handoff; Complete removes it for the current app session.
- Days can schedule a local Android notification for that handoff after 10 seconds.
- Completing the handoff is stored locally and survives an app restart.
- Moon can create a titled local handoff and send it directly to Days.
- Moon Chat can parse reliable Tennis entries, validate them in a deterministic action layer, persist each session, and immediately update the Tennis heatmap from same-day totals.
- Tennis uses Supabase when configured and keeps a local cache for offline reads; without Supabase configuration it runs in explicit local-persistence mode.
- Moon Chat uses a server-side DeepSeek Finance planning conversation for income, living-expense budget/checkpoints, fund allocations, and fixed/recurring obligations. Missing obligations are proposed as create-plus-current-execution actions; nothing writes until explicit confirmation. Existing names and aliases are resolved deterministically, ambiguous collisions are rejected, and completed obligations may keep amount unknown.
- Finance v0.2 is persisted on-device in a versioned envelope while retaining readable v0.1 data. Correcting salary replaces the value for that month, same-month balance checkpoints append, obligation executions are per month, and Finance Detail derives from the same stored state.
- The approved Days home-screen UI uses transparent torn-paper textures, dried botanical details, torn grid tape, and native controls.
- The approved Moon home screen uses a layered greeting note, suggested questions, a keyboard-safe composer, and a fixed icon-only bottom navigation.

## Not included

- Remote Tennis persistence until the Supabase setup below is completed.
- AI outside the bounded Finance planning conversation. Tennis remains deterministic; there is no cross-domain agent or generalized memory.
- Remote push or deep links.
- Final Journal page design.
- Moon conversation view and real assistant responses.

## Verification

- TypeScript check passed for the app and Edge Function source.
- 15/15 automated tests passed, including Finance proposal schema rejection, explicit confirmation, same-month salary correction, coherent batch application, and cross-month rejection.
- Android production bundle export passed; the bundle contains neither `DEEPSEEK_API_KEY` nor the DeepSeek endpoint.
- Expo project diagnostics passed 20/20.
- Android debug APK built and installed successfully on device `V2502A`.
- Days, Journal, and Moon navigation verified on the physical device.
- The 10-second local notification was received and accepted on the physical device.
- Local completion persistence survived a full app restart and was accepted on the physical device.
- The Moon-to-Days creation flow and the Days paper-journal home screen were accepted on the physical device. The Days UI is locked; Journal remains open for visual iteration.
- The Moon home screen, suggested-question rows, keyboard interaction, and custom bottom-navigation icons were accepted on the physical device. The Moon home screen is locked; its conversation view remains open.

The Metro development server must be running while using this development build.

## Tennis v0.1 setup

1. Create a Supabase project and enable anonymous sign-ins under Authentication settings.
2. Run `supabase/migrations/202608160001_create_tennis_sessions.sql` in the SQL editor.
3. Copy `.env.example` to `.env.local`, then set the project URL and **publishable** key. Never use a service-role key in the app.
4. Fully reload the development build after changing Expo environment variables.

Expo exposes all `EXPO_PUBLIC_` values in the client bundle. The Supabase publishable key is designed for this; safety comes from Authentication plus the migration's row-level-security policies. A DeepSeek API key is a server secret and must only be added later to a server or Supabase Edge Function.

## Moon AI v0.1 deployment

1. Keep the DeepSeek key in Supabase Secrets under the exact name `DEEPSEEK_API_KEY`. Never add it to an Expo environment file.
2. Deploy with `supabase functions deploy finance-planning`; keep the default JWT verification enabled.
3. Fully reload the Android development build. No new client environment variable is required.
