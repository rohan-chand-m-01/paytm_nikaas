# Paytm Nikaas pilot

The authenticated workspace is at `/pilot`. Each case covers one invoice and one inbound USD receipt. It stores the source PDFs, approved reconciliation, checker and operations actions in Postgres. The original demo remains available at `/`.

## Replay a case locally

Set `NIKAAS_PILOT_ENABLED=1` and `NIKAAS_LOCAL_PILOT_DB=.nikaas/pilot` in `.env.local`. Leave `NIKAAS_PILOT_DATABASE_URL` empty. The local database is embedded and persists across restarts. Run a single app process using that directory.

With the app stopped, generate a UUID for the exporter organisation and provision three people using the same UUID.

```sh
npm run pilot:member -- <tenant-uuid> exporter "Exporter"
npm run pilot:member -- <tenant-uuid> checker "Checker"
npm run pilot:member -- <tenant-uuid> operations "Operations"
npm run dev
```

The provisioner prints each access key once. Transfer keys privately to the named users. The app stores key digests and uses revocable database sessions. Assign a different tenant UUID to each organisation. Once you start the app, open `/pilot` and replay with synthetic evidence.

1. The exporter enters one invoice with its buyer country and agreed realisation due date. Attach the invoice, MT103 or remittance advice, and shipping bill when needed.
2. Review the extracted text or download the source PDF. Record the bank receipt, FX source, screening outcome and evidence, and any mismatch. Select the remittance source page. Submit the case for review.
3. The checker signs in separately, reviews the evidence and approves or returns the case for rework. Approval unlocks a PDF review pack and the canonical JSON used for its SHA-256 digest.
4. Operations sends the pack through the agreed bank channel and records the bank reference, then records the actual bank acknowledgement or request for rework. The case history records each action and its actor.

PA-CB eligibility still requires the approved partner policy and screening. The app checks the demo restricted-item rules, the entered screening disposition, the ₹25 lakh routing ceiling, and the ₹10 lakh declaration threshold. The due date is set per case so the workspace can flag the last ten days. Operations records bank responses by hand. Connect the partner API before collecting, settling or submitting through Nikaas.

## Configure shared hosting

- Provide an isolated, TLS-enabled Postgres project and set `NIKAAS_PILOT_DATABASE_URL`, `NIKAAS_PILOT_ORIGIN` to the exact HTTPS origin and `NIKAAS_PILOT_ENABLED=1`. Apply schema changes with `NIKAAS_PILOT_AUTO_MIGRATE=1` and the schema owner connection, then turn automatic migration off. Set `NIKAAS_PILOT_DATABASE_CA` to the Supabase PEM root certificate when using its pooler.
- For the public sandbox state migration, set `NIKAAS_PILOT_MIGRATION_DATABASE_URL` to a schema-owner connection in `.env.local`, then run `npm run pilot:migrate-sandbox`. The command creates only the three sandbox state tables and grants the existing `nikaas_runtime` role access to them. Remove the owner URL from `.env.local` after it completes. The SQL is also in [the sandbox migration](../supabase/migrations/202612200001_sandbox_state.sql).
- The tables are in the unexposed `nikaas` schema. Keep that schema out of the Data API. Give the web app a dedicated non-owner database role with schema usage and only the privileges it needs. It reads members, inserts and deletes sessions, reads and writes cases, reads and inserts documents and events, and manages the WhatsApp and Bolna requests. It also needs select/insert/update on `sandbox_quotes`, `sandbox_sessions`, and `sandbox_cooldowns` for the public demo's cross-instance state. Grant sequence usage for the case event identity column. Keep member provisioning under a separate administrative role. Restrict the event table to select and insert for the web app.
- Serve the app over HTTPS. On Vercel the workspace accepts PDFs up to 4 MB per file and uses Mumbai for function execution. Use a TLS connection through the Supabase transaction pooler. Other Node hosts can accept files up to 8 MB. Configure approved backups, rollout access, retention and log handling before collecting customer evidence. Disable a member with `active=false` when revoking access. The active check covers existing sessions. Treat access-key transfer and rotation as operator tasks.
- Live sandbox Bolna calls are offered only when the API key, agent, webhook secret and consented test phone are configured. Calls require an explicit click in the sandbox; the pilot tracks verified receipts and reviewer decisions in its own workspace.

## Optional scanned PDF OCR

Set `NIKAAS_OCR_ENDPOINT` to the HTTPS origin of an approved Azure Document Intelligence resource and set `NIKAAS_OCR_KEY` in server secrets. The uploader can authorise OCR for a file with scanned pages. The workspace displays the extracted text under its source page. The original PDF and its digest are retained. For an OCR timeout, upload the original and review it manually.

## Optional WhatsApp checker

Set `TWILIO_ACCOUNT_SID` (AC…), `TWILIO_AUTH_TOKEN` (sensitive), `TWILIO_WHATSAPP_FROM` (whatsapp:+ plus the E.164 digits), and `TWILIO_CONTENT_SID` (HX…) on the server. Set the sender's incoming message webhook to POST to `https://paytm-nikaas-pilot.vercel.app/api/pilot/whatsapp/webhook`. The public origin must match `NIKAAS_PILOT_ORIGIN` for signature validation.

The public sandbox at `/` has a separate callback at `/api/bolna/whatsapp/webhook`. Its Approve/Reject button payloads update the matching persisted sandbox voice session. The existing `/api/pilot/whatsapp/webhook` also dispatches sandbox button replies, so the pilot callback can stay configured for both flows.

In Twilio Content Template Builder, create a `twilio/quick-reply` utility template and submit it for WhatsApp approval. Use “Review Paytm Nikaas case {{1}} and bank fee {{2}}. Tap Approve to confirm or Reject to return the case for rework.” Add **Approve** with ID `{{3}}` and **Reject** with ID `{{4}}`. The server fills both IDs with action-specific values for the same review. Provision the checker with `NIKAAS_OPTED_IN_CHECKER_PHONE` set to their consented E.164 number for that command.

An exporter can request a WhatsApp review after submitting the case. Nikaas validates the signed callback, sending number, checker phone, case review and reply token. A reply can be recorded once for the review within 24 hours. The checker can also sign in to review the complete file and approve directly.

## Optional Bolna maker

Set `BOLNA_API_KEY`, `NIKAAS_PILOT_BOLNA_AGENT_ID` and `NIKAAS_PILOT_BOLNA_SECRET`. Configure a dedicated agent using the [existing read-back prompt and tool schema](../integrations/bolna/agent-prompt.md). Set its custom tool destination to `/api/pilot/bolna/webhook` on the pilot HTTPS host. Use the same pilot webhook secret in its `x-bolna-secret` header. The configured agent must send the persisted case ID and idempotency key from its call metadata.

Provision an exporter with `NIKAAS_OPTED_IN_EXPORTER_PHONE` set to the consented E.164 Indian number for that command. After sending a shipping bill case to review, the exporter can ask Bolna to read back the seven digits and fee before requesting WhatsApp approval. The live callback has to agree with the submitted review. An unanswered call request expires after 20 minutes, at which point the checker can use the written exporter submission.
