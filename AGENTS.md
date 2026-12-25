# Guide for coding assistants

Help the owner turn this starter into their own portfolio. Read [README](README.md) and [Setup](docs/setup.md) first. Use plain language and small changes.

## Personalise a clone

- Ask for the public name, role, bio, contact address, optional social handles and artwork if missing. Never guess employers, client relationships, dates or outcomes. Keep private files outside Git.
- Start in `lib/constants.ts`. Update the profile, career start and handles. Keep metadata, About, chat identity and email links consistent. Search for the example name and domain after editing. Keep test fixtures synthetic.
- Use `/admin` for projects, skills, roles, blog posts and the résumé. Use a fresh local database for development. Never import someone else’s database or run migration, reset, index or backup commands against a live system without explicit approval.
- Artwork lives in `public/`. Look at `components/Intro`, `components/Logo.tsx` and `components/pet` before changing file names or sprite dimensions. Keep keyboard controls, both themes, mobile layout and reduced motion.
- Keep shared tokens in `styles/globals.css`. Reuse existing components and keep design changes separate from fixes.

## Applying upstream fixes

Review the selected commit first. Follow [the update guide](CONTRIBUTING.md#bringing-a-fix-into-a-customised-portfolio) on a separate branch. Keep the owner’s settings, content and artwork. Never merge unrelated histories or push a private site to the template.

## Keep data safe

Do not print, commit or send credentials, personal messages, backups or résumés to outside services. Use `.env.example` as the settings list. Do not copy real values into examples. Keep OpenRouter requests on the existing zero-data-retention routes. Never use a live contact or reward submission as a test.

## Check changes

Run the relevant commands in [Contributing](CONTRIBUTING.md). Check a new clone with example data and no private settings. Verify the public pages, admin login and any changed flows. Report the commands run, failures and skipped checks. Do not push, publish, tag, change hosting or change repository visibility unless the owner requests it.
