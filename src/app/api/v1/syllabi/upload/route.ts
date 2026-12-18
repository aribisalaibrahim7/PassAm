import { NextResponse } from "next/server";
import { requireStudentOrDemo } from "@/lib/api/auth";
import { apiError } from "@/lib/api/errors";
import { parseUploadedSyllabusFile } from "@/lib/syllabus/document-parser";
import { extractSyllabusStructured } from "@/lib/syllabus/syllabus-extractor";

export async function POST(req: Request) {
  const auth = await requireStudentOrDemo(req);
  if (!auth.ok) return auth.response;

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return apiError(400, "VALIDATION_ERROR", "Expected multipart/form-data upload.");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return apiError(422, "VALIDATION_ERROR", "Please attach a PDF, DOCX, TXT, or MD file.");
  }

  const courseTitle = String(formData.get("course_title") ?? "").trim();
  const courseCode = String(formData.get("course_code") ?? "").trim();

  try {
    const arrayBuffer = await file.arrayBuffer();
    const parsedDoc = await parseUploadedSyllabusFile({
      buffer: Buffer.from(arrayBuffer),
      filename: file.name || "syllabus.txt",
      mimeType: file.type || "text/plain",
    });

    if (!parsedDoc.text || parsedDoc.text.trim().length < 10) {
      return apiError(
        422,
        "VALIDATION_ERROR",
        parsedDoc.confidenceWarning ||
          "Could not extract readable text from this file. Try pasting your syllabus text directly."
      );
    }

    const extracted = await extractSyllabusStructured({
      rawText: parsedDoc.text,
      courseTitle: courseTitle || file.name.replace(/\.[^.]+$/, ""),
      courseCode,
    });

    const warnings = [
      ...(parsedDoc.confidenceWarning ? [parsedDoc.confidenceWarning] : []),
      ...extracted.warnings,
    ];

    return NextResponse.json({
      sourceType: parsedDoc.sourceType,
      extractionMethod: parsedDoc.extractionMethod,
      originalFilename: file.name,
      rawText: parsedDoc.text,
      extracted: {
        ...extracted,
        warnings,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to extract syllabus document.";
    return apiError(422, "VALIDATION_ERROR", message);
  }
}
