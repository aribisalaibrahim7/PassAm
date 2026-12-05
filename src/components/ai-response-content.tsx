import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

const markdownComponents: Components = {
  table: ({ children }) => (
    <div className="ai-response-table-wrap">
      <table>{children}</table>
    </div>
  ),
  pre: ({ children }) => <pre>{children}</pre>,
  code: ({ className, children }) => (
    <code className={className ?? "ai-inline-code"}>{children}</code>
  ),
};

function normalizeLatex(expression: string) {
  return expression
    .replace(/\\log\*\{([^}]+)\}/g, "\\log_{$1}")
    .replace(/\\log\*([A-Za-z0-9])/g, "\\log_{$1}");
}

function normalizeMarkdownText(content: string) {
  const inlineCode: string[] = [];
  let normalized = content.replace(/(`+)([^\n]*?)\1/g, (code) => {
    const marker = `\uE000${inlineCode.length}\uE001`;
    inlineCode.push(code);
    return marker;
  });

  normalized = normalized
    .replace(/\\\[([\s\S]+?)\\\]/g, (_match, expression: string) => `$$\n${normalizeLatex(expression)}\n$$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_match, expression: string) => `$${normalizeLatex(expression)}$`);

  const rows = normalized.split("\n").flatMap((line) => {
    if (/\|\s*:?-{3,}/.test(line)) {
      return line.replace(/\|\s+\|/g, "|\n|").split("\n");
    }
    return [line];
  });

  normalized = rows
    .map((row) => {
      const isTableRow = /^\s*\|.*\|\s*$/.test(row);
      return row.replace(/<br\s*\/?>/gi, isTableRow ? " · " : "  \n");
    })
    .join("\n")
    .replace(/^(\s*)•\s+/gm, "$1- ");

  return normalized.replace(/\uE000(\d+)\uE001/g, (_match, index: string) => inlineCode[Number(index)]);
}

function normalizeResponseMarkdown(content: string) {
  return content
    .replace(/\r\n?/g, "\n")
    .split(/(```[\s\S]*?```|```[\s\S]*$)/g)
    .map((segment) => (segment.startsWith("```") ? segment : normalizeMarkdownText(segment)))
    .join("");
}

export function AIResponseContent({
  content,
  isStreaming = false,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  return (
    <div
      className={`ai-response-content${isStreaming ? " ai-response-streaming" : ""}`}
      aria-live="off"
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: "ignore", throwOnError: false, trust: false }]]}
        components={markdownComponents}
      >
        {normalizeResponseMarkdown(content)}
      </ReactMarkdown>
    </div>
  );
}
