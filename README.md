# Ticker phone app v0.1 (trial)

An installable phone web app (PWA) for the DC Profiling pilot, built 28 November 2026 by Claude. It runs on fictional sample data now. It connects to your Ticker once the owner-only API is approved and switched on.

## What it does

- **Today:** the daily briefing as three numbered priorities, each with its source, key numbers and the "check before relying on this" gaps. **Read it to me** speaks the briefing aloud.
- **Approvals:** proposed actions waiting for you. Approve, Not yet, or Reject, each with a confirm step. In this trial, approvals are recorded but nothing is sent.
- **Enquiries:** capture a job. Tap the microphone and speak into the notes field; you see and can edit the words before saving.
- **Settings:** connect this phone with the Ticker address and a device key, or switch back to sample data.

## Built for later stages

- **One API contract** (`/ticker/v1/...`) serves this app now and a native app later. The screens never know whether data comes from samples, n8n or a future backend.
- **The phone never sends a business or tenant ID.** The server works out the business from the device key. That keeps the same app safe once there are many businesses.
- **Every approval is bound to what the owner saw.** The phone sends a fingerprint (SHA-256) of the action, recipient, evidence and expiry. If anything changed on the server, the decision is refused.
- **Voice v1 uses the phone browser's own speech features.** No audio leaves the phone except through the browser's own speech service, and nothing is acted on from speech alone. A conversational voice service can later replace `voice.js` without changing the screens.
- **The offline cache holds the app shell only.** Business data is never cached on the phone.

## Files

`index.html`, `styles.css`, `app.js` (screens), `api.js` (API client and sample data), `voice.js`, `sw.js` (offline shell), `manifest.webmanifest`, `icon.svg`.

`TICKER-100_Mobile_API_draft.json` is the matching n8n workflow. It is a draft: inactive, not imported, with credentials and the allowed web address left as placeholders.

## API draft (TICKER-100)

| Endpoint | Does |
| --- | --- |
| `GET /ticker/v1/today` | Latest daily briefing, priorities, overdue total, approvals waiting, follow-ups due |
| `GET /ticker/v1/approvals` | Pending approvals |
| `POST /ticker/v1/approvals/{id}/decision` | Records approve, hold or reject after checking the fingerprint and expiry, then reads it back |
| `GET /ticker/v1/enquiries` | The customer lead register |
| `POST /ticker/v1/enquiries` | Adds an enquiry to Lead Intake exactly once; TAVO-022 then deduplicates it into leads |

Safeguards:
- Every endpoint needs the device key header (n8n Header Auth).
- Only the app's own web address is allowed to call it (CORS).
- Responses are never cached.
- The API refuses to run unless the workbook is marked `synthetic`.
- Inputs are checked again on the server.
- Approvals made on the phone still cannot release anything: TAVO-016's manual release step accepts only simulated owners in this trial.

## Needs Hayden's approval before going live

1. **Create the device key.** This is a new n8n credential holding a long random key, and it gives access to the app.
2. **Choose where the app is hosted.** Any static HTTPS host will do, and its address becomes the allowed origin.
3. **Import and publish TICKER-100.** Publishing makes the API reachable from the internet, protected by the device key.
4. **Run the phone test (task 50):** install the app, read the briefing aloud, dictate an enquiry, and approve a sample action.

## Tests

- **`api.js` and `voice.js`:** 14 tests pass. They cover sample data, tamper detection, expiry, duplicate decisions, enquiry checks, https-only, the device key header, sign-in errors and network errors.
- **TICKER-100 code nodes:** 15 tests pass. They cover response shapes, synthetic-only mode, fingerprint match with the phone's (cross-checked against Node's own SHA-256), tamper, expiry and duplicate refusals, server-side input checks, one-time enquiry writes, and the spreadsheet date conversion.
