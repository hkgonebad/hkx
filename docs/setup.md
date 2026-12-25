# Setup

## Run it locally

Follow [the quick start](../README.md#run-locally). Use an empty database with pgvector and pgcrypto. Use the same origin in the browser and `APP_DOMAIN`. For a different local database password, set both `POSTGRES_PASSWORD` and `DATABASE_URL` before the first Compose start and adjust the migration target. Stop without deleting data with `docker compose --env-file .env.local stop db media`.

The example skills are editable. Projects and the blog start empty. Preview the sample before importing it into the default local database.

```sh
bun run scripts/seed-blog.ts posts/first-post.md --dry-run
bun run scripts/seed-blog.ts posts/first-post.md --database-url=postgresql://portfolio:localdev@127.0.0.1:15438/portfolio
```

The sample is marked published. New posts are ignored by Git by default. Set `FEATURED_BLOG_SLUG` to pin a published post.

## Admin

Set a unique initial `ANALYTICS_USERNAME` and `ANALYTICS_PASSWORD`. In the dashboard select **Change password** above **Logout**. Enter the current password and repeat the new one (15–128 characters). The app stores a salted scrypt hash for that environment and account. Saving invalidates all its sessions. Update any scripts that use Basic authentication. Once changed, the initial password no longer works.

Use distinct `APP_ENV`, admin, storage, database and hash settings for each environment. Back up the database before recovery. Never run tests against a database holding real visitor data.

## Optional services

- **Uploads**. For local uploads leave the R2 settings empty, set `LOCAL_MEDIA=true`, choose a unique local username and password and start `docker compose --env-file .env.local up -d --wait media`. For hosted uploads configure your own R2 account and bucket with a public media origin. Only upload files intended for public download.
- **Chat**. Set `AI_API_KEY` for OpenRouter and a stable random `CHAT_HASH_SECRET` of at least 32 bytes. The server uses zero-data-retention routes for safety, chat and embeddings. Review the prompts and public profile. Rebuild search from approved public content using `bun run scripts/ingest-data.ts` on your own local database. Indexing sends content to the provider and can incur charges. Keep private résumé text out of search.
- **Email**. Configure the SMTP settings and notification inbox in the [example environment](../.env.example). Test delivery using an approved address and invented data. A successful SMTP handoff does not prove inbox delivery.
- **Analytics**. Leave the measurement ID empty unless you have set up your own provider and reviewed consent and privacy requirements.

## Deployment

Use HTTPS. Set `NEXT_PUBLIC_APP_DOMAIN` and `NEXT_PUBLIC_MEDIA_URL` before building. Those public values take precedence over the server settings. Do not pass keys into a build. Run with Node 26 and verified database TLS. A private database certificate needs its trusted public CA in `DATABASE_CA_CERT`. Trust an IP header only if your proxy replaces it and clients cannot reach the app directly.

```sh
docker build --build-arg NEXT_PUBLIC_APP_DOMAIN=https://example.org --build-arg NEXT_PUBLIC_MEDIA_URL=https://media.example.org -t portfolio:local .
```

Run numbered migrations on the intended database before switching traffic. Use a unique `CRON_SECRET` of at least 32 bytes. The Vercel schedule is in `vercel.json`. Elsewhere, schedule an authenticated daily POST to `/api/maintenance` with a Bearer token from the host secret store. This deletes expired records and old résumé files and retries queued notifications. Review [retention](../lib/retention.ts) and pending mail before enabling it.

Back up the database and uploaded objects together. The included media backup and restore scripts use Cloudflare R2. For another storage provider, back up and verify its files separately. Review [backup](../scripts/backup.ts) and [restore](../scripts/restore.ts) for the required settings. Keep `BACKUP_KEY` separate from encrypted files. Rehearse restoration on empty, isolated targets. Confirm file counts, hashes and the active PDF before switching traffic.

## GitHub

CI uses an empty test database, a read-only token and pinned actions. It checks for secrets, tests the app and builds without production credentials. Keep GitHub Actions secrets and deployment keys out of this template. Use your own hosting project and private settings.

### Accepting contributions

1. Allow squash merges. Run CI on `main` once so GitHub knows the check names.
2. In **Settings → Rules → Rulesets**, import the [main branch rules](../.github/rules/main.json) if your plan supports them. Verify that the rule is active. It requires a pull request, passing app and database checks on up-to-date code and resolved conversations. It blocks deletion and force pushes. The approval count starts at zero so a sole maintainer can merge their own tested changes. With a second maintainer, require one independent approval.
3. Review contributions before running unfamiliar workflows. Keep write tokens and secrets away from fork builds. Review dependency updates and merge them individually when ready.
4. When the repository is public, enable private vulnerability reporting, secret scanning and push protection. Confirm the private reporting link works before inviting contributors.

For a release, update the package version in a pull request and tag the reviewed merge using GitHub Releases. The optional [release workflow](../.github/workflows/release.yml) writes directly to `main` and stays disabled unless you set `RELEASE_REPOSITORY`. Keep it disabled on protected branches.
