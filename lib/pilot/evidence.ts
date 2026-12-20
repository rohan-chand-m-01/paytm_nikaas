import { getDocumentProxy, extractText } from "unpdf";
import { PilotError, type SourcePage } from "./cases";

export const maxPdfBytes = 8 * 1024 * 1024;

export async function readPdf(source: Uint8Array): Promise<SourcePage[]> {
  if (source.length > maxPdfBytes || new TextDecoder().decode(source.subarray(0, 5)) !== "%PDF-") {
    throw new PilotError("Choose a PDF no larger than 8 MB.");
  }

  const pdf = await getDocumentProxy(source.slice()).catch(() => {
    throw new PilotError("The PDF could not be opened. Use an unlocked, valid PDF.");
  });
  try {
    if (pdf.numPages < 1 || pdf.numPages > 50) throw new PilotError("The PDF must contain 1 to 50 pages.");
    const { text } = await extractText(pdf);
    return text.map((value, index) => ({ page: index + 1, text: value.trim().slice(0, 4000) }));
  } finally {
    await pdf.loadingTask.destroy();
  }
}
