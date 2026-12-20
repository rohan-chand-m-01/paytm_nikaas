"use server";

import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";
import { currentMember } from "@/lib/pilot/auth";
import { PilotError } from "@/lib/pilot/cases";
import { chaosSchema } from "@/lib/mock/contracts";
import { createMockOrder, submitMockPack } from "@/lib/mock/service";

export async function runMockAction(caseId: string, action: "checkout" | "ad-bank", _: { error?: string }, form: FormData) {
  const member = await currentMember();
  if (!member) return { error: "Sign in again to update the case." };
  if (!z.uuid().safeParse(caseId).success) return { error: "Case unavailable." };
  try {
    if (action === "checkout") {
      await createMockOrder(member, caseId, chaosSchema.parse(form.get("chaos")));
    } else if (action === "ad-bank") {
      await submitMockPack(member, caseId);
    } else {
      return { error: "Choose a valid mock action." };
    }
  } catch (error) {
    if (error instanceof PilotError) return { error: error.message };
    if (error instanceof ZodError) return { error: "The mock service could not validate the submitted data." };
    throw error;
  }
  revalidatePath(`/pilot/${caseId}`);
  return {};
}
