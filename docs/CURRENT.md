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
- The approved Days home-screen UI uses transparent torn-paper textures, dried botanical details, torn grid tape, and native controls.
- The approved Moon home screen uses a layered greeting note, suggested questions, a keyboard-safe composer, and a fixed icon-only bottom navigation.

## Not included

- Supabase or remote persistence.
- DeepSeek or any other AI provider.
- Remote push or deep links.
- Final Journal page design.
- Moon conversation view and real assistant responses.

## Verification

- TypeScript check passed.
- Expo project diagnostics passed 20/20.
- Android debug APK built and installed successfully on device `V2502A`.
- Days, Journal, and Moon navigation verified on the physical device.
- The 10-second local notification was received and accepted on the physical device.
- Local completion persistence survived a full app restart and was accepted on the physical device.
- The Moon-to-Days creation flow and the Days paper-journal home screen were accepted on the physical device. The Days UI is locked; Journal remains open for visual iteration.
- The Moon home screen, suggested-question rows, keyboard interaction, and custom bottom-navigation icons were accepted on the physical device. The Moon home screen is locked; its conversation view remains open.

The Metro development server must be running while using this development build.

## Next task

Iterate on the Journal page design.
