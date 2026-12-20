import { caseDetails, PilotError } from "./cases";

export function closureRecord({ entry, documents, voiceConfirmation }: Awaited<ReturnType<typeof caseDetails>>) {
  if (!entry.review || entry.decision?.outcome !== "approve" || !["approved", "submitted", "accepted"].includes(entry.state)) {
    throw new PilotError("Checker approval is required for this pack.", 409);
  }
  return {
    version: 1,
    case_id: entry.id,
    intake: entry.intake,
    review: entry.review,
    voice_read_back: voiceConfirmation,
    checker_decision: entry.decision,
    documents: documents.map(({ id, kind, name, digest }) => ({ id, kind, name, sha256: digest })),
  };
}
