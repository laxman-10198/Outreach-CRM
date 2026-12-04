#!/usr/bin/env bash
# One-time + repeatable setup for the Laximo Lead CRM on the shared EC2 host.
# Runs alongside the main site (laximo.service on :3000) and never touches it.
set -euo pipefail

DOMAIN=lead.laximotechsolutions.com
APP_USER=laximocrm
BASE=/var/www/laximo-crm
ENV_DIR=/etc/laximo-crm
ENV_FILE=$ENV_DIR/crm.env
REL=$BASE/releases/$(date +%Y%m%d%H%M%S)
TARBALL=/home/ubuntu/crm-release.tgz

echo "== redis"
if ! command -v redis-server >/dev/null; then
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq redis-server >/dev/null
fi
CONF=/etc/redis/redis.conf
# BullMQ needs noeviction; persist queued jobs across restarts; keep it small on this 1 GB box.
grep -q '^maxmemory-policy noeviction' $CONF || { sed -i '/^# *maxmemory-policy /a maxmemory-policy noeviction' $CONF; }
grep -q '^maxmemory 128mb' $CONF || { sed -i '/^# *maxmemory <bytes>/a maxmemory 128mb' $CONF; }
sed -i 's/^appendonly no/appendonly yes/' $CONF
systemctl enable --now redis-server >/dev/null 2>&1
systemctl restart redis-server
redis-cli ping
redis-cli config get bind | tail -1

echo "== user + release"
id $APP_USER >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin $APP_USER
mkdir -p $REL
tar -xzf $TARBALL -C $REL
chown -R $APP_USER:$APP_USER $REL
ln -sfn $REL $BASE/current

echo "== env"
mkdir -p $ENV_DIR
if [ ! -f $ENV_FILE ]; then
  MAIN_URI=$(grep -E '^MONGODB_URI=' /etc/laximo/laximo.env | head -1 | cut -d= -f2-)
  CRM_URI=$(MAIN_URI="$MAIN_URI" python3 -c '
import os, urllib.parse as u
p = u.urlsplit(os.environ["MAIN_URI"].strip().strip("\"'"'"'"))
print(u.urlunsplit((p.scheme, p.netloc, "/laximo_crm", p.query, p.fragment)))')
  umask 077
  cat > $ENV_FILE <<EOF
NODE_ENV=production
APP_URL=https://$DOMAIN
MONGODB_URI=$CRM_URI
REDIS_URL=redis://127.0.0.1:6379
JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')
ENCRYPTION_KEY=$(openssl rand -base64 32 | tr -d '\n')
SEED_ADMIN_NAME="Super Admin"
SEED_ADMIN_EMAIL=info@laximotechsolutions.com
SEED_ADMIN_PASSWORD=$(openssl rand -base64 24 | tr -d '/+=\n' | cut -c1-20)
DEFAULT_PHONE_REGION=IN
ENABLE_EMAIL_ENRICHMENT=true
WHATSAPP_VERIFY_TOKEN=$(openssl rand -hex 16)
EOF
  echo "created $ENV_FILE"
else
  echo "kept existing $ENV_FILE"
fi
chown root:$APP_USER $ENV_FILE
chmod 640 $ENV_FILE
grep -oE '^[A-Z_]+' $ENV_FILE | tr '\n' ' '; echo

echo "== systemd"
cat > /etc/systemd/system/laximo-crm.service <<EOF
[Unit]
Description=Laximo Lead CRM (Next.js)
After=network-online.target redis-server.service
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$BASE/current/app
EnvironmentFile=$ENV_FILE
Environment=HOSTNAME=127.0.0.1 PORT=3001 NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=384
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/laximo-crm-worker.service <<EOF
[Unit]
Description=Laximo Lead CRM background worker (campaigns, messages)
After=network-online.target redis-server.service
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$BASE/current
EnvironmentFile=$ENV_FILE
Environment=NODE_OPTIONS=--max-old-space-size=256
ExecStart=/usr/bin/node worker.cjs
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload

echo "== seed (admin user, starter template, indexes)"
( cd $BASE/current && sudo -u $APP_USER /usr/bin/node --env-file=$ENV_FILE seed.cjs 2>&1 | grep -v -i password | tail -8 )

systemctl enable laximo-crm laximo-crm-worker >/dev/null 2>&1
systemctl restart laximo-crm laximo-crm-worker

echo "== nginx"
if [ ! -f /etc/nginx/sites-available/laximo-crm ]; then
cat > /etc/nginx/sites-available/laximo-crm <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;

    client_max_body_size 10m;   # lead imports

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
EOF
fi
ln -sfn /etc/nginx/sites-available/laximo-crm /etc/nginx/sites-enabled/laximo-crm
nginx -t 2>&1 | tail -1
systemctl reload nginx

echo "== keep the last 3 releases"
ls -1dt $BASE/releases/* | tail -n +4 | xargs -r rm -rf

sleep 5
echo "== status"
for s in redis-server laximo-crm laximo-crm-worker laximo nginx; do echo "$s: $(systemctl is-active $s)"; done
journalctl -u laximo-crm-worker -n 3 --no-pager -o cat
free -h | head -2
