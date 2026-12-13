# Transparency and Accountability SA — Full-Stack App (v4 + Backend)

This package bundles your **Version 4 responsive web app** (`public/index.html`) together with the **Node.js + Express + Firebase** backend (`server.js`) and your 50-row CSV (`data/pdi_news_feed.csv`).

## Run Locally in 4 Steps

1. Unzip this folder and open a terminal inside `transparency_sa_fullstack`.
2. Install packages:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and add your Gmail App Password to `SMTP_PASS` (to receive live `powerdevintegrations@gmail.com` alerts) and optional Firebase credentials:
   ```bash
   cp .env.example .env
   ```
4. Start the full-stack server and open `http://localhost:4000` in your browser:
   ```bash
   npm start
   ```

## Deploy Online (Free / Starter Cloud Hosts)
Upload this folder to **Render**, **Railway**, or **Fly.io** as a Node.js Web Service (`npm install` build command, `npm start` start command) and add your `.env` keys in the host's Environment Variables dashboard.
