// CoBunk's out-of-band SMTP verifier. It runs on a host that can open outbound port 25 and has a
// stable IP with reverse DNS; Firebase Functions cannot do either. It only checks one mailbox at a
// time and never sends a message body: it connects, says EHLO, MAIL FROM and RCPT TO, then QUIT.
//
// POST /verify is signed with HMAC-SHA256 over "<timestamp>.<raw-body>". The caller stores the
// returned verdict in Firestore; this service keeps no database and no email content.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { promises as dns } from "node:dns";
import http from "node:http";
import net from "node:net";

const PORT = Number(process.env.PORT || 8080);
const SECRET = process.env.SMTP_VERIFY_SECRET || "";
const FROM = (process.env.SMTP_VERIFY_FROM || "verify@cobunk.com").trim().toLowerCase();
const TIMEOUT_MS = Math.min(Math.max(Number(process.env.SMTP_TIMEOUT_MS || 8000), 3000), 20000);
const MAX_CONCURRENCY = Math.min(Math.max(Number(process.env.SMTP_MAX_CONCURRENCY || 4), 1), 20);
const WINDOW_MS = 60_000;
const PER_IP = 30;

if (!SECRET || SECRET.length < 32) {
  console.error("SMTP_VERIFY_SECRET must be set to at least 32 characters.");
  process.exit(1);
}
if (!normalizeEmail(FROM)) {
  console.error("SMTP_VERIFY_FROM must be a real mailbox on a domain with SPF and a matching PTR.");
  process.exit(1);
}

function normalizeEmail(raw) {
  if (typeof raw !== "string") return "";
  let s = raw.trim();
  const angle = /<([^<>]+)>/.exec(s);
  if (angle) s = angle[1];
  s = s.trim().toLowerCase().replace(/[.,;:]+$/, "");
  if (!s || s.length > 254) return "";
  const at = s.lastIndexOf("@");
  if (at < 1 || at === s.length - 1) return "";
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return "";
  if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local)) return "";
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)) return "";
  return s;
}

const short = (s) => createHash("sha256").update(s).digest("hex").slice(0, 12);
const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

function signed(req, raw) {
  const ts = String(req.headers["x-cobunk-timestamp"] || "");
  const given = String(req.headers["x-cobunk-signature"] || "").toLowerCase();
  if (!/^\d{10,14}$/.test(ts) || !/^[a-f0-9]{64}$/.test(given)) return false;
  if (Math.abs(Date.now() - Number(ts)) > 5 * 60_000) return false;
  const expected = createHmac("sha256", SECRET).update(`${ts}.${raw}`).digest("hex");
  return timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"));
}

// A small token bucket per caller. This is a public endpoint, even when it is signed.
const buckets = new Map();
function allowed(ip) {
  const now = Date.now();
  const b = buckets.get(ip);
  if (!b || now - b.at >= WINDOW_MS) {
    buckets.set(ip, { n: 1, at: now });
    return true;
  }
  if (b.n >= PER_IP) return false;
  b.n += 1;
  return true;
}
setInterval(() => {
  for (const [ip, b] of buckets) if (Date.now() - b.at > 10 * WINDOW_MS) buckets.delete(ip);
}, 5 * WINDOW_MS).unref();

// Bound concurrent probes: receiving servers punish bursts.
let active = 0;
const waiters = [];
async function slot(fn) {
  if (active >= MAX_CONCURRENCY) await new Promise((resolve) => waiters.push(resolve));
  active += 1;
  try {
    return await fn();
  } finally {
    active -= 1;
    waiters.shift()?.();
  }
}

class LineReader {
  constructor(socket) {
    this.lines = [];
    this.waiters = [];
    this.error = null;
    let buffer = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => {
      buffer += chunk;
      let i;
      while ((i = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, i).replace(/\r$/, "");
        buffer = buffer.slice(i + 1);
        const waiter = this.waiters.shift();
        if (waiter) waiter.resolve(line);
        else if (this.lines.length < 200) this.lines.push(line);
      }
    });
    socket.on("error", (e) => this.fail(e));
    socket.on("close", () => this.fail(new Error("connection closed")));
  }

  fail(e) {
    if (this.error) return;
    this.error = e;
    for (const waiter of this.waiters.splice(0)) waiter.reject(e);
  }

  read(ms) {
    if (this.lines.length) return Promise.resolve(this.lines.shift());
    if (this.error) return Promise.reject(this.error);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const i = this.waiters.findIndex((w) => w.timer === timer);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error("SMTP reply timed out"));
      }, ms);
      this.waiters.push({
        resolve: (line) => { clearTimeout(timer); resolve(line); },
        reject: (e) => { clearTimeout(timer); reject(e); },
        timer,
      });
    });
  }
}

async function reply(reader, ms) {
  let text = "";
  for (let i = 0; i < 20; i += 1) {
    const line = await reader.read(ms);
    text += `${line}\n`;
    const m = /^(\d{3})([ -])/.exec(line);
    if (!m) throw new Error("unexpected SMTP reply");
    if (m[2] === " ") return { code: Number(m[1]), text: text.trim() };
  }
  throw new Error("too many SMTP reply lines");
}

const command = async (socket, reader, line, ms) => {
  socket.write(`${line}\r\n`);
  return reply(reader, ms);
};

/**
 * Probe one mailbox on one MX host. Catch-all is tested from the same transaction: if the server
 * accepts a random local part at the same domain, the mailbox cannot be confirmed.
 */
async function probe(host, email, from, ms) {
  const socket = net.createConnection({ host, port: 25 });
  socket.setNoDelay(true);
  const reader = new LineReader(socket);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("SMTP connection timed out"));
    }, ms);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.setTimeout(ms, () => socket.destroy(new Error("SMTP connection timed out")));
      resolve();
    });
    socket.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
  try {
    const hello = await reply(reader, ms);
    if (hello.code !== 220) return { verdict: "unknown", smtpCode: hello.code, reason: "The mail server did not greet the verifier." };
    const ehlo = await command(socket, reader, "EHLO cobunk-verifier.local", ms);
    const greet = ehlo.code === 250 ? ehlo : await command(socket, reader, "HELO cobunk-verifier.local", ms);
    if (greet.code < 200 || greet.code >= 400) return { verdict: "unknown", smtpCode: greet.code, reason: "The mail server refused the verifier's greeting." };
    const mail = await command(socket, reader, `MAIL FROM:<${from}>`, ms);
    if (mail.code < 200 || mail.code >= 300) return { verdict: "unknown", smtpCode: mail.code, reason: "The mail server refused the verifier's sender address." };

    const rcpt = await command(socket, reader, `RCPT TO:<${email}>`, ms);
    if (rcpt.code === 250 || rcpt.code === 251) {
      const domain = email.slice(email.lastIndexOf("@") + 1);
      const random = `cb-${randomBytes(6).toString("hex")}@${domain}`;
      const catchAll = await command(socket, reader, `RCPT TO:<${random}>`, ms);
      if (catchAll.code === 250 || catchAll.code === 251) {
        return { verdict: "catch_all", smtpCode: rcpt.code, reason: "The domain accepts every address, so this mailbox can't be confirmed without a person." };
      }
      if (catchAll.code >= 500 && catchAll.code < 600) return { verdict: "valid", smtpCode: rcpt.code, reason: "The mail server accepted this mailbox and rejected a random one." };
      return { verdict: "unknown", smtpCode: catchAll.code, reason: "The mail server accepted the mailbox but its catch-all answer was unclear." };
    }
    if (rcpt.code >= 500 && rcpt.code < 600) return { verdict: "invalid", smtpCode: rcpt.code, reason: "The mail server rejected this mailbox." };
    if (rcpt.code >= 400 && rcpt.code < 500) return { verdict: "unknown", smtpCode: rcpt.code, reason: "The mail server asked the verifier to try later (greylisting or a temporary block)." };
    return { verdict: "unknown", smtpCode: rcpt.code, reason: "The mail server's answer was unclear." };
  } finally {
    try { socket.write("QUIT\r\n"); } catch { /* already closed */ }
    socket.destroy();
  }
}

export async function verifyEmail(email, from = FROM, ms = TIMEOUT_MS) {
  const target = normalizeEmail(email);
  if (!target) return { email: String(email ?? ""), verdict: "invalid", source: "syntax", reason: "That isn't a valid email address.", checkedAt: new Date().toISOString() };
  const domain = target.slice(target.lastIndexOf("@") + 1);
  let records;
  try {
    records = await dns.resolveMx(domain);
  } catch {
    return { email: target, verdict: "unknown", source: "smtp", reason: "The domain's MX records couldn't be read. A person should check it.", checkedAt: new Date().toISOString() };
  }
  const hosts = records
    .filter((r) => typeof r.exchange === "string" && r.exchange.trim())
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
    .map((r) => r.exchange.replace(/\.$/, "").toLowerCase());
  if (!hosts.length) return { email: target, verdict: "invalid", source: "mx", reason: "That domain has no mail server (no MX record).", checkedAt: new Date().toISOString() };

  let last = { verdict: "unknown", smtpCode: 0, reason: "No mail server answered." };
  for (const host of hosts.slice(0, 3)) {
    try {
      last = await probe(host, target, from, ms);
      return { email: target, verdict: last.verdict, source: "smtp", reason: last.reason, mx: host, smtpCode: last.smtpCode, checkedAt: new Date().toISOString() };
    } catch (e) {
      last = { verdict: "unknown", smtpCode: 0, reason: `The mail server couldn't be reached (${String(e?.code || e?.message || "connection error").slice(0, 80)}).` };
    }
  }
  return { email: target, verdict: "unknown", source: "smtp", reason: last.reason, mx: hosts[0], checkedAt: new Date().toISOString() };
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/healthz") return json(res, 200, { ok: true });
  if (req.method !== "POST" || req.url !== "/verify") return json(res, 404, { error: "not found" });

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 10_240) {
      json(res, 413, { error: "request too large" });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!signed(req, raw)) return json(res, 401, { error: "bad signature" });
  if (!allowed(req.socket.remoteAddress || "unknown")) return json(res, 429, { error: "too many requests" });

  let body;
  try { body = JSON.parse(raw); } catch { return json(res, 400, { error: "bad json" }); }
  const email = normalizeEmail(body?.email);
  if (!email) return json(res, 400, { error: "valid email required" });

  try {
    const out = await slot(() => verifyEmail(email));
    console.log(JSON.stringify({ at: new Date().toISOString(), email: short(email), verdict: out.verdict, mx: out.mx || "", smtpCode: out.smtpCode || 0 }));
    return json(res, 200, out);
  } catch (e) {
    console.error(JSON.stringify({ at: new Date().toISOString(), email: short(email), error: String(e) }));
    return json(res, 500, { error: "verification failed" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`cobunk smtp verifier listening on :${PORT}; from=${FROM}; timeout=${TIMEOUT_MS}ms; concurrency=${MAX_CONCURRENCY}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
