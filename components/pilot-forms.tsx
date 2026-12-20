"use client";

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type State = { error?: string };

export function PilotForm({ action, label, children }: {
  action: (state: State, form: FormData) => Promise<State>;
  label: string;
  children?: ReactNode;
}) {
  const [state, submit, pending] = useActionState(action, {});
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    startTransition(() => submit(values));
  }
  return <form onSubmit={onSubmit} className="pilot-form">
    {children && <div className="pilot-fields">{children}</div>}
    {state.error && <p className="error-text" role="alert">{state.error}</p>}
    <button className="primary-button" type="submit" disabled={pending}>{pending ? "Saving…" : label}</button>
  </form>;
}

export function EvidenceUpload({ caseId, allowOcr, maxFileMiB }: { caseId: string; allowOcr: boolean; maxFileMiB: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    const file = body.get("file");
    if (file instanceof File && file.size > maxFileMiB * 1024 * 1024) {
      setError(`Choose a PDF no larger than ${maxFileMiB} MB.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/pilot/cases/${caseId}/evidence`, {
        method: "POST", body,
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null);
        throw new Error(failure?.error ?? "The upload was unsuccessful.");
      }
      form.reset();
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not upload the evidence.");
    } finally {
      setBusy(false);
    }
  }
  return <form onSubmit={upload} className="pilot-form">
    <div className="pilot-fields">
      <label>Document type<select name="kind" required>
        <option value="invoice">Commercial invoice</option><option value="remittance">MT103 or remittance advice</option>
        <option value="shipping">Shipping bill</option><option value="other">Other evidence</option>
      </select></label>
      <label>Source PDF (up to {maxFileMiB} MB)<input name="file" type="file" accept="application/pdf,.pdf" required /></label>
      {allowOcr && <label className="pilot-wide pilot-check"><input type="checkbox" name="ocr" /> I authorise Azure Document Intelligence to process this PDF if it contains scanned pages.</label>}
    </div>
    {error && <p className="error-text" role="alert">{error}</p>}
    <button className="primary-button" type="submit" disabled={busy}>{busy ? "Extracting PDF text…" : "Attach source PDF"}</button>
  </form>;
}
