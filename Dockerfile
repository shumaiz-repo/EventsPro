# Production image for running EventsPro on your own server. See docs/AWS.md.
FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build && chown -R node:node .next

ENV NODE_ENV=production
USER node
EXPOSE 3000
# Updates the tables first. If that fails the app does not start, so it never runs on old tables.
CMD ["sh", "-c", "npx prisma migrate deploy && exec npx next start -p 3000"]
