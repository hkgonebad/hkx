# Contributing

Follow the [local setup](README.md#run-locally). Keep all data synthetic. Use a short branch and explain what changed and how you tested it.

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
