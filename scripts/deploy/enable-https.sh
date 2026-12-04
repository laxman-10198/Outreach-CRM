#!/usr/bin/env bash
# Adds a Let's Encrypt certificate to the CRM's nginx site, the same way the main site gets one
# (certbot webroot via /var/www/letsencrypt; the certbot nginx plugin isn't installed on this host).
#
#   sudo bash enable-https.sh lead.3-26-75-1.sslip.io
#   sudo bash enable-https.sh lead.laximotechsolutions.com lead.3-26-75-1.sslip.io   # once DNS exists
#
# Every name given must already resolve to this server. Only the CRM site is touched; the config is
# backed up and restored if nginx rejects the new one. Renewal is automatic (certbot timer + nginx reload).
set -euo pipefail

[ $# -gt 0 ] || { echo "usage: sudo bash $0 domain [domain...]"; exit 1; }
# Let's Encrypt rejects the whole request if any name has no DNS record, so skip those.
DOMAINS=()
for d in "$@"; do
  if getent ahostsv4 "$d" >/dev/null; then DOMAINS+=("$d"); else echo "skipping $d: no DNS record yet"; fi
done
[ ${#DOMAINS[@]} -gt 0 ] || { echo "none of the names resolve yet"; exit 1; }
NAMES="${DOMAINS[*]}"
EMAIL=info@laximotechsolutions.com
WEBROOT=/var/www/letsencrypt
SITE=/etc/nginx/sites-available/laximo-crm
CERT=laximo-crm
BACKUP=/root/laximo-crm.nginx.$(date +%Y%m%d%H%M%S).bak

cp "$SITE" "$BACKUP"
mkdir -p "$WEBROOT"

apply() { # writes $1 to the site file; rolls back if nginx rejects it
  printf '%s\n' "$1" > "$SITE"
  if ! nginx -t 2>/dev/null; then
    nginx -t || true
    cp "$BACKUP" "$SITE"
    echo "nginx rejected the new config, restored $BACKUP"
    exit 1
  fi
  systemctl reload nginx
}

PROXY='
    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }'

echo "== 1/3 serve the ACME challenge over http"
apply "server {
    listen 80;
    listen [::]:80;
    server_name $NAMES;

    location /.well-known/acme-challenge/ { root $WEBROOT; }
$PROXY
}"

echo "== 2/3 request the certificate"
ARGS=()
for d in "${DOMAINS[@]}"; do ARGS+=(-d "$d"); done
certbot certonly --webroot -w "$WEBROOT" --cert-name "$CERT" "${ARGS[@]}" \
  --non-interactive --agree-tos -m "$EMAIL" --key-type ecdsa \
  --deploy-hook "systemctl reload nginx"

echo "== 3/3 https + redirect"
apply "server {
    listen 80;
    listen [::]:80;
    server_name $NAMES;

    location /.well-known/acme-challenge/ { root $WEBROOT; }
    location / { return 301 https://\$host\$request_uri; }
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name $NAMES;

    ssl_certificate /etc/letsencrypt/live/$CERT/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$CERT/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
$PROXY
}"

for d in "${DOMAINS[@]}"; do
  curl -s -o /dev/null -w "https://$d/api/health -> %{http_code}\n" --resolve "$d:443:127.0.0.1" "https://$d/api/health" || true
done
echo "done (backup of the previous config: $BACKUP)"
