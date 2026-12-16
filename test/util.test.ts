import { describe, expect, it } from "vitest";
import { truncateLines } from "../src/util.js";

describe("truncateLines", () => {
  it("max 줄까지는 그대로, 끝 줄바꿈 하나는 줄로 세지 않는다", () => {
    expect(truncateLines("a\nb\n", 2, "h")).toBe("a\nb");
    expect(truncateLines("a\r\nb\r\n", 2, "h")).toBe("a\nb"); // Windows 줄바꿈도
    expect(truncateLines("a\nb", 2, "h")).toBe("a\nb");
    expect(truncateLines("a\n\n", 5, "h")).toBe("a\n"); // 빈 줄은 하나만 뺀다
    expect(truncateLines("", 1, "h")).toBe("");
  });

  it("넘으면 자르고 몇 줄 더 있는지와 좁히는 방법을 붙인다", () => {
    expect(truncateLines("1\n2\n3\n4\n", 3, "narrow it")).toBe("1\n2\n3\n... (1 more lines; narrow it)");
    expect(truncateLines("1\n2\n3\n4\n5", 2, "x")).toBe("1\n2\n... (3 more lines; x)");
  });
});
