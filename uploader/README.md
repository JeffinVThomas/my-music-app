# Backblaze B2 Song Uploader

Uploads local audio to a private Backblaze bucket and imports its metadata into Neon. Run the commands in `uploader/`. Configure a bucket-scoped B2 key and `DATABASE_URL` in the ignored `.env`; do not commit credentials.

## Database upgrade

1. Back up Neon (or create a Neon branch) and test the upgrade there first.
2. Run `npm run migrate` with a migration-capable database role. This idempotently installs the schema for new or existing databases; it does not transfer legacy ownership.
3. If this is a new database, set `ADMIN_USERNAME` and a strong `ADMIN_PASSWORD`, then run `npm run admin` once. This will not change an existing account. Only the explicit `npm run admin -- --reset-password` command resets an existing admin and invalidates their sessions.
4. If upgrading an existing database with shared favorites/playlists, choose the intended existing user's username. While old app writes are stopped, run `npm run claim-legacy -- <username>` to preview the counts, then `npm run claim-legacy -- <username> --apply` if correct. Legacy playlist rows remain hidden but intact until claimed. The command runs once and preserves playlist membership. Old global favorites remain archived in the old column; this command copies them without overwriting personal favorites. In a genuinely shared library, take a backup and plan any custom redistribution before applying a single-owner claim.
5. Deploy the updated API only after migration. Old tokens will require a fresh sign-in when revocable sessions go live.

## Import songs

- `npm run dry-run` only analyzes local files and writes `manifest.preview.json`. It never overwrites the import manifest.
- `npm run sync` uploads to B2 and then imports new tracks from `manifest.json`. Upload failures stop the sync before seeding; fix the failures and rerun. A previous complete manifest remains unchanged on upload failure.
- `npm run upload` and `npm run seed` can be run separately. Ordinary sync never creates or resets passwords.
- `node clean-db-titles.mjs --dry-run` previews metadata cleanup. Review the samples and back up before opting in with `--apply`.

## Check incomplete storage operations

`npm run storage-report` is a read-only Neon report. Add `-- --details` to list up to 100 IDs and object keys in each recovery category. It does not inspect or change Backblaze and only reports operations tracked by the new schema, not historical orphan files.

The updated API's admin-only `POST /api/admin/reconcile-storage` retries a bounded batch of pending deletions and removes unregistered uploads after their expiry grace period. Review the report before running recovery, and review the endpoint's item counts afterward. This isn't scheduled automatically.
