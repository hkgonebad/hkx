# Contributing

Follow the [local setup](README.md#run-locally). Keep all data synthetic. Use a short branch and explain what changed and how you tested it.

## Sending improvements

Before pushing, check your commit email with `git config user.email`. To keep it private, copy your [GitHub no-reply address](https://github.com/settings/emails) and set it in this checkout with `git config --local user.email "YOUR_NOREPLY_ADDRESS"`.

Open a short branch from `main`. Keep one fix per pull request and use the example profile. Include a regression test when you fix a bug. Mention database changes and include before and after images for UI changes. Keep personal customisations separate so other portfolios can reuse the fix.

Maintainers review the diff, run both CI jobs and squash each accepted pull request into one commit. Never ask a contributor to share production access or personal data.

## Bringing a fix into a customised portfolio

A site created from the template has its own history. To bring across a reviewed fix, fetch the starter without tags, inspect the commit and apply it on a new branch. Replace `COMMIT` with the fix's full commit ID.

```sh
git switch -c update-portfolio
git fetch --no-tags https://github.com/hkgonebad/hkx.git main
git show COMMIT
git cherry-pick -x COMMIT
```

Review conflicts against your own configuration, content and branding. Use `git cherry-pick --abort` to cancel a conflicted pick. Run the checks below and open a pull request in your own repository. Never push a personal site's history to the starter.

## Check a change

Run these commands from a clean checkout without real service credentials.

```sh
bun audit
bun run lint
bun run --bun tsc --noEmit
bun run --bun tsc --project scripts/tsconfig.json
bun --no-env-file run tests/check-public-files.ts
bun --no-env-file run tests/check-audit.ts
```

Run the matching UI tests in `package.json`. See [CI](.github/workflows/ci.yml) for the complete list and isolated database setup. The test database is named `portfolio_audit` and uses port 15439. Keep it separate from the local app on port 15438. Run migrations against a fresh test database and again to confirm a repeat run is safe.

Use existing components and tokens. Keep keyboard access, focus, dark and light themes and reduced motion. Add a regression test for a bug fix. Include only files needed for the change.

Report sensitive problems using [Security](SECURITY.md).
