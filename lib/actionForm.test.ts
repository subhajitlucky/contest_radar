import { describe, expect, it } from "vitest";
import { escapeHtml, renderActionForm } from "./actionForm";

describe("escapeHtml", () => {
  it("escapes HTML metacharacters", () => {
    expect(escapeHtml(`"><script>alert('x&y')</script>`)).toBe(
      "&quot;&gt;&lt;script&gt;alert(&#39;x&amp;y&#39;)&lt;/script&gt;",
    );
  });
});

describe("renderActionForm", () => {
  it("renders an auto-escaped POST form", () => {
    const html = renderActionForm({
      title: "Confirm alerts",
      message: "Confirm your subscription.",
      action: "/api/alerts/confirm",
      token: `abc"><script>alert(1)</script>`,
      buttonLabel: "Confirm",
    });

    expect(html).toContain('method="post"');
    expect(html).toContain('action="/api/alerts/confirm"');
    expect(html).toContain('type="submit"');
    expect(html).toContain(
      'value="abc&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"',
    );
    expect(html).not.toContain("<script>");
  });
});
