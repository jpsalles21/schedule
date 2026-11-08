#!/usr/bin/env bash
#
# First production deploy. It runs only once. After that, each deploy is
# `bun run build` at the root and `bun run deploy` in the app that changed.
#
#   scripts/first-deploy.sh you@example.com
#
# The secrets are generated here and go straight to Cloudflare, without passing
# through the screen. The setup code, which you need to use, stays in
# apps/api/.dev.vars.setup-code, outside git.
set -euo pipefail

ADMIN_EMAIL="${1:?Usage: scripts/first-deploy.sh <admin e-mail>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SETUP_FILE="$ROOT/apps/api/.dev.vars.setup-code"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
umask 077

api() { (cd "$ROOT/apps/api" && bunx wrangler "$@"); }

echo "1/6 Applying the migration to the production D1"
api d1 migrations apply schedule --remote --env production --config wrangler.jsonc

echo "2/6 Deploying the API (no public route, service binding only)"
api deploy --env production

echo "3/6 Creating the Turnstile widget"
api turnstile widget create schedule-admin \
  --domain admin.schedule.jpsalles.com --mode managed --json >"$WORK/turnstile.json"

echo "4/6 Storing the API secrets"
python3 - "$WORK" "$ADMIN_EMAIL" "$SETUP_FILE" <<'PY'
import json, secrets, sys

work, email, setup_file = sys.argv[1:4]
raw = open(f"{work}/turnstile.json").read()
widget = json.loads(raw[raw.index("{") : raw.rindex("}") + 1])
widget = widget.get("result", widget)
setup_code = secrets.token_urlsafe(24)
json.dump(
    {
        "ADMIN_EMAIL": email,
        "ADMIN_BOOTSTRAP_SECRET": setup_code,
        "TOTP_ENCRYPTION_KEY": secrets.token_urlsafe(48),
        "TURNSTILE_SECRET_KEY": widget["secret"],
    },
    open(f"{work}/secrets.json", "w"),
)
open(setup_file, "w").write(setup_code + "\n")
open(f"{work}/sitekey", "w").write(widget["sitekey"])
PY
api secret bulk "$WORK/secrets.json" --env production

echo "5/6 Building the apps with the Turnstile site key"
# The site key is public and goes into the admin bundle.
echo "NEXT_PUBLIC_TURNSTILE_SITE_KEY=$(cat "$WORK/sitekey")" >"$ROOT/apps/admin/.env.production"
(cd "$ROOT" && bun run build)

echo "6/6 Deploying the sites"
(cd "$ROOT/apps/web" && bun run deploy)
(cd "$ROOT/apps/admin" && bun run deploy)

cat <<DONE

Done.
  Site:  https://schedule.jpsalles.com
  Admin: https://admin.schedule.jpsalles.com/setup

Create the account with the code in apps/api/.dev.vars.setup-code. Then delete
the code, which has no further use:

  rm apps/api/.dev.vars.setup-code
  (cd apps/api && bunx wrangler secret delete ADMIN_BOOTSTRAP_SECRET --env production)
DONE
