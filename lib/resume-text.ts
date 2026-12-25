import { extractText, getDocumentProxy } from "unpdf";

const MAX_PAGES = 100;
const MAX_TEXT_LENGTH = 200_000;

export async function extractResumeText(data: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(data);
  try {
    if (pdf.numPages < 1 || pdf.numPages > MAX_PAGES) throw new RangeError("invalid_resume_pages");
    const result = await extractText(pdf, { mergePages: true });
    const text = result.text.trim();
    if (text.length < 50 || text.length > MAX_TEXT_LENGTH) throw new RangeError("invalid_resume_text");
    return text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
