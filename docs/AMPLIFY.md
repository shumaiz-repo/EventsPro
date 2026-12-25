# Run EventsPro on AWS Amplify

Amplify runs the app and a PostgreSQL database. Its Basic plan costs nothing and suits testing. When real guests depend on the site, move to [your own server](AWS.md) or a paid Amplify plan.

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/). The AWS command tool runs in a container. Run all commands in the project folder.

## Limits of the Basic plan

- After 7 days without use, Amplify pauses the database. See [Wake it up](#wake-it-up).
- Builds and page loads share 5 hours of processor time a month. When they are used up, the site stops until the next month.
- The database can hold 1 GB, and Amplify cannot restore an earlier state. [Save copies](#save-a-copy-of-the-database) yourself.
- After a few quiet minutes the database sleeps, so the next page takes some seconds.
- On an AWS free plan, the whole account closes after 6 months or when the credits are used. Upgrade the account before that to keep the site.

## 1. Google sign-in

In [Google Cloud Console](https://console.cloud.google.com), create an OAuth client of type "Web application" with these two redirect addresses, and publish the app under **Audience**. Google also asks for these links under **Branding**: home page `https://events.example.com`, privacy policy `https://events.example.com/privacy` and terms `https://events.example.com/terms`, with `example.com` as authorized domain.

Redirect addresses:

```text
https://events.example.com/api/auth/callback/google
https://events.example.com/api/drive/callback
```

### Google Drive backups

Organisers can save a backup in their own Google Drive. In the same Google Cloud project, once:

1. Open **APIs & services > Library**, find **Google Drive API** and press **Enable**.
2. On the consent screen's **Data access** page, add the scope `https://www.googleapis.com/auth/drive.file`. It lets the app reach only the files it makes. Google lists it as non-sensitive, so its app verification is not mandatory.

The app never stores access to anyone's Drive. Without this step the Excel download still works.

### Email codes

People without a Google account can sign in with a 6-digit code sent to their email. Amplify sends and checks the codes, and the `auth` part of `amplify.jsonc` turns this on. There is nothing to set up. The option appears once the site runs on Amplify, and not on other hosts.

- Amplify sends about 100 sign-in emails a day for the whole AWS account. EventsPro stops at 90, and at 60 for addresses without an account. One address can ask for 5 codes an hour.
- The emails come from a shared AWS address with the name EventsPro, so they can land in spam. To use your own address and have no daily limit, set `platform.customEmail.smtp` in the `auth` part, and raise `EMAIL_CODE_LIMITS` in `src/lib/services/email-code.ts`.
- The same email address always opens the same account, with Google or with a code.

## 2. Sign in to AWS

```bash
docker compose run --rm aws login --remote
```

Open the address it shows, sign in, and paste the code back. This lasts up to 12 hours. Then run it again.

## 3. Create the app

```bash
docker compose run --rm --entrypoint bash aws scripts/amplify-setup.sh
```

It creates the app in Mumbai and asks for the site address, your Google address, a contact email that everyone can see on the Privacy page, and the Google client ID and secret. It makes the other keys itself. For another region, set `AWS_REGION` in `.env` first.

## 4. Put it online

```bash
docker compose run --rm aws amplifygen3 deploy --env production
```

This creates the database and its tables, builds the app and puts it online. Run the same command after each change.

## 5. Domain

```bash
docker compose run --rm aws amplifygen3 domain add events.example.com --env production --dns-type manual
```

Add the records it shows at your DNS provider. In Cloudflare, set them to **DNS only** (grey cloud). Leave all other records alone, because email uses some of them. Check the progress with:

```bash
docker compose run --rm aws amplifygen3 domain verify events.example.com
```

Sign in only at your own address. Google refuses the address that Amplify gives the site.

### Product page and registration address

These are optional extra names for the same site. Save them as settings, deploy again, then add each domain and its DNS records as above:

```bash
docker compose run --rm aws amplifygen3 var set PRODUCT_HOST eventspro.example.com --env production
docker compose run --rm aws amplifygen3 var set REGISTER_HOST registerevents.example.com --env production
docker compose run --rm aws amplifygen3 domain add eventspro.example.com --env production --dns-type manual
docker compose run --rm aws amplifygen3 domain add registerevents.example.com --env production --dns-type manual
```

## Wake it up

```bash
docker compose run --rm aws amplifygen3 backend resume
```

## Save a copy of the database

```bash
docker compose run --rm aws amplifygen3 db dump --env production --output-file backup.dump
```

The file holds guests' names and phone numbers. Git ignores `*.dump` files. Keep it somewhere private.

## Change the database

Amplify reads the SQL files in `migrations/`, not `prisma/migrations/`. After `npm run db:migrate`, run:

```bash
docker compose run --rm app npm run db:amplify
```

Commit both folders. Never change a file that is already online. Add a new migration instead.

## When something is wrong

```bash
docker compose run --rm aws amplifygen3 logs --env production
```

## Not available on Amplify

Events cannot have their own web address such as `xyzmarriage.example.com`, because Amplify does not support wildcard domains.
