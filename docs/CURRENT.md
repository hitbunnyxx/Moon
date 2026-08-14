# Moon Current

## Working now

- Expo + TypeScript project initialized.
- Android-first app identity configured as Moon v0.0.1.
- Bottom navigation switches between static Days, Journal, and Moon screens.
- Moon development client installed and launched on the Android test device without Expo Go.
- Days shows one hardcoded local handoff; Complete removes it for the current app session.

## Not included

- Supabase or any persistence.
- DeepSeek or any other AI provider.
- Local notifications, remote push, or deep links.
- Handoffs do not survive an app reload yet.

## Verification

- TypeScript check passed.
- Expo project diagnostics passed 20/20.
- Android debug APK built and installed successfully on device `V2502A`.
- Days, Journal, and Moon navigation verified on the physical device.

The Metro development server must be running while using this development build.

## Next task

After real-device acceptance and commit, add a 10-second Android local-notification test.
