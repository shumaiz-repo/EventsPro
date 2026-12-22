# EventsPro

Plan an event's guest list together. EventsPro is a mobile-first web app where family and friends add guests to one shared list, repeated phone numbers are caught before they are saved, and the organiser gets the headcount for the caterer.

It suits weddings, engagements, family gatherings, college reunions and similar events. The wedding preset is modelled on a Kerala Muslim wedding, and every list can be changed in Settings.

## Features

- **Event setup:** pick a type of event and get matching sub-functions and guest categories. Wedding card details are optional.
- **Shared guest list:** invite helpers with a link, approve them, and choose what each one can see.
- **Duplicate check:** numbers are compared without their country code or formatting, so `+971 50 000 0001` and `050 000 0001` match.
- **Add from your phone:** pick people from your contacts (Chrome on Android), choose from an exported contacts file, or paste a list from WhatsApp.
- **Add-yourself link:** share a link in a group. Families fill in their own details, and a manager approves them.
- **Assistant (optional):** type, paste or send a screenshot, and it prepares the list and asks about what is missing.
- **One review screen:** all of these end in the same list, where you fix details, join a family and see who is already invited before saving.
- **Bulk import:** download an Excel or CSV template, upload it, and review every row before anything is saved.
- **Event report:** gents, ladies, kids and estimated plates for each sub-function. Print it or export it as CSV.
- **List lock:** finalize the list so helpers can no longer change it.
- **Installable:** add it to a phone's home screen.

Sending invitations and designing invitation cards are not built yet. The database already has fields for them.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Prisma 6, PostgreSQL, Auth.js 5 and Vitest.

## Run it locally

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/). Node.js and PostgreSQL run inside containers, so nothing else has to be installed.

1. Get the code.

   ```bash
   git clone https://github.com/shumaiz-repo/EventsPro.git
   cd EventsPro
   ```

2. Copy `.env.example` to a new file called `.env`, then change these lines:

   ```ini
   AUTH_SECRET="any-long-random-text-of-32-characters-or-more"
   SUPER_ADMIN_EMAIL="admin@eventspro.local"
   SEED_DEMO="true"
   AUTH_DEV_LOGIN="true"
   ```

3. Install the packages, create the tables and load the demo event:

   ```bash
   docker compose run --rm app npm ci
   docker compose run --rm app npm run db:deploy
   docker compose run --rm app npm run db:seed
   ```

4. Start the app:

   ```bash
   docker compose up -d app
   ```

5. Open <http://localhost:3000>. Under "Dev login", sign in as `admin@eventspro.local`.

Stop it with `docker compose down`. Adding `-v` also deletes the local database.

### Trying it as a helper

As the admin, create a link in Settings → Invite links. Open the link in a private window and sign in there with any other email.

### Adding guests from a phone

The browser only allows the "Phone contacts" button on Android, in Chrome or Samsung Internet, and only when the site uses `https`. It is hidden everywhere else. iPhones can use a contacts file or a pasted list.

### Turning on the assistant

The assistant works with Claude, Gemini or ChatGPT. You need a key for at least one of them.

| Service | Where to get a key | Line in `.env` | Default model |
|---|---|---|---|
| Claude | [Claude Console](https://platform.claude.com) | `ANTHROPIC_API_KEY` | `claude-opus-5-6` |
| Gemini | [Google AI Studio](https://aistudio.google.com) | `GEMINI_API_KEY` | `gemini-3.8-flash` |
| ChatGPT | [OpenAI Platform](https://platform.openai.com) | `OPENAI_API_KEY` | `gpt-6.2-sol` |

1. Put the key in `.env`, then run `docker compose up -d --force-recreate app`.
2. In the event's Settings, choose the AI service and turn the assistant on. It is off for every event until you do.

You can switch services in Settings at any time. Each event uses only the one chosen there.

What each company does with the data:

- **Claude:** the default model needs 30-day data retention at Anthropic. If a safety filter stops a request by mistake, another Claude model may answer it.
- **Gemini:** with a free key, Google may use what is sent to improve its products. With a paid key it does not.
- **ChatGPT:** OpenAI does not train on API data by default, and keeps it for up to 30 days to check for abuse. A ChatGPT subscription does not include API use.

## Environment variables

| Variable | What it does |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. Docker Compose sets it for local runs. |
| `AUTH_SECRET` | Signs the login cookies. Use a different random value in each environment. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google sign-in client. Not needed when you use the dev login. |
| `AUTH_URL` | Address of the site. Invite links are built from it. |
| `SUPER_ADMIN_EMAIL` | The account that can create events and change settings. |
| `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY` | Optional. Keys for the assistant. |
| `CLAUDE_MODEL`, `GEMINI_MODEL`, `OPENAI_MODEL` | Optional. Use a different model from the default. |
| `AI_MONTHLY_BUDGET_USD` | Approximate monthly spending limit for the assistant across the site. The default is 5. |
| `SEED_DEMO` | `true` lets `db:seed` create "Demo Wedding" with 10 made-up households. |
| `AUTH_DEV_LOGIN` | `true` allows signing in with only an email. It is ignored in production builds. |

## Commands

Put `docker compose run --rm app` in front of each one.

| Command | What it does |
|---|---|
| `npm test` | Runs the tests against a separate `eventspro_test` database |
| `npm run typecheck` | Checks the TypeScript types |
| `npm run build` | Makes a production build |
| `npm run db:migrate` | Creates a migration after you change `prisma/schema.prisma` |
| `npm run db:deploy` | Applies existing migrations |
| `npm run db:seed` | Loads the demo event |

Stop the dev server before `npm run build`, because both write to `.next`.

## Deploy to Vercel and Neon

1. Create a PostgreSQL database on [Neon](https://neon.tech) and copy its connection string.
2. In Google Cloud Console, create an OAuth client of type "Web application". Add the redirect address `https://your-domain.com/api/auth/callback/google`.
3. Import the repository in [Vercel](https://vercel.com). Set `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_URL` and `SUPER_ADMIN_EMAIL`. Add an assistant key if you want the assistant. Leave out `SEED_DEMO` and `AUTH_DEV_LOGIN`.
4. Set the build command to `npx prisma migrate deploy && npm run build`.
5. Add your domain in Vercel, then sign in with the Super Admin's Google account.

Any host that runs Next.js with PostgreSQL works. The app uses no Vercel-only packages.

## Project structure

```text
prisma/            Database schema, migrations and demo data
src/app/           Pages and API routes
src/components/    Forms, lists and other interface parts
src/lib/           Access rules, phone matching, validation
src/lib/services/  Guests, import, requests, assistant, report, members and settings
tests/             API, contact reading and phone number tests
```

## Privacy

Guest lists hold people's names and phone numbers. Don't commit `.env`, exported lists or database dumps. `.gitignore` already leaves out `.env`, `.xlsx` and `.vcf` files and dumps, but not CSV exports.

- **Contacts:** the app never receives a whole address book. A contacts file is read in the browser, and only the people you tick are sent.
- **Add-yourself links:** the public form shows the event's name, host, date, city and list of places. It never shows guests or says whether a number is already invited.
- **Assistant:** messages, pictures and the unsaved draft list go to the AI service chosen for the event. Saved guests are not sent. EventsPro stores the cost of each request, not its text.

## License

[MIT](LICENSE)
