#!/bin/sh
# Build used by Vercel. Only the live site changes the database, never a preview.
set -e
if [ "$VERCEL_ENV" = "production" ]; then
  # Migrations need Neon's direct connection. The app itself uses the pooled one.
  DATABASE_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}" npx prisma migrate deploy
fi
npm run build
