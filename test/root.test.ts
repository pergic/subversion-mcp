import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveProjects } from "../src/root.js";

const tmp = () => realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "svnmcp-root-")));

// 작업 폴더가 하나일 때의 경로 (예전 resolveRoot)
const resolveRoot = (argv: string[], env: NodeJS.ProcessEnv, cwd: string) => {
  const ps = resolveProjects(argv, env, cwd);
  expect(ps).toHaveLength(1);
  return ps[0]!.root;
};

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

  it("값 없이 다음 옵션이 오는 --root도 거부한다", () => {
    const d = tmp();
    expect(() => resolveProjects(["--root", "--root", d], {}, d)).toThrow(/--root needs a folder/);
  });
});

describe("작업 폴더 여러 개", () => {
  const two = () => {
    const d = tmp();
    for (const n of ["api", "web"]) mkdirSync(path.join(d, n));
    return d;
  };

  it("--root를 여러 번 주면 순서대로, 이름은 폴더 이름", () => {
    const d = two();
    expect(resolveProjects(["--root", "api", "--root", path.join(d, "web")], {}, d)).toEqual([
      { name: "api", root: path.join(d, "api") },
      { name: "web", root: path.join(d, "web") },
    ]);
  });

  it("이름=폴더로 이름을 붙인다 (한글 이름, 드라이브 경로의 :는 이름으로 읽지 않는다)", () => {
    const d = two();
    expect(resolveProjects(["--root", "주문=api", "--root", ` 화면 =${path.join(d, "web")}`], {}, d)).toEqual([
      { name: "주문", root: path.join(d, "api") },
      { name: "화면", root: path.join(d, "web") },
    ]);
    // 이름 자리에 / \ :가 있으면 이름이 아니라 경로다 (C:/work/a=b)
    mkdirSync(path.join(d, "x=y"));
    expect(resolveProjects(["--root", path.join(d, "x=y")], {}, d)).toEqual([{ name: "x=y", root: path.join(d, "x=y") }]);
  });

  it("SVN_MCP_ROOT는 경로 구분자로 여러 개. --root가 있으면 무시", () => {
    const d = two();
    const env = { SVN_MCP_ROOT: ` api ${path.delimiter}${path.delimiter} 화면=web ` };
    expect(resolveProjects([], env, d)).toEqual([
      { name: "api", root: path.join(d, "api") },
      { name: "화면", root: path.join(d, "web") },
    ]);
    expect(resolveProjects(["--root", "web"], env, d)).toEqual([{ name: "web", root: path.join(d, "web") }]);
  });

  it("이름이 겹치거나, 같은 폴더를 두 번 주거나, 이름이 비면 거부한다", () => {
    const d = two();
    mkdirSync(path.join(d, "other"));
    mkdirSync(path.join(d, "other", "api"));
    expect(() => resolveProjects(["--root", "api", "--root", "other/api"], {}, d)).toThrow(
      `Two working folders are both named "api": name them, e.g. --root api-2=${path.join(d, "other", "api")}`,
    );
    expect(() => resolveProjects(["--root", "api", "--root", "./api"], {}, d)).toThrow(`The same working folder is given twice: ${path.join(d, "api")}`);
    // 이름이 달라도 같은 폴더면 거부 (전체 결과에 같은 내용이 두 번 나온다)
    expect(() => resolveProjects(["--root", "a=api", "--root", `b=${path.join(d, "api")}`], {}, d)).toThrow("The same working folder is given twice");
    expect(() => resolveProjects(["--root", " =api"], {}, d)).toThrow(`Give the working folder a name: --root name=${path.join(d, "api")}`);
  });
});
