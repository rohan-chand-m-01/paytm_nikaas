import Link from "next/link";
import { runMockAction } from "@/app/pilot/mock-actions";
import { PilotForm } from "./pilot-forms";
import { inr, usd } from "@/lib/nikaas";
import type { MockOrder, Settlement, Acknowledgement } from "@/lib/mock/contracts";

export function MockRails({ caseId, order, settlements, receipts, canCreate, canSubmit }: {
  caseId: string; order?: MockOrder; settlements: Settlement[]; receipts: Acknowledgement[];
  canCreate: boolean; canSubmit: boolean;
}) {
  return <section className="workspace pilot-panel">
    <h2>Mock payment and bank rails</h2>
    {canCreate && !order && <PilotForm action={runMockAction.bind(null, caseId, "checkout")} label="Create mock checkout">
      <label>Chaos toggle<select name="chaos">
        <option value="none">Full payment</option>
        <option value="partial">Partial payment</option>
        <option value="swift">SWIFT fee ($15–$35)</option>
        <option value="partial-swift">Partial payment and SWIFT fee</option>
      </select></label>
    </PilotForm>}
    {order && <p><Link href={`/mock/checkout/${order.id}`} target="_blank" rel="noreferrer">Open mock buyer checkout</Link> · {usd(order.invoice_cents / 100)} at {inr(order.fx_rate)} per USD</p>}
    {settlements.map((event) => <p key={event.installment}>
      {usd(event.txnAmountUSD)} paid · {usd(event.swiftFeeDeductedUSD)} fee · {inr(event.settledAmountINR)} mock InCA credit · {event.utrNumber}
    </p>)}
    {canSubmit && <PilotForm action={runMockAction.bind(null, caseId, "ad-bank")} label="Submit pack to mock AD bank" />}
    {receipts.map((receipt) => {
      const url = `/api/mock/ad-bank?caseId=${caseId}&packDigest=${receipt.packDigest}`;
      return <div key={receipt.packDigest}>
        <p><strong>{receipt.edpmsStatus === "CLOSED" ? "Mock closure recorded" : "Mock exception flagged"}</strong> · IRM {receipt.irmNumber} · {inr(receipt.realizedInr)}</p>
        {receipt.exceptionReasons.length > 0 && <ul>{receipt.exceptionReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
        <p className="pilot-links"><a href={url + "&format=pdf"}>Download mock e-FIRA PDF</a>
          <a href={url + "&format=json"}>Download acknowledgement JSON</a></p>
      </div>;
    })}
  </section>;
}
