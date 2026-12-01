import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { Page } from "../shared/types.ts";
import { InputError } from "./storage.ts";

const maxPages = 300;
const maxCharacters = 3_000_000;

export async function readPages(bytes: Buffer, pdf: boolean): Promise<Page[]> {
  if (!bytes.length) throw new InputError(400, "The file is empty.");
  if (!pdf) {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new InputError(422, "Save the text file as UTF-8 or upload a PDF.");
    }
    if (text.includes("\0") || text.length > maxCharacters)
      throw new InputError(422, "This text file is too large or contains binary data.");
    const sections = text.replace(/\r\n?/g, "\n").split("\f");
    if (sections.length > maxPages)
      throw new InputError(422, "Split this document into files of 300 pages or fewer.");
    return sections.map((t, i) => ({ page: i + 1, text: t.trim() }));
  }
  if (!bytes.subarray(0, 1024).includes(Buffer.from("%PDF-")))
    throw new InputError(422, "This file does not contain a PDF header.");
  const task = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    useWorkerFetch: false,
    disableFontFace: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > maxPages)
      throw new InputError(422, "Split this PDF into files of 300 pages or fewer.");
    const pages: Page[] = [];
    let total = 0;
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let line = "";
      let y: number | null = null;
      let right: number | null = null;
      const hasBodyText = content.items.some(
        (i) =>
          "str" in i &&
          i.str.trim().length > 3 &&
          Math.abs(i.transform[0]) > Math.abs(i.transform[1]),
      );
      for (const item of content.items) {
        if (!("str" in item)) continue;
        // Some slide PDFs place isolated, angled watermark letters behind ordinary text.
        if (
          hasBodyText &&
          item.str.trim().length <= 2 &&
          Math.abs(item.transform[1]) > Math.abs(item.transform[0]) * 0.45 &&
          page.rotate === 0
        )
          continue;
        const nextY = item.transform[5];
        if (y !== null && Math.abs(nextY - y) > Math.max(3, Math.abs(item.height) * 0.55) && line) {
          lines.push(line.trim());
          line = "";
          right = null;
        }
        const gap = right === null ? 0 : item.transform[4] - right;
        const wordGap = item.dir === "rtl" || gap > Math.max(0.8, Math.abs(item.height) * 0.12);
        line +=
          (line && wordGap && !line.endsWith(" ") && !item.str.startsWith(" ") ? " " : "") +
          item.str;
        y = nextY;
        right = item.transform[4] + item.width;
        if (item.hasEOL) {
          lines.push(line.trim());
          line = "";
          y = null;
          right = null;
        }
      }
      if (line.trim()) lines.push(line.trim());
      const text = lines.filter(Boolean).join("\n").trim();
      total += text.length;
      if (total > maxCharacters)
        throw new InputError(
          422,
          "The extracted text is too large. Split the PDF into smaller files.",
        );
      pages.push({ page: number, text });
      page.cleanup();
    }
    return pages;
  } catch (error) {
    if (error instanceof InputError) throw error;
    if (error instanceof Error && error.name === "PasswordException")
      throw new InputError(422, "Upload an unlocked copy of this PDF.");
    throw new InputError(
      422,
      "The PDF could not be read. Try exporting it again or use a UTF-8 text file.",
    );
  } finally {
    await task.destroy();
  }
}
