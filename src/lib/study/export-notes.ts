import type { OfflineChatMessage, OfflineChatSession } from "@/utils/demo-storage";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeFilename(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return cleaned || "passam-study-notes";
}

/**
 * Formats an entire Study Hub chat session into clean, readable Markdown study notes.
 */
export function formatSessionAsMarkdown(
  session: OfflineChatSession,
  courseLabel?: string
): string {
  const dateStr = new Date(session.updatedAt || session.createdAt || Date.now()).toLocaleDateString(
    "en-NG",
    { year: "numeric", month: "long", day: "numeric" }
  );

  const lines: string[] = [
    `# ${session.title || "PassAm Study Notes"}`,
    "",
    courseLabel
      ? `*Course:* ${courseLabel}  |  *Saved:* ${dateStr}`
      : `*Saved:* ${dateStr}`,
    "",
    "---",
    "",
  ];

  for (const msg of session.messages) {
    const heading = msg.role === "user" ? "### Student Question" : "### PassAm Tutor Notes";
    lines.push(heading, "", msg.content.trim(), "", "---", "");
  }

  return lines.join("\n").trim() + "\n";
}

export function formatSingleMessageAsText(message: OfflineChatMessage): string {
  return message.content.trim();
}

export function triggerMarkdownDownload(session: OfflineChatSession, courseLabel?: string): void {
  const md = formatSessionAsMarkdown(session, courseLabel);
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeFilename(session.title)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates a self-contained, XSS-escaped printable HTML note file (ready for Print → Save as PDF)
 * without using window.open or raw unescaped HTML injection.
 */
export function triggerPrintableNotesExport(
  session: OfflineChatSession,
  courseLabel?: string
): void {
  const dateStr = new Date(session.updatedAt || session.createdAt || Date.now()).toLocaleDateString(
    "en-NG",
    { year: "numeric", month: "long", day: "numeric" }
  );

  const blocks = session.messages
    .map((m) => {
      const label = m.role === "user" ? "Student Question" : "PassAm Tutor Notes";
      const cls = m.role === "user" ? "block-user" : "block-tutor";
      const safeBody = escapeHtml(m.content).replace(/\n/g, "<br/>");
      return `<section class="note-block ${cls}"><h3>${label}</h3><div class="body">${safeBody}</div></section>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(session.title || "PassAm Study Notes")}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 780px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.65; }
  header { border-bottom: 2px solid #e2e8f0; padding-bottom: 1rem; margin-bottom: 1.5rem; }
  h1 { margin: 0 0 0.25rem; font-size: 1.75rem; }
  .meta { color: #475569; font-size: 0.875rem; margin: 0; }
  .note-block { padding: 1rem 1.25rem; border-radius: 0.75rem; margin-bottom: 1rem; border: 1px solid #e2e8f0; break-inside: avoid; }
  .block-user { background: #f8fafc; }
  .block-tutor { background: #ffffff; }
  h3 { margin: 0 0 0.5rem; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; }
  .body { font-size: 0.95rem; white-space: pre-wrap; word-wrap: break-word; }
  .print-bar { margin-bottom: 1.5rem; display: flex; gap: 0.75rem; align-items: center; }
  @media print { .print-bar { display: none; } body { margin: 0.5rem auto; } }
</style>
</head>
<body>
  <div class="print-bar">
    <button onclick="window.print()" style="padding:0.5rem 1rem;background:#0f172a;color:#fff;border:none;border-radius:0.5rem;font-weight:600;cursor:pointer;">Print / Save as PDF</button>
    <span style="font-size:0.8rem;color:#64748b;">PassAm Study Notes</span>
  </div>
  <header>
    <h1>${escapeHtml(session.title || "PassAm Study Notes")}</h1>
    <p class="meta">${courseLabel ? `${escapeHtml(courseLabel)} · ` : ""}Saved ${escapeHtml(dateStr)}</p>
  </header>
  ${blocks}
</body>
</html>`;

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  iframe.src = url;
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      // Fallback download if iframe printing is blocked
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeFilename(session.title)}-printable.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      window.setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(url);
      }, 2000);
    }
  };
  document.body.appendChild(iframe);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function shareSessionNotes(
  session: OfflineChatSession,
  courseLabel?: string
): Promise<"shared" | "copied" | "failed"> {
  const md = formatSessionAsMarkdown(session, courseLabel);
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: session.title || "PassAm Study Notes",
        text: md.slice(0, 4000),
      });
      return "shared";
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return "failed";
    }
  }
  const copied = await copyTextToClipboard(md);
  return copied ? "copied" : "failed";
}
