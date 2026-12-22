#!/usr/bin/env bash
# First-time setup on AWS Amplify: creates the app and saves its settings there. See docs/AMPLIFY.md.
# Run once: docker compose run --rm --entrypoint bash aws scripts/amplify-setup.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if ! aws sts get-caller-identity >/dev/null 2>&1; then
  echo "Sign in first: docker compose run --rm aws login --remote"
  exit 1
fi

vars=""
if aws amplifygen3 app get --output json >/dev/null 2>&1; then
  echo "The app already exists on Amplify."
  if ! vars="$(aws amplifygen3 var list --env production --output json)"; then
    echo "Could not read its settings, so nothing was changed. Try again."
    exit 1
  fi
else
  # create may rewrite amplify.jsonc, so keep ours.
  cp amplify.jsonc /tmp/amplify.jsonc
  aws amplifygen3 create
  cp /tmp/amplify.jsonc amplify.jsonc
fi

# New keys would sign everyone out and make saved WhatsApp keys unreadable.
if printf '%s' "$vars" | grep -q DATA_KEY; then
  echo "The settings are already saved. Change one with: docker compose run --rm aws amplifygen3 var set NAME value --env production"
  exit 0
fi

# ask VARIABLE "Question" [secret]. Empty answers are asked again.
ask() {
  local value=""
  while [ -z "$value" ]; do
    if [ "${3:-}" = "secret" ]; then
      read -rsp "$2: " value; echo
    else
      read -rp "$2: " value
    fi
    value="$(printf '%s' "$value" | tr -d "[:space:]'\"")"
  done
  printf -v "$1" '%s' "$value"
}
key() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

echo
echo "Answer these questions. They are saved in your own AWS account."
ask HOST "Address of the site, such as events.example.com"
HOST="${HOST#http*://}"; HOST="${HOST%%/*}"
ask EMAIL "Your Google email address"
ask CONTACT "Contact email, shown to everyone on the Privacy page"
ask GOOGLE_ID "Google client ID"
ask GOOGLE_SECRET "Google client secret (nothing shows while you paste)" secret

umask 077
file="$(mktemp)"
trap 'rm -f "$file"' EXIT
cat > "$file" <<EOF
AUTH_URL=https://$HOST
SUPER_ADMIN_EMAIL=$EMAIL
CONTACT_EMAIL=$CONTACT
AUTH_GOOGLE_ID=$GOOGLE_ID
AUTH_GOOGLE_SECRET=$GOOGLE_SECRET
AUTH_SECRET=$(key)
DATA_KEY=$(key)
EOF
aws amplifygen3 var upload "$file" --env production --secrets AUTH_GOOGLE_SECRET,AUTH_SECRET,DATA_KEY
echo
echo "Done. Next: docker compose run --rm aws amplifygen3 deploy --env production"
