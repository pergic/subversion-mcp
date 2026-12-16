import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveRoot } from "../src/root.js";

const tmp = () => realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "svnmcp-root-")));

describe("작업 폴더 정하기", () => {
  it("아무것도 주지 않으면 서버를 띄운 폴더 (클라이언트가 프로젝트 폴더에서 띄운다)", () => {
    const d = tmp();
    expect(resolveRoot([], {}, d)).toBe(d);
  });

  it("--root가 SVN_MCP_ROOT보다, SVN_MCP_ROOT가 cwd보다 먼저다", () => {
    const [a, b, c] = [tmp(), tmp(), tmp()];
    expect(resolveRoot(["--root", a], { SVN_MCP_ROOT: b }, c)).toBe(a);
    expect(resolveRoot([], { SVN_MCP_ROOT: b }, c)).toBe(b);
    expect(resolveRoot([], { SVN_MCP_ROOT: "  " }, c)).toBe(c); // 빈 값은 없는 것으로
  });

  it("상대 경로는 cwd 기준으로 푼다", () => {
    const d = tmp();
    const sub = path.join(d, "wc");
    mkdirSync(sub);
    expect(resolveRoot(["--root", "wc"], {}, d)).toBe(sub);
  });

  it("없는 폴더, 파일, 값 없는 --root, 파일시스템 루트는 거부한다", () => {
    const d = tmp();
    writeFileSync(path.join(d, "f.txt"), "x");
    expect(() => resolveRoot(["--root", path.join(d, "없음")], {}, d)).toThrow(/does not exist/);
    expect(() => resolveRoot(["--root", path.join(d, "f.txt")], {}, d)).toThrow(/not a directory/);
    expect(() => resolveRoot(["--root"], {}, d)).toThrow(/--root needs a folder/);
    expect(() => resolveRoot(["--root", path.parse(d).root], {}, d)).toThrow(/root cannot be the working folder/);
  });
});
