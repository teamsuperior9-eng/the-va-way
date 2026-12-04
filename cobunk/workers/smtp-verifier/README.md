# SMTP verifier

A small standalone service for mailbox-level checks that Firebase Functions cannot do. It runs on a
host with **outbound TCP port 25** and a stable IP, resolves the domain's MX records, and asks the
mail server whether one mailbox exists. It never sends a message body.

This is the high-value follow-up to CoBunk's no-vendor send guard. The normal send path already does
syntax + MX checks and honours Resend's bounce, complaint and suppression events. Run this worker
only for addresses where a mailbox-level answer is worth the extra connection (a partner's direct
address, a high-value owner, a message that must not bounce).

## Why it is separate

Firebase Functions has no outbound port 25 and no stable sending IP. Raw SMTP probing from a
serverless function is unreliable and can get the project's egress blocked. Keep this worker on a
small VM or a host that explicitly permits port 25 (many clouds block it by default; ask before
deploying).

## What it returns

`valid`, `invalid`, `catch_all` or `unknown`:

| Verdict | Meaning | CoBunk send guard |
| --- | --- | --- |
| `valid` | Server accepted the mailbox and rejected a random address at the same domain | allow |
| `invalid` | Server rejected the mailbox, or the domain has no MX | block |
| `catch_all` | Server accepted both the mailbox and a random address | hold for a person |
| `unknown` | Greylisting, timeout, blocked port, or an unclear reply | hold for a person |

The worker does not write to Firestore. The caller stores the result in
`orgs/{orgId}/emailChecks/{sha256(address)}` with `source: "smtp"`; the guard reads that record
before the next send.

## Run

```bash
cd workers/smtp-verifier
cp .env.example .env
# edit the secret and from address
set -a && . ./.env && set +a
npm start
```

Node 22, no dependencies. `GET /healthz` answers `{ "ok": true }`. `POST /verify` is the only other
route.

## Environment

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `SMTP_VERIFY_SECRET` | yes | none | At least 32 characters. Shared with CoBunk's caller. |
| `SMTP_VERIFY_FROM` | yes | `verify@cobunk.com` | A real mailbox. Publish SPF and set reverse DNS (PTR) for the host. |
| `PORT` | no | `8080` | Listen port. |
| `SMTP_TIMEOUT_MS` | no | `8000` | Per-command and connection timeout, clamped to 3–20 s. |
| `SMTP_MAX_CONCURRENCY` | no | `4` | In-flight probes, clamped to 1–20. |

## Request signing

Every request carries a Unix timestamp and an HMAC-SHA256 of `<timestamp>.<raw body>`:

```js
import { createHmac } from "node:crypto";

const body = JSON.stringify({ email: "ana@example.com" });
const timestamp = String(Date.now());
const signature = createHmac("sha256", process.env.SMTP_VERIFY_SECRET)
  .update(`${timestamp}.${body}`)
  .digest("hex");

await fetch("https://verify.example.com/verify", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-cobunk-timestamp": timestamp,
    "x-cobunk-signature": signature,
  },
  body,
});
```

Requests older than five minutes are rejected. The endpoint also rate-limits each caller to 30
requests a minute. Run it behind TLS; do not expose the secret to the browser.

## Limits and care

- A catch-all domain accepts every address. This worker can only report `catch_all`; a person must
  confirm the actual mailbox.
- Greylisting and temporary blocks return `unknown`; retry later rather than treating it as invalid.
- Many providers rate-limit or block verifier IPs. Keep concurrency low, honour the timeout, and
  publish a real `MAIL FROM` with SPF and matching PTR.
- Do not use this to harvest addresses. It checks addresses CoBunk already has, for a send the team
  intends to make.
- Only the last three MX hosts are tried. If all fail, the result is `unknown`, never a false
  `invalid`.
