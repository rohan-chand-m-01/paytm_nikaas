import { currentMember, sameOrigin } from "@/lib/pilot/auth";
import { attachDocument, checkUpload, documentKind, documentSource, PilotError } from "@/lib/pilot/cases";
import { maxPdfBytes, readPdf } from "@/lib/pilot/evidence";
import { readWithOcr } from "@/lib/pilot/ocr";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const member = await currentMember();
  if (!member) return new Response(null, { status: 401 });
  const { id } = await params;
  try {
    await checkUpload(member, id);
    const length = Number(request.headers.get("content-length"));
    if (!Number.isSafeInteger(length) || length < 1) throw new PilotError("A sized multipart upload is required.", 411);
    if (length > maxPdfBytes + 16_384) throw new PilotError("Choose a PDF no larger than 8 MB.", 413);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    const kind = documentKind.safeParse(form?.get("kind"));
    if (!(file instanceof File) || !kind.success || file.size > maxPdfBytes) {
      throw new PilotError("Select an evidence type and a PDF no larger than 8 MB.");
    }
    const name = file.name.replace(/[\x00-\x1F\x7F/\\]/g, "_").slice(0, 190) || "evidence.pdf";
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pages = await readPdf(bytes);
    if (form?.get("ocr") === "on" && pages.some((page) => !page.text)) {
      const recognized = await readWithOcr(bytes);
      pages = pages.map((page) => page.text ? page : recognized.get(page.page) ?? page);
    }
    const document = await attachDocument(member, id, kind.data, name, bytes, pages);
    return Response.json({ document }, { status: 201 });
  } catch (error) {
    if (error instanceof PilotError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "The evidence upload could not be processed." }, { status: 500 });
  }
}

export async function GET(request: Request, { params }: Context) {
  const member = await currentMember();
  if (!member) return new Response(null, { status: 401 });
  const { id } = await params;
  try {
    const { name, source } = await documentSource(member, id, new URL(request.url).searchParams.get("document") ?? "");
    return new Response(new Uint8Array(source), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="evidence.pdf"; filename*=UTF-8''${encodeURIComponent(name).replace(/'/g, "%27")}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof PilotError) return new Response(error.message, { status: error.status });
    throw error;
  }
}
