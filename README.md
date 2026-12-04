# OpenChair

Ski/snowboard social app — Expo (SDK 54) + Firebase (Firestore, Realtime DB, Storage, Cloud Functions).

## Backend contract

`firestore.rules` is the authority for what the client may write; the client must be written to match it, not the other way round.

Rules of the road:

- **Server-owned fields** — `users.flaresRemaining` (single decrement per flare spend, nothing else), `users.seasonStats` (only `showOnProfile` is client-writable), `flares.status`, `chats.*` (only `lastActivity`). Cloud Functions use the Admin SDK and bypass the rules.
- **Writes split across documents must satisfy every rule in one batch** — `FlarePickerModal` sends a flare and spends a quota point in the same batch, so both the flare-create rule and the user-update rule must allow it.
- **Account deletion is a callable**, not a client delete: `deleteAccountData` purges profile, photos, sessions, flares, chats, blocks and reports, then deletes the Auth user.

Run the rules tests before touching `firestore.rules`, `functions/src/index.ts`, or any screen that writes to Firestore:

```bash
npm run test:rules        # boots the Firestore emulator; needs a JRE on PATH
```

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
