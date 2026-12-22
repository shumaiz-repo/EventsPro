# Run EventsPro on AWS

One EC2 server runs everything: the app, the PostgreSQL database, `https` and a daily backup. The database cannot be reached from the internet.

This suits a first launch. The site is offline for a moment during updates, and for longer if the server fails.

The examples use `events.example.com` for the site. All events and guest links live under that one address.

## 1. AWS account

1. Create an account at [aws.amazon.com/free](https://aws.amazon.com/free/) and choose the **free plan**.
2. Turn on two-step sign-in (MFA) for it.
3. The free plan ends after 6 months or when the credits are used, whichever comes first. The account then closes, and AWS deletes the data after 90 days. Upgrade to the paid plan before that, or [take your data with you](#backups).

## 2. Server

In the AWS console, choose the region at the top, such as **Asia Pacific (Mumbai)**. Open **EC2** and choose **Launch instance**.

| Setting | Choose |
|---|---|
| Name | `eventspro` |
| System | Ubuntu Server 24.04 LTS, 64-bit (x86) |
| Instance type | One with **2 GB of memory** marked "Free tier eligible", such as `t3.small` |
| Key pair | Proceed without a key pair. You connect in the browser |
| Network | Allow SSH from anywhere, HTTPS and HTTP from the internet |
| Storage | 30 GB, gp3 |

SSH has to be open for the browser connection. Password login is off on Ubuntu's image.

Then give the server an address that does not change: **Elastic IPs → Allocate**, then **Actions → Associate** and choose the server. Release the address if you ever delete the server, because it costs money by itself.

## 3. Domain

At your DNS provider, add one record that points to the Elastic IP. In Cloudflare, set it to **DNS only** (grey cloud).

| Type | Name | Value |
|---|---|---|
| A | `events` | Elastic IP |

Leave all other records alone, especially MX and TXT, because email uses them.

## 4. Google sign-in

In [Google Cloud Console](https://console.cloud.google.com), create an OAuth client of type "Web application" with these two redirect addresses, and publish the app under **Audience**:

```text
https://events.example.com/api/auth/callback/google
https://events.example.com/api/drive/callback
```

For backups to Google Drive, also follow [these two steps](AMPLIFY.md#google-drive-backups).

## 5. Install

In EC2, select the server, choose **Connect → EC2 Instance Connect → Connect**, and run:

```bash
git clone https://github.com/shumaiz-repo/EventsPro.git
cd EventsPro
sudo bash deploy/setup.sh
```

It asks for the site address, your Google address, and the Google client ID and secret. It makes the other keys itself, creates the database tables and starts everything. The answers stay on the server in `deploy/.env`.

Open the site and sign in with the Google address you gave. The first visit can take a few seconds while the certificate is made.

## Updates

Push to GitHub, connect to the server and run:

```bash
cd EventsPro
sudo bash deploy/update.sh
```

It saves a copy of the database first.

## Backups

A copy of the database is saved every day in `deploy/backups` and kept for 14 days. They are on the same server, so also take a snapshot of its disk in EC2 now and then, and always before the free plan ends.

To put a copy back, for example on a new server after `setup.sh`:

```bash
cd ~/EventsPro/deploy
sudo docker compose stop app
sudo docker compose exec -T db pg_restore -U eventspro -d eventspro --clean --if-exists < my-copy.dump
sudo docker compose start app
```

Moving to another server also needs the old `deploy/.env`. Without its `DATA_KEY`, saved WhatsApp keys cannot be read.

## When something is wrong

Run these in `~/EventsPro/deploy`:

| Problem | Command |
|---|---|
| Is everything running? | `sudo docker compose ps` |
| The app shows an error | `sudo docker compose logs app --tail 50` |
| `https` does not work | `sudo docker compose logs caddy --tail 50`, and check the DNS records |
| Changed `deploy/.env` | `sudo docker compose up -d` |

## Optional: a web address for each event

Events can also have their own address, such as `xyzmarriage.example.com`. Add a DNS record of type A with the name `*` and the Elastic IP, set `ROOT_DOMAIN='example.com'` in `deploy/.env`, and run `sudo docker compose up -d` in `deploy`. Let's Encrypt gives a domain 50 new certificates a week, so at most about 50 new event names can start in one week.

## Costs

Server, disk and Elastic IP all use up the credits while they exist. Expect about 20 US dollars a month for a `t3.small`, so 100 dollars of credit lasts 4 to 5 months. New accounts can earn up to 100 more from the tasks on the console home page. In **Billing → Budgets**, set an alert, and look at the credits once a month.
