# IntelliPark Server Setup Guide

This guide helps you deploy the project on a Linux server (Ubuntu 22.04/24.04) with:

- API (`apps/api`) on port `4000`
- Admin web (`apps/admin-web`) on port `3000`
- Marshal web (`apps/marshal-web`) on port `3001`
- Nginx as reverse proxy
- PM2 for process management

## 1) Server prerequisites

Run as a sudo user:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git nginx mysql-server
```

Install Node.js 20 LTS:

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

Install PM2:

```bash
sudo npm install -g pm2
pm2 -v
```

## 2) Clone project

```bash
cd /var/www
sudo git clone https://github.com/DJuic3/intellipark_zw.git
sudo chown -R $USER:$USER intellipark_zw
cd intellipark_zw
```

## 3) MySQL setup

Create DB and DB user (recommended):

```bash
sudo mysql -e "CREATE DATABASE IF NOT EXISTS rl_parking CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo mysql -e "CREATE USER IF NOT EXISTS 'rl_user'@'localhost' IDENTIFIED BY 'CHANGE_ME_STRONG_PASSWORD';"
sudo mysql -e "GRANT ALL PRIVILEGES ON rl_parking.* TO 'rl_user'@'localhost'; FLUSH PRIVILEGES;"
```

## 4) API setup (`apps/api`)

```bash
cd /var/www/intellipark_zw/apps/api
npm install
cp .env.example .env
```

Edit `.env`:

```env
PORT=4000
DATABASE_URL="mysql://rl_user:CHANGE_ME_STRONG_PASSWORD@localhost:3306/rl_parking"
JWT_SECRET="CHANGE_ME_LONG_RANDOM_SECRET"
FRONTEND_URL="https://admin.yourdomain.com"
STRIPE_SECRET_KEY="sk_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
STRIPE_CURRENCY="usd"
TOMTOM_API_KEY="..."
```

Run Prisma:

```bash
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
```

Build API:

```bash
npm run build
```

## 5) Admin web setup (`apps/admin-web`)

```bash
cd /var/www/intellipark_zw/apps/admin-web
npm install
cp .env.local.example .env.local
```

Edit `.env.local`:

```env
NEXT_PUBLIC_API_URL=https://api.yourdomain.com
```

Build:

```bash
npm run build
```

## 6) Marshal web setup (`apps/marshal-web`)

```bash
cd /var/www/intellipark_zw/apps/marshal-web
npm install
cp .env.local.example .env.local
```

Edit `.env.local`:

```env
NEXT_PUBLIC_API_URL=https://api.yourdomain.com
```

Build:

```bash
npm run build
```

## 7) Start apps with PM2

From repo root:

```bash
cd /var/www/intellipark_zw
```

Start API:

```bash
pm2 start npm --name intellipark-api --cwd /var/www/intellipark_zw/apps/api -- run start
```

Start admin web:

```bash
pm2 start npm --name intellipark-admin --cwd /var/www/intellipark_zw/apps/admin-web -- run start
```

Start marshal web:

```bash
pm2 start npm --name intellipark-marshal --cwd /var/www/intellipark_zw/apps/marshal-web -- run start
```

Save PM2 state + enable startup:

```bash
pm2 save
pm2 startup
```

Follow the command PM2 prints to enable auto-start on reboot.

## 8) Nginx reverse proxy

Create config:

```bash
sudo nano /etc/nginx/sites-available/intellipark
```

Paste and adjust domains:

```nginx
server {
    server_name api.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

server {
    server_name admin.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}

server {
    server_name marshal.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable site:

```bash
sudo ln -s /etc/nginx/sites-available/intellipark /etc/nginx/sites-enabled/intellipark
sudo nginx -t
sudo systemctl reload nginx
```

## 9) Enable HTTPS (Let's Encrypt)

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.yourdomain.com -d admin.yourdomain.com -d marshal.yourdomain.com
```

## 10) Useful checks

PM2:

```bash
pm2 status
pm2 logs intellipark-api
pm2 logs intellipark-admin
pm2 logs intellipark-marshal
```

Health:

```bash
curl http://127.0.0.1:4000/health
```

## 11) Deploy updates

```bash
cd /var/www/intellipark_zw
git pull origin main

cd apps/api && npm install && npm run build && npm run db:migrate:deploy
cd ../admin-web && npm install && npm run build
cd ../marshal-web && npm install && npm run build

pm2 restart intellipark-api
pm2 restart intellipark-admin
pm2 restart intellipark-marshal
```

## Notes

- Do not commit real `.env` files.
- Keep Stripe keys and JWT secret only on server.
- If API URL changes, update both web `.env.local` files and rebuild.
