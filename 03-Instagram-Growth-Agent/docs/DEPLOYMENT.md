# Deployment (server, 24/7)

A laptop is fine for testing. For the client, run it on a small Linux server (VPS, 2 GB RAM is enough).
The Docker files below were written carefully but could not be run in the build environment, so test once on the server and report any error.

## 1. Server
Ubuntu 22.04+, Docker + Docker Compose plugin, a domain name (for example `growth.yourdomain.com`) pointing to the server.

## 2. Files
Copy this project folder to the server (without `.env`, without `node_modules`). Create `.env` from `.env.example` and fill it.
Do NOT change `N8N_WEBHOOK_URL` in `.env` for Docker: `docker-compose.yml` overrides it to `http://n8n:5678/...`.

## 3. Start
```
docker compose up -d --build
docker compose logs -f app
```
- Dashboard + API: http://127.0.0.1:8001 (the dashboard is served by the API).
- n8n: http://127.0.0.1:5678 (bound to localhost only, never expose it publicly).
  Create the n8n owner account, recreate the credentials, import the 4 workflows (see README), Activate them.

## 4. HTTPS + public access (Caddy, simplest)
```
sudo apt install caddy
```
`/etc/caddy/Caddyfile`:
```
growth.yourdomain.com {
    reverse_proxy 127.0.0.1:8001
}
```
`sudo systemctl reload caddy`. Caddy gets the HTTPS certificate automatically.
To reach the n8n editor, use an SSH tunnel: `ssh -L 5678:127.0.0.1:5678 user@server`, then open http://localhost:5678.

## 5. Security checklist
- Only ports 80, 443 and SSH open on the firewall (`ufw allow 80,443/tcp`, `ufw allow OpenSSH`, `ufw enable`).
- `.env` readable only by you (`chmod 600 .env`). Never commit it.
- Use a NEW Supabase secret key on the server. Rotate any key that was ever pasted in a chat.
- Set `ALLOWED_EMAIL` if only one person should log in.
- Supabase: RLS stays ON (already done by the SQL files).

## 6. Backup and updates
- Export the 4 n8n workflows (⋯ → Download) after every change. Also back up the `n8n_data` volume.
- Supabase has automatic backups on paid plans. On free plans export key tables regularly.
- Update: copy new files, `docker compose up -d --build`.

## 7. Instagram token
Long-lived tokens expire after about 60 days. The Instagram card in Automation Monitoring turns red when the API call fails.
Refresh the token and update the `Client Instagram Access Token` credential in n8n. Put a 50-day reminder in your calendar.