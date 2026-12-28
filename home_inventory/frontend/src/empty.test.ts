import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Empty } from "./components/ui";

const html = (goose?: boolean) => renderToStaticMarkup(createElement(Empty, { goose, children: "Nothing to do" }));

describe("empty state", () => {
  it("shows the goose only where asked, with no words of his own", () => {
    expect(html(true)).toMatch(/<img[^>]*class="empty-goose"[^>]*alt=""/);
    expect(html(true)).toContain("Nothing to do");
    expect(html()).not.toContain("<img");
  });
});
