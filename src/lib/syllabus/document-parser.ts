import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { GoogleGenAI } from "@google/genai";

export type SupportedSourceType = "pdf" | "docx" | "txt" | "paste";

export interface ParsedDocumentResult {
  text: string;
  sourceType: SupportedSourceType;
  extractionMethod: "plain_text" | "mammoth_docx" | "unpdf" | "gemini_ocr";
  confidenceWarning: string | null;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export function detectSourceType(filename: string, mimeType: string): SupportedSourceType | null {
  const lowerName = filename.toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (lowerName.endsWith(".pdf") || lowerMime === "application/pdf") {
    return "pdf";
  }
  if (
    lowerName.endsWith(".docx") ||
    lowerMime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (
    lowerName.endsWith(".txt") ||
    lowerName.endsWith(".md") ||
    lowerMime.startsWith("text/plain") ||
    lowerMime === "text/markdown"
  ) {
    return "txt";
  }
  return null;
}

async function extractScannedPdfWithGemini(buffer: Buffer): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATION_API_KEY;
  if (!apiKey) return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    const base64 = buffer.toString("base64");
    const model = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
    const interaction = await ai.interactions.create({
      model,
      input: [
        { type: "document", mime_type: "application/pdf", data: base64 },
        {
          type: "text",
          text: "Transcribe only the course outline, course code, module headings, topics, subtopics, and learning objectives visible in this syllabus PDF. Do not invent topics that are not visible. Return clean plain text.",
        },
      ],
      store: false,
    });

    const stepText = interaction.steps
      ?.filter((step) => step.type === "model_output")
      .flatMap((step) => step.content ?? [])
      .map((part) => (part.type === "text" && "text" in part ? String(part.text ?? "") : ""))
      .join("\n")
      .trim();
    return stepText || null;
  } catch (err) {
    console.warn("[SyllabusOCR] Gemini PDF OCR fallback failed:", err);
    return null;
  }
}

export async function parseUploadedSyllabusFile(params: {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}): Promise<ParsedDocumentResult> {
  if (params.buffer.byteLength === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (params.buffer.byteLength > MAX_FILE_BYTES) {
    throw new Error("Uploaded file exceeds the 5 MB limit.");
  }

  const sourceType = detectSourceType(params.filename, params.mimeType);
  if (!sourceType || sourceType === "paste") {
    throw new Error("Unsupported file format. Please upload a PDF, DOCX, TXT, or MD file.");
  }

  if (sourceType === "txt") {
    const text = params.buffer.toString("utf-8").replace(/\u0000/g, "").trim();
    return {
      text,
      sourceType: "txt",
      extractionMethod: "plain_text",
      confidenceWarning:
        text.length < 40
          ? "The uploaded text file is very short. Please verify that all syllabus topics were included."
          : null,
    };
  }

  if (sourceType === "docx") {
    const res = await mammoth.extractRawText({ buffer: params.buffer });
    const text = (res.value || "").trim();
    return {
      text,
      sourceType: "docx",
      extractionMethod: "mammoth_docx",
      confidenceWarning:
        text.length < 40
          ? "Very little text was extracted from this DOCX file. Check whether the outline is inside images or embedded objects."
          : null,
    };
  }

  // Digital PDF first via unpdf
  let pdfText = "";
  try {
    const pdf = await getDocumentProxy(new Uint8Array(params.buffer));
    const extracted = await extractText(pdf, { mergePages: true });
    pdfText = Array.isArray(extracted.text)
      ? extracted.text.join("\n").trim()
      : String(extracted.text ?? "").trim();
  } catch (err) {
    console.warn("[SyllabusPDF] unpdf extraction error:", err);
  }

  if (pdfText.length >= 80 || params.buffer.byteLength <= 5120) {
    return {
      text: pdfText,
      sourceType: "pdf",
      extractionMethod: "unpdf",
      confidenceWarning:
        pdfText.length < 80
          ? "Only minimal text was found in this PDF. Review extracted topics carefully."
          : null,
    };
  }

  // Likely scanned PDF -> attempt Gemini multimodal OCR
  const ocrText = await extractScannedPdfWithGemini(params.buffer);
  if (ocrText && ocrText.length >= 40) {
    return {
      text: ocrText,
      sourceType: "pdf",
      extractionMethod: "gemini_ocr",
      confidenceWarning:
        "This PDF appeared to be scanned, so topics were extracted with OCR. Please verify every topic before approving.",
    };
  }

  return {
    text: pdfText,
    sourceType: "pdf",
    extractionMethod: "unpdf",
    confidenceWarning:
      "This PDF appears scanned or image-based and could not be read reliably. Paste the course outline text below or review manually.",
  };
}
