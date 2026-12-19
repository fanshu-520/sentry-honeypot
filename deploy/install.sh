#!/usr/bin/env bash
# Fresh Ubuntu host only. Never change the administrator's OpenSSH or firewall.
set -euo pipefail
umask 027
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
cd "$(dirname "$0")/.."
[[ $EUID == 0 ]] || { echo "Run as root"; exit 1; }
for bin in sshd ssh-keygen ss python3 systemctl setpriv logrotate getent useradd; do command -v "$bin" >/dev/null; done
for item in /opt/ssh-sentry /opt/sentry-tcp /var/log/ssh-sentry /etc/ssh/sentry_host_key /etc/ssh/sentry_host_key.pub; do
    [[ ! -e "$item" && ! -L "$item" ]] || { echo "Already present: $item"; exit 1; }
done
for file in deploy/systemd/*; do
    unit="/etc/systemd/system/$(basename "$file")"
    [[ ! -e "$unit" && ! -L "$unit" ]] || { echo "Unit already present: $unit"; exit 1; }
done
for account in sentryweb sentrylog; do
    if id "$account" >/dev/null 2>&1 || getent group "$account" >/dev/null; then
        echo "Account or group already present: $account"; exit 1
    fi
done
for data in geo.bin cities.bin china.json.gz; do
    [[ -s "dashboard/geo/$data" ]] || { echo "Missing geographic data: $data"; exit 1; }
done
listeners=$(ss -Hntl '( sport = :22 or sport = :23 or sport = :3389 or sport = :6379 or sport = :18660 )')
if [[ -n "$listeners" ]]; then
    echo "Port already in use. Verify a separate management login and free the decoy ports first."
    exit 1
fi
admin_config=$(/usr/sbin/sshd -T)
if grep -x 'port 22' <<<"$admin_config" >/dev/null; then
    echo 'Administrative sshd is configured for port 22. Aborting.'
    exit 1
fi
useradd --system --user-group --home-dir /nonexistent --shell /usr/sbin/nologin sentryweb
useradd --system --user-group --home-dir /nonexistent --shell /usr/sbin/nologin sentrylog
base=/opt/ssh-sentry
install -d -m 0755 "$base" "$base/dashboard" "$base/dashboard/geo" /opt/sentry-tcp
install -m 0644 dashboard/*.{py,js,css,html,json} "$base/dashboard/"
install -m 0644 dashboard/geo/*.{py,bin,json,gz,md,txt} "$base/dashboard/geo/"
install -m 0644 deploy/ssh/*.conf deploy/ssh/stamp.py "$base/"
install -m 0755 deploy/ssh/run "$base/"
ln -s live.conf "$base/active.conf"
install -m 0644 deploy/tcp/listener.py /opt/sentry-tcp/
install -d -m 0750 -g sentryweb /var/log/ssh-sentry
install -m 0640 -g sentryweb /dev/null /var/log/ssh-sentry/events.log
install -m 0640 -g sentryweb /dev/null "$base/web.token"
python3 -I -c 'import secrets; print(secrets.token_hex(32))' > "$base/web.token"
ssh-keygen -q -t ed25519 -N '' -f /etc/ssh/sentry_host_key
/usr/sbin/sshd -t -f "$base/active.conf"
install -m 0644 deploy/systemd/*.service deploy/systemd/*.socket deploy/systemd/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now ssh-sentry.service sentry-tcp.socket sentry-tcp.service ssh-sentry-rotate.timer ssh-sentry-web.service
sleep 2
for service in ssh-sentry sentry-tcp ssh-sentry-web ssh-sentry-rotate.timer; do systemctl is-active "$service"; done
