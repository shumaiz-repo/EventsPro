# EventsPro

Plan an event's guest list together. EventsPro is a mobile-first web app where family and friends add guests to one shared list, repeated phone numbers are caught before they are saved, and the organiser gets the headcount for the caterer.

It suits weddings, engagements, family gatherings, college reunions and similar events. The wedding preset is modelled on a Kerala Muslim wedding, and every list can be changed in Settings.

## Features

- **Event setup:** pick a type of event and get matching sub-functions and guest categories. Wedding card details are optional.
- **Shared guest list:** invite helpers with a link, approve them, and choose what each one can see.
- **Helpers without email:** invite a helper by mobile number. They sign in by sending one WhatsApp message, and can only open the event they were invited to.
- **Duplicate check:** numbers are compared without their country code or formatting, so `+971 50 000 0001` and `050 000 0001` match. The same name in the same category is also caught, and the person adding it sees who added the first one.
- **Numbers when you have them:** only a name is needed. Add the calling number later, and a separate WhatsApp number when it is a different one. Pick the country and type just the number.
- **Invited by phone:** mark guests you called or visited as invited, one by one or many at once, and list who is still left.
- **Add from your phone:** pick people from your contacts (Chrome on Android), choose from an exported contacts file, or paste a list from WhatsApp.
- **Add-yourself link:** share a link in a group. Families fill in their own details, and a manager approves them.
- **Assistant (optional):** type, paste or send a screenshot, and it prepares the list and asks about what is missing.
- **One review screen:** all of these end in the same list, where you fix details, join a family and see who is already invited before saving.
- **Bulk import:** download an Excel or CSV template, upload it, and review every row before anything is saved.
- **Event report:** gents, ladies, kids and estimated plates for each sub-function. Print it or export it as CSV.
- **Backup:** the organiser downloads everything collected for the event as one Excel file, or saves it in their own Google Drive. Works on every plan, and guests can be imported again from the file (without their replies or messages).
- **Delete an event:** the organiser can delete an event and all its data for good, after typing its name.
- **List lock:** finalize the list so helpers can no longer change it.
- **Installable:** add it to a phone's home screen.

- **Invitations and replies:** every guest gets a private link to say yes, no or not sure for each part, with the number of people. The organiser can turn this on or off.
- **Greetings:** guests can write to the host, also when they cannot come. Messages are kept with the event.
- **Preferences:** choose what to ask, such as food, allergies, seating or your own questions. Totals are ready for the caterer.
- **Special guests:** hotel, pickup and access requests become tasks that any team member can take care of.
- **WhatsApp:** send from your own WhatsApp for free, or connect a business number to send to many and record replies.
- **Entry pass:** confirmed guests get a QR code, and the team checks them in with a phone camera or by name.
- **Event addresses:** give an event its own name, such as `xyzmarriage.example.com`, for its guest links.
- **Customers:** people register to run their own events, and the site owner approves them, chooses their plan and tells them on WhatsApp. A product page explains the app.
- **Plans:** the site owner sets the limits, features and prices of Free, Lite and Pro, and chooses the plan of each event.

Designed invitation cards and online payment are not built yet. See the [roadmap](docs/ROADMAP.md) for these and for catering and hall booking.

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

The assistant works with Claude, Gemini or ChatGPT. It is off for every event until the organiser turns it on, and it needs a key.

**Organisers** add their own key in the event's Settings, under Assistant. The key is checked with the company, stored encrypted and never shown again. The company charges the organiser. The site owner can open the same page to help.

**The site owner** can also add keys for the whole site, and then choose which events may use them:

| Service | Where to get a key | Line in `.env` | Default model |
|---|---|---|---|
| Claude | [Claude Console](https://platform.claude.com) | `ANTHROPIC_API_KEY` | `claude-opus-5-6` |
| Gemini | [Google AI Studio](https://aistudio.google.com) | `GEMINI_API_KEY` | `gemini-3.8-flash` |
| ChatGPT | [OpenAI Platform](https://platform.openai.com) | `OPENAI_API_KEY` | `gpt-6.2-sol` |

1. Put the key in `.env`, then run `docker compose up -d --force-recreate app`.
2. In the event's Settings, under Assistant, choose the AI service and press **Allow the site key**. Then turn the assistant on. An event's own key is always used first.

You can switch services in Settings at any time. Each event uses only the one chosen there.

What each company does with the data:

- **Claude:** the default model needs 30-day data retention at Anthropic. If a safety filter stops a request by mistake, another Claude model may answer it.
- **Gemini:** with a free key, Google may use what is sent to improve its products. With a paid key it does not.
- **ChatGPT:** OpenAI does not train on API data by default, and keeps it for up to 30 days to check for abuse. A ChatGPT subscription does not include API use.

### Inviting guests

1. Optional: in Settings → Replies and guests, turn on replies and choose the questions.
2. In Settings → Function, finalize the guest list.
3. Optional: in Invites, Cards, upload the invitation card (PDF or picture, up to 4 MB) or add the link of a digital card.
4. Open Invites and tap Invite guests. Choose a group, a channel (your WhatsApp, SMS, phone call, in person) and a card. The app then goes through the guests one by one. A guest counts as invited only after you confirm it.

The guest's private reply link is left out of the message unless you turn it on in Settings, Replies and guests. Cards are not part of the Excel backup.

The link in the message starts with `AUTH_URL`. With `localhost` it opens only on your own computer, so put the site online before you invite real guests.

### Connecting a WhatsApp sender

This is optional and part of the Pro plan. It uses Meta's WhatsApp Business Platform. You need:

- the site online with an `https` address
- a Meta business account and an app with WhatsApp added, from [Meta for Developers](https://developers.facebook.com)
- a phone number that can get a call or SMS and is not in use in the WhatsApp app
- a payment method at Meta, which charges for messages
- a system user access token with `whatsapp_business_messaging` and `whatsapp_business_management`
- guests who agreed to get WhatsApp messages from you

Enter the values in the event's Settings → WhatsApp. The same page shows the callback address for Meta and sends the message texts for approval. The token and app secret are stored encrypted. An access token can expire, and then sending stops until you enter a new one.

### Inviting helpers by mobile number

For people who do not use email. The event needs a connected WhatsApp sender whose callback address is registered at Meta.

1. The organiser opens Settings → Helpers. A function manager opens Helpers in the menu. Enter a name and WhatsApp number.
2. Tap **Send link on WhatsApp**. It opens your own WhatsApp, and you press Send.
3. The helper opens the link, taps **Continue with WhatsApp** and sends the prepared message to the event's sender.
4. Meta tells the app which number wrote. If it is the invited number, the event's sender answers with a button that opens the guest list in any browser (once, within 24 hours), and the page they came from opens it too. Another number gets a note about which number to use. Meta may charge for these answers.

The code in the message works once and for 15 minutes. The helper's account belongs to this event only: it cannot register, create events or join others. Everyone else signs in with Google or email. **Remove** closes the event for the helper at once and keeps the guests they added.

### Plans

| | Free | Lite | Pro |
|---|---|---|---|
| Guests | 100 | 1000 | Unlimited |
| Team members | 5 | 20 | 200 |
| Replies and greetings | Yes | Yes | Yes |
| Export, preferences, special guests, entry pass | | Yes | Yes |
| Own questions, WhatsApp sender, assistant | | | Yes |

One guest is one entry on the list, so a household counts once. The Super Admin changes all of this on the Site page, and can let other people create events there. Prices for Lite and Pro are empty until you set them.

## Environment variables

| Variable | What it does |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. Docker Compose sets it for local runs. |
| `AUTH_SECRET` | Signs the login cookies. Use a different random value in each environment. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google sign-in client, also used for Google Drive backups. Not needed when you use the dev login. |
| `AUTH_URL` | Address of the site. Invite links are built from it. |
| `ROOT_DOMAIN` | Optional. The domain that event names go in front of. Needs a wildcard domain at the host. |
| `DATA_KEY` | Encrypts the WhatsApp keys in the database. When it is empty, `AUTH_SECRET` is used. If you change it, organisers must enter their WhatsApp keys again. |
| `SUPER_ADMIN_EMAIL` | The site owner. Sets plans and can manage every event. |
| `PRODUCT_HOST`, `REGISTER_HOST` | Optional. Extra addresses of the same site, for the product page (`/product`) and the registration page (`/register`). |
| `CONTACT_EMAIL` | Optional. Shown to everyone on the `/privacy` and `/terms` pages. Read both pages and change them to fit your site before you use it with real guests. |
| `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY` | Optional. Keys for the assistant. |
| `CLAUDE_MODEL`, `GEMINI_MODEL`, `OPENAI_MODEL` | Optional. Use a different model from the default. |
| `AI_MONTHLY_BUDGET_USD` | Approximate monthly spending limit for the site's own keys. Each event with its own key has the same limit separately. The default is 5. |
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
| `npm run db:amplify` | Copies new migrations to `migrations/` for AWS Amplify |
| `npm run db:seed` | Loads the demo event |

Stop the dev server before `npm run build`, because both write to `.next`.

## Put it online

There are three ways:

- **AWS Amplify:** app and database with a free plan, good for testing. Follow [docs/AMPLIFY.md](docs/AMPLIFY.md).
- **Your own server on AWS:** app, database, `https` and backups on one server. Follow [docs/AWS.md](docs/AWS.md).
- **Vercel and Neon:** no server to look after. Follow the steps below.

### Vercel and Neon

1. Create a project on [Neon](https://neon.com) in the Singapore region. Copy both connection strings: the pooled one, with `-pooler` in its address, and the direct one.
2. Import the repository in [Vercel](https://vercel.com/new). Leave the build settings alone, because `vercel.json` sets them.
3. Add these variables for the **Production** environment only, so previews never touch real guests:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Neon's pooled connection string |
   | `DATABASE_URL_UNPOOLED` | Neon's direct connection string, used to update the tables |
   | `AUTH_SECRET`, `DATA_KEY` | Two different long random texts |
   | `SUPER_ADMIN_EMAIL` | Your Google address |
   | `AUTH_URL` | The address of the site, such as `https://your-name.vercel.app` |
   | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | From the next step |

4. In [Google Cloud Console](https://console.cloud.google.com), create an OAuth client of type "Web application". Add the redirect address `https://your-name.vercel.app/api/auth/callback/google`. Put its ID and secret in Vercel. For Google Drive backups, also add `https://your-name.vercel.app/api/drive/callback` and see [Google Drive backups](docs/AMPLIFY.md#google-drive-backups).
5. Redeploy, open the site and sign in with the address in `SUPER_ADMIN_EMAIL`.

After that, every push to `main` updates the live site and its tables. Leave out `SEED_DEMO` and `AUTH_DEV_LOGIN`. The functions run in Singapore, next to the database. For another region, change both `regions` in `vercel.json` and the Neon project.

### Your own domain, with a name for each event

1. In Vercel, open Settings → Domains and add `example.com` and `*.example.com`.
2. At your DNS provider, add the records Vercel shows. The wildcard needs a `CNAME` for `*`, and two `NS` records for `_acme-challenge` so Vercel can renew the certificate. In Cloudflare, set them to "DNS only".
3. Set `AUTH_URL` to `https://example.com` and `ROOT_DOMAIN` to `example.com`, then redeploy.
4. Add `https://example.com/api/auth/callback/google` and `https://example.com/api/drive/callback` to the Google OAuth client.

Organisers then choose a name in Settings → Replies and guests. Only guest pages use it. Signing in stays on the main address, because Google does not accept wildcard addresses.

Handing `_acme-challenge` to Vercel can stop another provider from renewing its certificate for the same domain, for example a site behind Cloudflare's proxy. In that case use a deeper name such as `*.events.example.com` with `ROOT_DOMAIN` set to `events.example.com`.

Any host that runs Next.js with PostgreSQL works. Event addresses also need a host with wildcard domains. The app uses no Vercel-only packages.

## Project structure

```text
prisma/            Database schema, migrations and demo data
migrations/        The same migrations as plain SQL for AWS Amplify
src/app/           Pages and API routes
src/components/    Forms, lists and other interface parts
src/lib/           Access rules, phone matching, validation
src/lib/services/  Guests, replies, invitations, WhatsApp, check-in, plans and more
tests/             API, contact reading and phone number tests
deploy/            Files for running on your own server
docs/              AWS guides and roadmap
```

## Privacy

Guest lists hold people's names and phone numbers. Don't commit `.env`, exported lists or database dumps. `.gitignore` already leaves out `.env`, `.xlsx` and `.vcf` files and dumps, but not CSV exports.

- **Contacts:** the app never receives a whole address book. A contacts file is read in the browser, and only the people you tick are sent.
- **Add-yourself links:** the public form shows the event's name, host, date, city and list of places. It never shows guests or says whether a number is already invited.
- **Invitation links:** each link is secret and shows only that guest's own details. Team notes are never shown. Correcting a guest's phone number makes a new link, because the old one may be with a stranger.
- **Sensitive answers:** allergies, access needs and travel plans are personal. Ask only for what you will use, and check the privacy rules in your country.
- **WhatsApp sender:** names, numbers and messages pass through Meta. Guests who reply STOP get no more messages from the connected sender.
- **Helpers invited by number:** the organiser and function managers see the number. Whoever has the helper's phone and link can sign in as that helper, so remove helpers who lose their phone.
- **Assistant:** messages, pictures and the unsaved draft list go to the AI service chosen for the event. Saved guests are not sent. EventsPro stores the cost of each request, not its text.

## License

[MIT](LICENSE)
