require("dotenv").config();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { parse } = require("csv-parse/sync");
const nodemailer = require("nodemailer");

const app = express();
const PORT = process.env.PORT || 4000;
const ADMIN_ALERT_EMAIL = process.env.ADMIN_ALERT_EMAIL || "powerdevintegrations@gmail.com";

app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

let db = null;
try {
  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    const admin = require("firebase-admin");
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      }),
    });
    db = admin.firestore();
    console.log("Firebase Firestore connected.");
  }
} catch (err) {
  console.warn("Firebase init skipped:", err.message);
}

let mailTransporter = null;
if (process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_PASS !== "your_gmail_app_password_here") {
  mailTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 587),
    secure: false,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

async function sendAdminAlert(subject, text) {
  if (!mailTransporter) {
    console.log(`[SIMULATED EMAIL -> ${ADMIN_ALERT_EMAIL}] ${subject} :: ${text}`);
    return { sent: false, simulated: true };
  }
  await mailTransporter.sendMail({
    from: `"Transparency SA Alerts" <${process.env.SMTP_USER}>`,
    to: ADMIN_ALERT_EMAIL,
    subject,
    text,
  });
  return { sent: true, simulated: false };
}

function loadCsvReports() {
  const csvPath = path.join(__dirname, "data", "pdi_news_feed.csv");
  if (!fs.existsSync(csvPath)) return [];
  const raw = fs.readFileSync(csvPath, "utf8");
  const records = parse(raw, { columns: true, skip_empty_lines: true, bom: true });
  return records.map((row, idx) => ({
    id: `csv-${idx + 1}`,
    publishedAt: row["published_at POWERDEVINTEGRATIONS"] || "",
    title: (row["PDI online News "] || row["PDI online News"] || "").trim(),
    source: row.source || "Unknown",
    url: row.url || "",
    language: row.language || "en",
    country: row.country || "ZA",
    summary: row.summary || "",
    category: idx % 3 === 0 ? "Government & Justice" : idx % 3 === 1 ? "GBVF & Community" : "Support & Research",
  }));
}

let inMemoryReports = loadCsvReports();
const inMemoryAnonymousTips = [];

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "Transparency and Accountability SA Full-Stack",
    firestoreConnected: Boolean(db),
    emailAlertsEnabled: Boolean(mailTransporter),
    reportsLoaded: inMemoryReports.length,
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/reports", async (req, res) => {
  let results = inMemoryReports;
  if (db) {
    try {
      const snap = await db.collection("reports").orderBy("createdAt", "desc").limit(100).get();
      results = [...snap.docs.map((d) => ({ id: d.id, ...d.data() })), ...inMemoryReports];
    } catch (err) {}
  }
  res.json({ count: results.length, reports: results });
});

app.post("/api/reports", async (req, res) => {
  const { title, summary, category, source, url, country } = req.body || {};
  if (!title || !summary) return res.status(400).json({ error: "title and summary required" });
  const newReport = {
    id: `rep-${Date.now()}`,
    title: String(title).trim(),
    summary: String(summary).trim(),
    category: category || "Government & Justice",
    source: source || "Community Submission",
    url: url || "",
    country: country || "ZA",
    publishedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
  if (db) await db.collection("reports").doc(newReport.id).set(newReport);
  else inMemoryReports.unshift(newReport);
  res.status(201).json({ ok: true, report: newReport });
});

app.post("/api/auth/notify", async (req, res) => {
  const { action, method, identifier } = req.body || {};
  if (!action || !identifier) return res.status(400).json({ error: "action and identifier required" });
  const ts = new Date().toISOString();
  if (db) {
    const uid = crypto.createHash("sha256").update(String(identifier)).digest("hex").slice(0, 16);
    await db.collection("users").doc(uid).set({ identifier, lastAction: action, lastSeenAt: ts }, { merge: true });
  }
  const emailNotification = await sendAdminAlert(
    `[Transparency SA] ${action.toUpperCase()} (${method || "email"})`,
    `User ${identifier} completed ${action} at ${ts}.`
  );
  res.json({ ok: true, emailNotification });
});

app.post("/api/anonymous-reports", async (req, res) => {
  const { category, province, description } = req.body || {};
  const trackingCode = `ANON-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const tip = { trackingCode, category, province, description, submittedAt: new Date().toISOString() };
  if (db) await db.collection("anonymous_reports").doc(trackingCode).set(tip);
  else inMemoryAnonymousTips.push(tip);
  res.status(201).json({ ok: true, trackingCode });
});

app.post("/api/webhooks/dispatch", (req, res) => {
  if (req.headers["x-api-key"] !== process.env.API_MASTER_KEY) {
    return res.status(401).json({ error: "Invalid x-api-key" });
  }
  res.json({ ok: true, dispatchedAt: new Date().toISOString(), body: req.body || {} });
});

app.listen(PORT, () => {
  console.log(`Transparency and Accountability SA running at http://localhost:${PORT}`);
});
