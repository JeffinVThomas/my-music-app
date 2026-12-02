# Backblaze B2 Song Uploader

Uploads audio files from `D:\My Songs` to Backblaze B2 using clean URL-safe keys (`tracks/<slug>-<hash>.<ext>`) and saves extracted ID3 metadata to `manifest.json` for seeding Neon DB.

## Setup

1. Open `.env` and paste your Backblaze Application Key values:
   - `B2_KEY_ID`
   - `B2_APPLICATION_KEY`
2. Verify preview locally without uploading:
   ```powershell
   npm run dry-run
   ```
3. Upload all songs (safe to re-run; already-uploaded files are skipped automatically):
   ```powershell
   npm run upload
   ```
