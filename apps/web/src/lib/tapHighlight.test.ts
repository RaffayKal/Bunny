import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../styles.css"), "utf8");

describe("tap and focus highlighting", () => {
  it("removes tap, click, focus, and active highlights", () => {
    expect(css).toContain("-webkit-tap-highlight-color: transparent");
    expect(css).toContain("outline: none");
    expect(css).not.toContain("outline: 2px solid var(--gold)");
    expect(css).not.toContain("outline: 2px solid var(--pink)");
    expect(css).toContain("border-color: var(--pink)");
    expect(css).toContain("linear-gradient(var(--pink), var(--pink)) border-box");
    expect(css).not.toContain("box-shadow: 0 0 0 4px rgba(212, 175, 55, 0.16)");
    expect(css).toContain("-webkit-touch-callout: none");
    expect(css).toContain("user-select: none");
    expect(css).not.toMatch(/ring-blue|outline-blue|#3b82f6/);
  });
});
