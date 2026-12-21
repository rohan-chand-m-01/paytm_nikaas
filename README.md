<div align="center">
  <a href="public/paytm-nikaas-logo.png">
    <img src="public/paytm-nikaas-logo.png" alt="Paytm Nikaas logo" width="520" />
  </a>

  <h1>Paytm Nikaas</h1>

  <p><strong>Payment Infrastructure for SMB's</strong></p>

  <p>
    <a href="https://nextjs.org/"><img alt="Next.js" src="https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" /></a>
    <a href="https://www.typescriptlang.org/"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" /></a>
    <a href="https://www.python.org/"><img alt="Python" src="https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white" /></a>
    <a href="https://fastapi.tiangolo.com/"><img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" /></a>
    <a href="https://www.postgresql.org/"><img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" /></a>
    <a href="https://temporal.io/"><img alt="Temporal" src="https://img.shields.io/badge/Temporal-111111?style=for-the-badge&logo=temporal&logoColor=white" /></a>
    <a href="https://azure.microsoft.com/"><img alt="Microsoft Azure" src="https://img.shields.io/badge/Microsoft_Azure-0078D4?style=for-the-badge&logo=microsoftazure&logoColor=white" /></a>
    <a href="https://redis.io/"><img alt="Redis" src="https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white" /></a>
  </p>

  <p><sub>PROPOSED STACK &nbsp;·&nbsp; CONCEPT AND PILOT PROPOSAL</sub></p>

  <p><a href="https://github.com/rohan-chand-m-01/paytm_nikaas">View the project repository</a></p>
</div>

Nikaas is a proposed export collections and reconciliation platform for Indian small businesses. It connects an inbound export receipt to the invoice, shipping bill, remittance advice and supporting evidence behind it, then prepares a reviewable closure pack for the exporter and its authorised dealer bank.

The repository includes a functional Next.js sandbox and the reference architecture for a future pilot. The badges above describe the proposed pilot stack.

The authenticated pilot workspace at `/pilot` supports Postgres case storage, PDF evidence, manual reconciliation, checker approval and recorded bank handoff. See the [pilot setup guide](docs/pilot.md).

## Watch the explainer

[▶ Play the Paytm Nikaas explainer](https://paytm-nikaas-pilot.vercel.app/explainer.html) · [View the original MP4 in GitHub](public/paytm-nikaas-explainer-v4.mp4)

## Run the sandbox

Use Node.js 20.9 or newer.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Generate an export link from the sample invoice and open **Buyer link** in a second tab. The shared page shows the FX lock, sandbox payment and receipt. The exporter’s tab advances to settlement when payment is received. At settlement, choose **Inspect PDF Evidence** to locate an extracted value on the sample invoice or SWIFT MT103. A buyer opening the link on another device needs network access to the running sandbox.

Use **Simulate Chaos** to replay split invoices and a $35 SWIFT deduction, the Day 260 watchdog alert, or the wrong purpose code. Open **Resolve via Voice AI** and choose **Run stage simulation**, or use **Ctrl+Shift+V** to initiate stage read-back directly. After confirmation, open the WhatsApp approval panel. With the optional live services configured, it can place a Bolna call and send an Approve/Reject review to the opted-in sandbox WhatsApp number. A signed Twilio button reply advances or rejects the same settlement case. The fee scenario records the full $35 deduction, shows the remaining bank charges separately, and asks the checker to approve a ₹1,800 write-off. Approval unlocks the AD Bank Closure Pack with simulated e-FIRA and IRM references, shipping evidence, the FEMA declaration, and a SHA-256 digest. The canonical audit record is printed on page 3. **Reset Demo** starts a fresh workspace.

The default run uses a deterministic item catalog, ₹83.50/USD and browser stage read-back. The payment, InCA and EDPMS paths use the AD Cat-I sandbox. Without pilot database settings, sandbox quotes and voice approvals live in the local Node.js process. With the shared pilot database enabled, quotes, Bolna sessions and Twilio replies persist across serverless instances. Use synthetic case data. Item screening uses a demonstration keyword list. Day 240, Day 260 and the 270-day deadline are the prototype’s watchdog settings. Consult the official [PA Directions](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12896) and [FEMA export regulations](https://www.rbi.org.in/Scripts/BS_FemaNotifications.aspx?Id=13277) for the regulated workflow.

### Optional live services

1. Copy `.env.example` to `.env.local`. Set `GROQ_API_KEY` for live HS/SAC and purpose classification with Groq. `GROQ_CLASSIFIER_MODEL` defaults to `openai/gpt-oss-20b`. With only `OPENAI_API_KEY` configured, the classifier uses `OPENAI_CLASSIFIER_MODEL` (default `gpt-4o-mini`). A server timeout or invalid response falls back to the demo catalog. If you have an FX reference service, set `NIKAAS_FX_RATE_URL` to an endpoint that returns `{"rate": 83.5}` with its current numeric USD/INR rate.
2. Create a multilingual Bolna demo agent using the [agent prompt](integrations/bolna/agent-prompt.md). Register the [custom function example](integrations/bolna/custom-function.example.json) with the HTTPS URL of your private demo instance and the same webhook secret used by the server. Its three caller inputs follow the [blueprint tool schema](integrations/bolna/submit_edpms_closure.json). Bolna substitutes `case_id` and `idempotency_key` from the call context so a retry can use the original key. See the [Bolna custom function guide](https://www.bolna.ai/docs/tool-calling/custom-function-schema).
3. Set `BOLNA_API_KEY`, `BOLNA_AGENT_ID`, `BOLNA_TEST_PHONE` and `BOLNA_WEBHOOK_SECRET`. The recipient is a consented Indian test phone in E.164 format. Bolna uses the account’s default outbound number unless you set `BOLNA_FROM_PHONE`. The drawer then offers **Start live call** and polls the case for the tool result. [Bolna API quickstart](https://www.bolna.ai/docs/quickstarts/api).
4. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, and `TWILIO_CONTENT_SID`. The template must have the case and fee in its body and `{{3}}`/`{{4}}` as the Approve/Reject button IDs. The sandbox sends the template to `TWILIO_SANDBOX_RECIPIENT`, or falls back to the consented `BOLNA_TEST_PHONE`. The incoming webhook can point to `/api/bolna/whatsapp/webhook`; the existing `/api/pilot/whatsapp/webhook` also dispatches sandbox button replies without interrupting pilot callbacks. `NIKAAS_PILOT_ORIGIN` must exactly match the public HTTPS origin so Twilio signature verification succeeds. Use an approved template for production or join the Twilio WhatsApp Sandbox from the test phone.
5. Enable `NIKAAS_PILOT_ENABLED=1` and configure the shared database for Vercel so quote, voice and WhatsApp state survives separate function invocations. The live Bolna button appears only when its API key, agent, webhook secret and consented phone are configured. Keep both services pointed at a consented test number.
6. For a local app, run `npm run bolna:relay -- 3000 3031` with the actual app and relay ports. Point your HTTPS tunnel at the relay and use its `/api/bolna/webhook` URL in the Bolna custom function. The relay serves only the authenticated POST callback.

On a live test call, wait for the greeting to finish and say the complete seven-digit Shipping Bill in one utterance. Confirm the digit read-back and SWIFT deduction separately. If a digit is wrong, reject it and repeat the whole number. The [Bolna voice settings](integrations/bolna/voice-settings.json) give the caller more time to finish the number and use the successful maker confirmation as the hang-up condition.

Run `npm run typecheck` and `npm run build` to verify the app.

## The problem

Exporters often reconcile foreign receipts against invoices and shipping documents in spreadsheets, then follow up with their bank or chartered accountant when a reference, fee or amount does not line up. Missing evidence can delay export entry closure and contribute to stalled refund or incentive claims, as illustrated by this [exporter account](https://www.pay10.in/blog/international-payments-indian-exporters) and this [refund forum discussion](https://www.taxtmi.com/forum/issue?id=120022).

Nikaas is designed for goods exporters and service firms receiving more than ₹10 lakh in export proceeds, with an initial focus on businesses collecting approximately ₹50 lakh to ₹5 crore each year. The working cost assumption is two to three staff days each month per business. The pilot must test this assumption.

## The product

Nikaas brings collections and export evidence into one case workflow. AI extracts candidate fields from uploaded documents and suggests how receipts map to invoices. A deterministic rules service checks amounts, currencies, dates, deductions and supporting evidence. People resolve exceptions and approve the case pack. The authorised dealer bank retains its own review, certification and EDPMS responsibilities.

The product is intended to support:

* One receipt against one invoice, part payments, one receipt against several invoices, and several receipts against one invoice.
* Bank fees, intermediary deductions, foreign exchange conversion and short or excess realisation as explicit reconciliation items.
* Evidence links, confidence scores, rule outcomes, reviewer decisions and a complete history of case changes.
* A bank ready closure pack with source documents, a reconciliation statement and unresolved questions.
* A future path to eligible working capital referrals through partner lenders, subject to separate commercial and regulatory review.

Nikaas prepares and organises evidence. It does not issue an eBRC, certify a foreign exchange transaction, make an EDPMS decision or guarantee a tax refund or export incentive.

## How a receipt is closed

1. **Onboard** the exporter and collect purpose specific consent for the documents and data required by the service.
2. **Collect** an eligible inward payment through the approved payment and banking route.
3. **Ingest** invoices, shipping bills, remittance advice and settlement reports into a case workspace.
4. **Extract** document fields with AI and preserve a reference to the original page and text for each proposed value.
5. **Reconcile** receipts to export documents. The matching service accounts for partial payments, grouped receipts, charges and currency conversion.
6. **Validate** each proposed match with versioned, deterministic rules. Low confidence, incomplete evidence and rule failures go to a human reviewer.
7. **Approve** the case pack through maker and checker review, then submit it to the exporter’s authorised dealer bank using an agreed channel.
8. **Record** the bank response and final status. Bank acceptance and closure remain bank decisions.

## Reference architecture

The architecture separates payment processing, document intelligence, reconciliation and compliance decisions. Each service communicates through authenticated APIs and durable events. Money movement and regulatory decisions remain with the approved payment provider and authorised dealer bank.

```text
Exporter portal
      ↓
Identity, consent and access control
      ↓
Case API and workflow orchestration
      ├── Document intake and malware scanning
      ├── OCR and field extraction
      ├── Receipt and document matching
      ├── Versioned FEMA rules service
      └── Human review and approval queue
      ↓
Case ledger, evidence store and audit history
      ↓
Payment provider and AD bank connectors
      ↓
Settlement status, bank feedback and closure pack
```

### Core services

| Service | Responsibility |
| --- | --- |
| Exporter portal | Uploads, case status, exception review and closure pack access |
| Identity and consent | User roles, exporter access, purpose specific consent and revocation records |
| Case API | Tenant scoped business operations and request validation |
| Workflow orchestration | Durable processing, retries, deadlines, notifications and human approval steps |
| Document intelligence | OCR, classification and field extraction with evidence coordinates |
| Matching service | Candidate generation and ranking for receipts, invoices and shipping documents |
| Rules service | Deterministic checks with effective dates, rule versions and traceable outcomes |
| Case ledger | Append only record of receipt, allocation, deductions, review and bank response events |
| Evidence store | Encrypted original files, extracted text, hashes and retention metadata |
| Partner connectors | Controlled integrations for payment, settlement and bank status information |
| Operations console | Queue monitoring, access reviews, exception handling and audit export |

## Proposed technology stack

This is a reference stack for a secure pilot. Final choices depend on Paytm platform standards, PPSL architecture, partner bank interfaces and security review.

| Layer | Proposed technology | Use |
| --- | --- | --- |
| Web application | Next.js, React and TypeScript | Exporter portal and operations console |
| Service API | Python and FastAPI | Case, document, matching and partner APIs |
| Workflow | Temporal | Durable multi step cases, retries and human approval tasks |
| Primary database | PostgreSQL | Tenanted case data, allocations, rule results and workflow references |
| Evidence storage | Azure Blob Storage | Encrypted original documents and derived artifacts |
| Queue and cache | Azure Service Bus and Redis | Asynchronous work dispatch, notifications and short lived cache |
| Document AI | Azure AI Document Intelligence | OCR, page structure and initial field extraction |
| Language model | Azure OpenAI through an approved private network route | Assisted classification and ambiguous document interpretation |
| Rules engine | Python rule modules with versioned configuration | Explainable checks that do not rely on language model output |
| Identity | Microsoft Entra ID External ID or approved Paytm identity platform | User authentication, multifactor controls and role based access |
| Secrets and keys | Azure Key Vault and managed identities | Secret handling, key rotation and service authentication |
| Hosting | Azure Container Apps or the approved Paytm container platform | Independently deployable application services |
| Observability | Azure Monitor and Application Insights | Metrics, traces, audit alerts and service health |
| Delivery | GitHub Actions with signed images and infrastructure as code | Reviewable builds, deployment controls and environment consistency |

No model should make a final regulatory determination. Model outputs are suggestions with evidence references. The rules service and authorised reviewers determine whether a case is ready to submit.

## Data and control design

* **Tenant isolation:** every business record is scoped to an exporter. Enforce access in the API and database, and test cross tenant access controls before live use.
* **Least privilege:** separate exporter, reviewer, operations and administrator roles. Require stronger authentication for privileged actions.
* **Consent and purpose:** record what data is collected, why it is needed, who can access it and when consent is changed or withdrawn.
* **Encryption:** protect data in transit and at rest. Keep encryption keys and credentials in managed services and rotate them under policy.
* **Auditability:** retain append only business events for document upload, extraction, allocation, rule execution, edits, approvals and bank responses.
* **Evidence integrity:** store source file hashes and page references so reviewers can trace a proposed value to its document.
* **Retention:** apply an approved retention schedule that accounts for legal and banking recordkeeping duties. Consent withdrawal does not override a lawful retention obligation.
* **Model governance:** log model and prompt versions, confidence, evidence and human corrections. Do not train on customer documents without a separately approved purpose and consent.
* **Payment boundary:** Nikaas does not hold customer funds. Payment collection, foreign exchange and settlement use the authorised provider and bank arrangements approved for the product.

## Regulatory and partner route

The design is based on the operating assumptions below. They require written confirmation from Paytm Payments Services, the partner authorised dealer bank and qualified FEMA counsel before live transactions.

* **Payment route:** the proposal is to use PPSL as an RBI approved Payment Aggregator for Cross Border for eligible inward transactions, with the required Inward Collection Account maintained by an AD Category I bank. Each transaction must remain within the applicable ₹25 lakh PA CB limit under the [RBI Payment Aggregator directions](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12896). PPSL’s approval for cross border aggregation is reported [here](https://entrackr.com/news/paytm-gets-rbi-approval-for-offline-and-cross-border-payment-aggregation-10919239). The exact fit of exporter invoice collections within the permitted e commerce scope is an open launch question.
* **Export closure:** the [2026 FEMA regulations](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13277) state that the AD bank assesses transaction genuineness and updates or closes the relevant EDPMS entry. Nikaas assembles evidence and tracks status; it does not act as the AD bank.
* **Realisation timeline:** the 2026 FEMA export and import regulations provide a general nine month period for realisation and repatriation, with twelve months where invoices or settlement are in Indian rupees, subject to the regulation and any permitted extension.
* **Small entries:** for an export shipping bill or service invoice up to ₹10 lakh, the regulation allows the AD bank to close the EDPMS entry based on an exporter declaration that payment was realised in full or otherwise. The bank determines the required declaration and process.
* **Data protection:** use itemised, purpose specific consent and controlled retention. Design for the Digital Personal Data Protection framework and confirm the applicable commencement dates and obligations with counsel.
* **Product boundary:** this proposal excludes Paytm Payments Bank, consumer LRS flows, and products that require unrelated NPCI, SEBI or IRDAI permissions.
* **Open partner questions:** confirm PA CB e commerce eligibility for B2B export receivables, the bank’s document format and submission channel, status reporting or API access, exception handling, and the structure of any lender referral.

This README is a product and engineering proposal, not legal, tax, banking or investment advice. Regulatory applicability must be reviewed against current directions and the exact operating model before launch.

## Market and business model

The initial customer is an Indian goods exporter or service firm collecting approximately ₹50 lakh to ₹5 crore in export receipts each year. The working market and revenue model below is a hypothesis for validation, not a forecast.

The market estimate uses 1.73 lakh exporting MSMEs, as reported in [IBEF’s MSME overview](https://ibef.org/industry/msme-presentation), and an annualised export flow of approximately ₹19 lakh crore by doubling the reported ₹9.52 lakh crore of MSME product exports in April through September 2025. The latter is a simple annualisation from this [reported figure](https://organiser.org/2025/12/20/331134/bharat/msme-exports-touch-rs-9-52-lakh-crore-in-april-september-fy26-govt-tells-parliament/), not a verified full year total. The serviceable market assumption is ten percent of that flow, or approximately ₹1.9 lakh crore, based on the share reachable through online collection. Validate the source definitions, time periods and reachable share before using these figures for investment decisions.

### Illustrative annual run rate

| Metric | Month 12 | Month 24 |
| --- | ---: | ---: |
| Active exporters | 500 | 3,000 |
| Average annual volume per exporter | ₹1.5 crore | ₹1.5 crore |
| Annual payment volume | ₹750 crore | ₹4,500 crore |
| Net payment revenue at 25 basis points | ₹1.9 crore | ₹11.3 crore |
| Credit fee revenue assumption | ₹0.8 crore | ₹4.5 crore |
| Total net revenue | ₹2.6 crore | ₹15.8 crore |

Assumptions: gross payment pricing of 50 basis points with no foreign exchange markup; 25 basis points retained after bank, payment rail, AI and operations costs; 20 percent of exporters take a credit product; average credit fee revenue of ₹75,000 per borrowing exporter. Lending is through partner lenders and requires its own approval, suitability and disclosure model. Figures are rounded.

The proposal is a focused merchant segment and a potential source of verified receivables data for partner lending. It should be judged on unit economics and customer outcomes, not on scale relative to Paytm’s broader payments business.

## Why Paytm

* PPSL has RBI approvals for online and offline payment aggregation, including cross border aggregation, subject to the permitted scope and operating conditions. [Paytm’s Q2 FY27 results](https://paytm.com/blog/investor-relations/paytm-q2-fy27-results-pat-225-crore-ebitda-rises-90-to-270-crore/) report 1.64 crore subscription merchants and a merchant loan distribution business.
* Paytm has merchant distribution and experience with lender partnerships that could support exporter acquisition and future referrals.
* A structured record of export invoices, receipts and reconciliations may help partner lenders assess receivable quality, subject to consent and lender controls.
* Most QR and Soundbox merchants are not exporters. The strategic fit is the payment capability and financial services distribution, not an existing exporter base.

## Pilot plan

**Duration:** 45 days<br>
**Cohort:** 25 goods exporters in Bengaluru and Tiruppur<br>
**Corridors:** United States and United Arab Emirates receipts into India<br>
**Banking partner:** one AD Category I bank

| Period | Activity |
| --- | --- |
| Days 1 to 15 | Replay historical cases without moving money. Measure extraction quality, match quality, exception causes and reviewer effort. |
| Days 16 to 45 | Process live eligible cases through the agreed partner route. Capture bank feedback and rework reasons. |

### Pilot success measure

**North Star:** first pass acceptance, measured as the share of submitted receipt closure packs accepted by the bank without rework.

* **Prove:** at least 80 percent first pass acceptance across a minimum of 200 receipts.
* **Kill or redesign:** below 60 percent first pass acceptance across that same minimum sample.
* **Explain the result:** report the denominator, bank, corridor, document type, value band, exception reason and bank response time alongside the headline rate.

Also measure document extraction accuracy, suggested match acceptance, median review time, unresolved balance rate, pack preparation time and exporter effort. A small sample should be treated as directional evidence, not proof of broad performance.

## Team and pilot resources

| Role or resource | Pilot estimate |
| --- | --- |
| AI engineers | 2 |
| Backend engineers | 2 |
| Product designer and frontend engineer | 1 |
| Compliance lead | Part time |
| Pilot budget | ₹35 lakh, mostly salaries |
| Paytm access | PPSL cross border sandbox, consented merchant KYC, settlement reports and lending partner introductions |
| External partners | One AD Category I bank, a FEMA experienced CA firm and 25 exporters |

## Delivery roadmap

1. **Validate the route:** obtain written scope guidance from PPSL, the AD bank and FEMA counsel. Agree the account flow, transaction limits, data exchange and bank submission process.
2. **Build the evidence workflow:** implement consent, document intake, extraction, manual review, matching, rule evaluation and exportable case packs.
3. **Replay historical cases:** test with consented, redacted or otherwise approved documents. Calibrate the match thresholds and record failure categories.
4. **Run a controlled live pilot:** enable only the approved corridor and transaction type. Reconcile every case against partner settlement and bank feedback.
5. **Assess expansion:** proceed only if first pass acceptance, exporter effort, operational cost and partner economics meet agreed thresholds.

## Reference material

* [RBI Foreign Exchange Management Export and Import of Goods and Services Regulations, 2026](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13277)
* [RBI Master Direction on Regulation of Payment Aggregators](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12896)
* [Paytm Q2 FY27 results](https://paytm.com/blog/investor-relations/paytm-q2-fy27-results-pat-225-crore-ebitda-rises-90-to-270-crore/)
* [MSME export market context](https://ibef.org/industry/msme-presentation)

## Repository status

The sandbox application is in `app/`, `components/` and `lib/`. The pilot architecture above describes the downstream bank integration and production controls.

## License

See [LICENSE](LICENSE).
