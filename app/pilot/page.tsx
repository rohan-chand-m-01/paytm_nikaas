import Link from "next/link";
import { currentMember } from "@/lib/pilot/auth";
import { listCases } from "@/lib/pilot/cases";
import { pilotEnabled } from "@/lib/pilot/db";
import { usd } from "@/lib/nikaas";
import { PilotForm } from "@/components/pilot-forms";
import { create, login, logout } from "./actions";

export const dynamic = "force-dynamic";

export default async function PilotPage() {
  const member = await currentMember();
  if (!member) return <section className="workspace pilot-panel pilot-login">
    <h1>Paytm Nikaas pilot</h1>
    {pilotEnabled() ? <PilotForm action={login} label="Sign in">
      <label>Pilot access key<input name="key" type="password" autoComplete="off" minLength={64} maxLength={64} required /></label>
    </PilotForm> : <p>Pilot access opens when a database and member accounts are configured.</p>}
  </section>;

  const cases = await listCases(member);
  return <>
    <div className="pilot-header">
      <div><h1>Export cases</h1><p>{member.label} · {member.role}</p></div>
      <form action={logout}><button className="text-button">Sign out</button></form>
    </div>
    {member.role === "exporter" && <details className="workspace pilot-panel">
      <summary>New export case</summary>
      <PilotForm action={create} label="Create case">
        <label>Exporter legal name<input name="exporter" maxLength={120} required /></label>
        <label>Buyer legal name<input name="buyer" maxLength={120} required /></label>
        <label>Buyer country<select name="corridor"><option value="US">United States</option><option value="UAE">United Arab Emirates</option></select></label>
        <label>Invoice reference<input name="invoiceRef" maxLength={80} required /></label>
        <label>Invoice amount (USD)<input name="invoiceUsd" type="number" min="0.01" step="0.01" required /></label>
        <label>Agreed realisation due date<input name="dueOn" type="date" required /></label>
        <label className="pilot-wide">Goods or services<input name="description" maxLength={240} required /></label>
        <label className="pilot-wide pilot-check"><input name="consent" type="checkbox" required /> I am authorised to share this evidence for reconciliation and AD bank review in this pilot.</label>
      </PilotForm>
    </details>}
    <section className="workspace pilot-panel">
      <h2>Case list</h2>
      {cases.length ? <ul className="pilot-list">{cases.map(({ id, intake, state }) => <li key={id}>
        <Link href={`/pilot/${id}`}><strong>{intake.invoiceRef}</strong> · {intake.exporter}</Link>
        <span>{usd(intake.invoiceUsd)} · {state}</span>
      </li>)}</ul> : <p>No export cases yet.</p>}
    </section>
  </>;
}
