import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { inr, usd } from "@/lib/nikaas";
import { PilotError } from "@/lib/pilot/cases";
import { mockCheckout, simulateCheckout } from "@/lib/mock/service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mock international checkout | Paytm Nikaas", robots: { index: false, follow: false }, referrer: "no-referrer" };

async function pay(id: string, installment: number) {
  "use server";
  try {
    await simulateCheckout(id, installment);
  } catch (error) {
    if (error instanceof PilotError) redirect(`/mock/checkout/${id}?unavailable=1`);
    throw error;
  }
  redirect(`/mock/checkout/${id}`);
}

export default async function MockBuyerPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ unavailable?: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { order, settlements, next } = await mockCheckout(id).catch((error) => {
    if (error instanceof PilotError && error.status === 404) notFound();
    throw error;
  });
  const unavailable = (await searchParams).unavailable === "1";
  return <main className="page-shell">
    <section className="workspace buyer-card">
      <p>Hackathon simulation</p>
      <h1>International buyer checkout</h1>
      <p>Invoice total {usd(order.invoice_cents / 100)} · Locked rate {inr(order.fx_rate)} per USD</p>
      {settlements.map((event) => <p key={event.installment}>{usd(event.txnAmountUSD)} paid · {inr(event.settledAmountINR)} credited to mock InCA</p>)}
      {unavailable ? <p role="alert">This case is locked or checkout is unavailable.</p> : next ?
        <form action={pay.bind(null, id, next.installment)}>
          <button className="primary-button" type="submit">Simulate payment of {usd(next.txnAmountUSD)}</button>
        </form> : <p>All installments paid.</p>}
    </section>
  </main>;
}
