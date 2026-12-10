# Findly

A responsive full-stack lost-and-found dashboard for campus communities.

## Run locally

Prerequisites: Node.js 20+.

```powershell
npm.cmd install
npm.cmd run server
npm.cmd run dev
```

Open `http://localhost:5173`. The API runs at `http://localhost:5174`.

## Configure Gemini

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to a key from Google AI Studio. `GEMINI_MODEL` is optional and defaults to `gemini-2.5-flash`.

```powershell
Copy-Item .env.example .env
```

`MODERATOR_API_KEY` is a server-side shared secret required to open the moderator console and perform moderation actions. `CORS_ORIGINS` is a comma-separated allowlist for cross-origin API clients; same-origin requests are allowed, and the Vite development origins are allowed in development. Set the production origins explicitly when the API is hosted separately. Never prefix server secrets with `VITE_`.

Keep `.env` private and restart the API after changing it. The key is read only by the backend and is never exposed to Vite or returned by an endpoint. With a key configured, the backend uses the official `@google/genai` SDK for image/description attribute extraction, candidate comparison, verification-question generation, and semantic answer grading. Report descriptions, uploaded report images, and private item-ownership attributes/claim answers needed for those operations are sent to the Gemini API. Contact details and custody locations are excluded from model prompts.

Without a key, or if a Gemini response is unavailable or invalid, Findly logs the provider failure server-side and falls back to its deterministic attribute, matching, and verification logic.

## Validate

```powershell
npm.cmd run build
npm.cmd run lint
npm.cmd test
```

## How it works

- Data persists in `data/findly.json` and seed data is created automatically on first API start.
- `server/aiPipeline.ts` coordinates Gemini-powered ingestion, multimodal candidate comparison, private verification-question generation, and semantic answer grading; `server/gemini.ts` isolates the official SDK and structured JSON calls.
- The deterministic matcher in `server/adapter.ts` remains the fallback and scores category, zone, description/attribute overlap, and occurred-at proximity from 0–100. Both lost-first and found-first report arrival are supported.
- Image analysis is performed only when an image is uploaded; images and report/claim content are sent to Gemini when a key is configured. Without a key, the local mock normalizer uses text metadata and does not analyze image pixels.
- `server/verification.ts` keeps question answers server-side and stores decisions as `verified`, `needs_review`, or `rejected`. Ownership passes at 80% or higher; zero correct answers reject and partial results need review. Attempts are capped at three.
- Found report title, description, zone, photo, contact, serial, hidden features, and custody location are masked in public responses until a match passes verification. Pickup instructions are returned only for verified matches.
- Answers are evaluated against server-side private fields and are not persisted. Match status changes cannot set `verified`; only the answer evaluation can.
- Lost reports can select in-app, phone-after-verification, or email-after-verification follow-up. Contact preference and contact values are stored privately and omitted or masked in public API responses.
- Verification and handover are separate: `POST /api/matches/:id/recover` only succeeds after passed verification, then marks both linked reports recovered and records one audit event and notification. Repeated recovery requests are rejected without duplicate events.
- Optional photo upload accepts one local JPEG, PNG, or WebP up to 2 MB; image data is stored in the JSON file. Found-side photos remain masked until verification.
- API report and answer payloads are type-checked, length-limited, and normalized to plain text. Image bytes are checked against their declared JPEG, PNG, or WebP signature and size before model use. JSON requests are capped at 10 MB.
- API responses include security headers; Vercel static responses use the matching rules in `vercel.json`. Production CORS rejects unlisted origins. API rate limits are in-memory per process, so multi-instance production deployments should use a shared rate-limit store.
- Moderator actions require `MODERATOR_API_KEY` and use constant-time key comparison. This shared-secret guard is a demo/deployment safeguard, not per-user identity or a replacement for a production authentication provider. Use HTTPS and a real identity/authorization system before handling real personal data.
- Local reports persist in `data/findly.json`; this runtime store is ignored by Git because it can contain contact and private ownership details. Seed data lives in `server/seed.ts`.
- Copy `.env.example` to `.env` for optional API configuration. No real AI keys are required.

## Product paths

- Overview dashboard and community reports: search/filter by report type, category, zone, and occurred date; view ranked matches.
- Match inbox: inspect rationale and submit private ownership checks.
- Moderator console: switch to moderator in the user menu, review queue, resolve matches, and inspect audit trail.
- Community reports: publish lost/found reports with private custody details.
