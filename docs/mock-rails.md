# Mock cross-border rails

Set `MOCK_MODE=true` and a server-only `MOCK_WEBHOOK_SECRET` of at least 32 characters, alongside the normal pilot settings. For Supabase, apply the SQL in [mock/schema.ts](../lib/mock/schema.ts) and grant the pilot runtime role select and insert on the three mock tables, plus update for order row locking and acknowledgement processing. The embedded local pilot initializes these tables automatically.

## Run the demo

1. Open a draft case as the exporter. Choose a **Chaos toggle** setting and create a mock checkout. The partial option splits the amount 60/40. The SWIFT option deducts a locked $15–$35 fee from the final installment.
2. Open the buyer checkout link and simulate one or both payments. Expand the case in the pilot to see the mock InCA credits and UTRs. Reload the case before reconciling. The latest settlement values prefill the reconciliation form.
3. Attach synthetic Commercial Invoice, Shipping Bill and Remittance Advice PDFs. Submit for checker approval. The existing WhatsApp workflow can approve or reject the revision.
4. As operations, submit the approved pack to the mock AD bank. Download the e-FIRA PDF or acknowledgement JSON. The acknowledgement flags an outstanding balance, purpose mismatch, missing evidence or a discrepancy with mock InCA. A clean submission reports `CLOSED` in the simulator. The pilot's operations status remains a separate record.

The prototype simulates a fixed FX rate and links can be used while the case is editable. Use synthetic case data. The bank code, IFSC, UTRs and IRMs are fictitious.

## HTTP contracts

| Endpoint | Function |
| --- | --- |
| `POST /api/mock/ppsl` | `{"action":"create","caseId":"<uuid>","chaos":"partial-swift"}` requires the case exporter session. `{"action":"pay","orderId":"<uuid>","installment":1}` uses the buyer checkout ID. |
| `POST /api/mock/ppsl/webhook` | Verifies and applies a signed `TXN_SUCCESS` payload once per installment. |
| `POST /api/mock/ad-bank` | Requires an operations session and the exact current approved closure pack JSON downloaded from the pilot. Returns acknowledgement, signed callback and receipt links. |
| `GET /api/mock/ad-bank?caseId=…&packDigest=…&format=pdf` | Downloads PDF or `format=json` with same-tenant pilot access. |
| `POST /api/mock/ad-bank/webhook` | Verifies a signed `EDPMS_ACK` payload against the stored receipt and acknowledges replays. |

For browser-origin POST requests, use the pilot's configured Origin. Callback requests use `X-Nikaas-Mock-Signature` in `sha256=<hex>` format. The digest is HMAC-SHA256 over the rail name (`ppsl` or `ad-bank`), a newline, and the raw request body. The response's webhook `body` is the exact string to replay. The mock signature and payload shapes are for this prototype.

[TypeScript contracts](../lib/mock/contracts.ts) · [Python contracts](../integrations/mock_rails_schemas.py)
