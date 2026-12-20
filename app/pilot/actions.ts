"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentMember, signInPilot, signOutPilot } from "@/lib/pilot/auth";
import { bankInput, createCase, decideReview, decisionInput, identifier, intakeInput, PilotError, recordBankStatus, reviewInput, submitReview } from "@/lib/pilot/cases";
import { requestWhatsAppReview } from "@/lib/pilot/whatsapp";
import { requestPilotVoice } from "@/lib/pilot/bolna";

type State = { error?: string };

export async function login(_: State, form: FormData): Promise<State> {
  if (!await signInPilot(String(form.get("key") ?? "").trim())) return { error: "The access key is invalid or inactive." };
  redirect("/pilot");
}

export async function logout() {
  await signOutPilot();
  redirect("/pilot");
}

export async function create(_: State, form: FormData): Promise<State> {
  const member = await currentMember();
  if (!member) return { error: "Sign in to create a case." };
  const parsed = intakeInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  let id: string;
  try { id = await createCase(member, parsed.data); }
  catch (error) { if (error instanceof PilotError) return { error: error.message }; throw error; }
  redirect(`/pilot/${id}`);
}

export async function progress(id: string, action: "submit" | "decision" | "bank" | "whatsapp" | "voice", _: State, form: FormData): Promise<State> {
  const member = await currentMember();
  if (!member) return { error: "Sign in again to update the case." };
  if (!identifier.safeParse(id).success) return { error: "Case unavailable." };
  const fields = Object.fromEntries(form);
  try {
    if (action === "submit") {
      const payload = reviewInput.safeParse({ ...fields, anchor: { documentId: fields.documentId, page: fields.page } });
      if (!payload.success) return { error: `Check ${payload.error.issues[0].path.join(" / ")} and try again.` };
      await submitReview(member, id, payload.data);
    } else if (action === "decision") {
      const payload = decisionInput.safeParse(fields);
      if (!payload.success) return { error: "Choose a review outcome and enter a note." };
      await decideReview(member, id, payload.data);
    } else if (action === "bank") {
      const payload = bankInput.safeParse(fields);
      if (!payload.success) return { error: "Enter the bank reference, response and note." };
      await recordBankStatus(member, id, payload.data);
    } else if (action === "whatsapp") {
      const checker = identifier.safeParse(fields.checkerId);
      if (!checker.success) return { error: "Choose a checker." };
      await requestWhatsAppReview(member, id, checker.data);
    } else if (action === "voice") {
      await requestPilotVoice(member, id, String(fields.language ?? ""));
    } else {
      return { error: "Choose a valid case action." };
    }
  } catch (error) {
    if (error instanceof PilotError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/pilot/${id}`);
  revalidatePath("/pilot");
  return {};
}
