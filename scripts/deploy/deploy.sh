#!/usr/bin/env bash
# Build locally and deploy to the EC2 host (the 1 GB server is too small to build Next.js).
#   DEPLOY_KEY=/path/to/key.pem DEPLOY_HOST=ubuntu@your-host bash scripts/deploy/deploy.sh
# server-setup.sh is idempotent: it keeps /etc/laximo-crm/crm.env, unpacks a new release,
# runs the (idempotent) seed, restarts the web app and worker, and keeps the last 3 releases.
set -euo pipefail
: "${DEPLOY_KEY:?set DEPLOY_KEY to the SSH key path}"
: "${DEPLOY_HOST:?set DEPLOY_HOST, e.g. ubuntu@ec2-....amazonaws.com}"
cd "$(dirname "$0")/../.."

EXT=$(node -e 'console.log(require("./package.json").scripts["build:worker"].match(/--external:\S+/g).join(" "))')
npm run build:worker
npx esbuild scripts/seed.ts --bundle --platform=node --target=node22 --format=cjs --outfile=dist/seed.cjs --log-level=warning $EXT
NEXT_TELEMETRY_DISABLED=1 npx next build

OUT=$(mktemp -d)
mkdir -p "$OUT/rel/app"
cp -a .next/standalone/. "$OUT/rel/app/"
cp -r public "$OUT/rel/app/"
cp -r .next/static "$OUT/rel/app/.next/"
rm -rf "$OUT/rel/app/node_modules/@img"   # macOS sharp binaries; image optimisation isn't used
cp dist/worker.cjs dist/seed.cjs "$OUT/rel/"
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$OUT/crm-release.tgz" -C "$OUT/rel" .

scp -q -i "$DEPLOY_KEY" "$OUT/crm-release.tgz" scripts/deploy/server-setup.sh "$DEPLOY_HOST:/home/ubuntu/"
ssh -i "$DEPLOY_KEY" "$DEPLOY_HOST" 'sudo bash /home/ubuntu/server-setup.sh'
rm -rf "$OUT"
