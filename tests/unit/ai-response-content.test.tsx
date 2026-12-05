import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AIResponseContent } from "@/components/ai-response-content";

describe("AI response content", () => {
  it("renders readable headings, emphasis, lists, and fenced code", () => {
    const markup = renderToStaticMarkup(
      createElement(AIResponseContent, {
        content: [
          "## Key idea",
          "This is **important** and `ready()`.",
          "",
          "- First step",
          "- Second step",
          "",
          "```js",
          "const answer = 42;",
          "```",
        ].join("\n"),
      })
    );

    expect(markup).toContain("<h2>Key idea</h2>");
    expect(markup).toContain("<strong>important</strong>");
    expect(markup).toContain('<code class="ai-inline-code">ready()</code>');
    expect(markup).toContain("<ul>");
    expect(markup).toContain("<li>Second step</li>");
    expect(markup).toContain('<code class="language-js">');
    expect(markup).toContain("const answer = 42;");
  });

  it("typesets escaped TeX and repairs compact table rows and HTML line breaks", () => {
    const markup = renderToStaticMarkup(
      createElement(AIResponseContent, {
        content: [
          "If \\(f(x)=2x+1\\) and \\(g(x)=x^2\\), find \\((f\\circ g)(x)\\).",
          "Before<br>After",
          "",
          "| # | Topic | Notes | |---|---|---| | **1** | Functions | Rule: \\(f(g(x))\\) <br>• Apply the inside function first | | **2** | Quadratics | \\(ax^2+bx+c=0\\) |",
        ].join("\n"),
      })
    );

    expect(markup).toContain('class="katex"');
    expect(markup).toContain("<table>");
    expect(markup).toContain("<th>#</th>");
    expect(markup).toContain("<td><strong>1</strong></td>");
    expect(markup).toMatch(/ai-response-table-wrap[\s\S]*class="katex"/);
    expect(markup).toContain("Apply the inside function first");
    expect(markup).toContain("<br/>");
    expect(markup).not.toContain("\\(");
  });

  it("keeps streamed partial Markdown and untrusted HTML as plain text", () => {
    const markup = renderToStaticMarkup(
      createElement(AIResponseContent, {
        content: "A still-open **bold marker and <script>alert(1)</script>",
        isStreaming: true,
      })
    );

    expect(markup).toContain("ai-response-streaming");
    expect(markup).toContain("**bold marker");
    expect(markup).toContain("&lt;script&gt;");
    expect(markup).not.toContain("<script>");
  });
});
