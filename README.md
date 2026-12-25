# HKX

A Next.js portfolio with a project gallery, blog, résumé, admin dashboard and optional AI chat. It uses TypeScript, Tailwind CSS and PostgreSQL with pgvector. The example profile and artwork are placeholders.

[View the live demo](https://harikrishnanair.com/) · My portfolio uses a custom portrait, pet and content. The starter includes an example profile and a robot.

Choose **Use this template** to create a portfolio with its own history and visibility. Keep personal settings and content private. To improve HKX itself, fork the project and [send a pull request](CONTRIBUTING.md#sending-improvements). You can also [bring selected fixes into an existing site](CONTRIBUTING.md#bringing-a-fix-into-a-customised-portfolio).

## Run locally

Use the Node and Bun versions in `.node-version` and `.bun-version`, plus Docker. From a fresh clone, run these commands in PowerShell or a POSIX shell.

```sh
bun install --frozen-lockfile
```

Copy `.env.example` to `.env.local`. Set a unique `ANALYTICS_PASSWORD` for the local admin. Generate a separate value for `CHAT_HASH_SECRET` with a password manager. Keep both private.

```sh
docker compose --env-file .env.local up -d --wait db
bun run scripts/migrate.ts --database-url=postgresql://portfolio:localdev@127.0.0.1:15438/portfolio
bun dev
```

Open [the site](http://localhost:3000) and [the dashboard](http://localhost:3000/admin). Sign in as `admin` with the password you set. The commands above use the default local database. Use a new database and keep existing databases separate. Use these migrations only for new installations. Set `NEXT_PUBLIC_APP_DOMAIN` to your local origin before using a custom port.

## Make it yours

1. Edit the profile, career start, handles and page copy in [constants](lib/constants.ts). Update [About](app/about/page.tsx) and check the title, contact links and footer. Empty social handles are hidden.
2. Replace the sample images in `public/`. Use `public/img/profile/front.jpg` for the profile photo and social preview. The portrait in `turns.webp` is a square grid of nine pictures with the forward view in the middle. Preserve the grid in `tux.webp` for the second pet outfit. Replace both logo SVGs, site icons and the robot in `components/pet/robot.json` as needed. Keep the [design tokens](styles/globals.css) as the shared source for colours and spacing.
3. Open `/admin` and edit the example skills before adding your work. Write an article or import the [sample post](posts/first-post.md). No private content, résumé, or production database is included.
4. Configure only the services you use. Read [Setup](docs/setup.md) for uploads, optional AI, email, backups and deployment. Review the privacy page and reward copy before launch.

## Working on the code

Read [Contributing](CONTRIBUTING.md), [AI coding instructions](AGENTS.md) and [Security](SECURITY.md). The source is available under the [MIT license](LICENSE). See [Third-party notices](docs/notices.md) before distributing builds.
