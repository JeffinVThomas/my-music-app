# Music Vault

- `mobile/`: Expo Android app.
- `api/`: Next.js API, deployed on Vercel.
- `uploader/`: bulk audio import and Neon schema.
- Backblaze B2 holds the audio. Vercel signs short-lived B2 URLs; it does not proxy audio bytes.

## Android releases

GitHub Actions verifies pull requests without signing credentials. The main-branch workflow builds and verifies a signed APK after the checks pass.

In GitHub repository **Settings → Secrets and variables → Actions**, add these **secrets** for a dedicated release keystore you control:

- `ANDROID_KEYSTORE_BASE64`: base64-encoded keystore file.
- `ANDROID_KEYSTORE_PASSWORD`: keystore password.
- `ANDROID_KEY_ALIAS`: signing key alias.
- `ANDROID_KEY_PASSWORD`: signing key password.

Back up the signing key outside the repository. Never commit the key, passwords, or base64 file. Once released, keep signing updates with the same key. If the installed APK was signed by a different key, it cannot normally be updated in place. Before uninstalling a previous APK, be prepared to sign in and download songs again.

The workflow assigns versionCode = `ANDROID_VERSION_CODE_BASE` (repository variable, default 1) + GitHub workflow run number. For your first signed build, set the base if necessary so the result exceeds every previously distributed versionCode. Don't lower the base after distribution. A re-run of the same workflow uses the same versionCode. The APK artifact is retained for 14 days.

Set the optional GitHub repository **variable** `EXPO_PUBLIC_API_BASE_URL` to point that APK at another Vercel environment. This URL is public app configuration, not a secret.

## API deployment

- Set Vercel **Root Directory** to `api`, framework to Next.js, and use distinct Neon database branches and credentials for preview and production.
- Configure the server-only variables listed in `api/.env.example`. Don't reuse production database, authentication, or Backblaze credentials in previews. Never put them in Expo's public environment variables.
- Keep the audio bucket private. Scope the API key to the bucket and the capabilities its routes need. Give the bulk uploader its own key. Keep your existing B2 and Neon data until you have verified the rollout.
- Follow the [uploader upgrade guide](uploader/README.md) before deploying the changed API. Apply the migration on a disposable or preview database first. If keeping old playlists and favorites, explicitly choose their owner. Don't run bulk seeding or cleanup during deployment.
- Deploy the API after migrating Neon, then distribute the matching APK. Sessions from the old API require a fresh login.
- `GET /api/health` is unauthenticated liveness. An admin can use `GET /api/health?ready=1` to check Neon and B2. Confirm the API's scoped B2 key can check the bucket and read, write, and delete objects within the app’s prefix.

## Preview smoke checks

Use the preview API with a test account and test audio. These checks are not run against your production data.

1. Turn Wi‑Fi off while cell service is on. Start a track and tap a different one quickly. Make sure the right track starts and a failed stream doesn't leave the player buffering.
2. On Wi‑Fi, download one song and one small playlist. Confirm the app only shows them offline after the files are available, then play them in airplane mode.
3. Use two test users to confirm their playlists and favorites are separate. Check that the catalog refreshes across devices after an upload or delete.
4. Build the APK with the intended signing key. Check its certificate and verify the APK can update a build signed with that same key.
