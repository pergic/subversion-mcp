import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isDenied, safePath, toPosix } from "../src/paths.js";
import { tmp } from "./helpers.js";

// 모델이 준 경로가 작업 폴더 밖이나 비밀 파일로 가지 못하게 막는 곳. svn 도구 여섯이 모두 이것을 거친다
describe("isDenied", () => {
  it("비밀 파일은 어느 폴더에 있든 이름으로 막는다", () => {
    for (const p of [".env", "a/.env", ".env.local", "a/b/.env.production", "cert.pem", "x/server.key", "id_rsa", "home/id_ed25519"]) {
      expect(isDenied(p), p).toBe(true);
    }
  });

  it("폴더 패턴(.git/, node_modules/)은 경로 어디에 있어도 막는다", () => {
    for (const p of [".git", ".git/config", "a/.git/HEAD", "node_modules", "a/node_modules/x/index.js"]) expect(isDenied(p), p).toBe(true);
  });

  it("대소문자를 무시한다 — macOS·Windows에서는 .ENV가 .env다", () => {
    for (const p of [".ENV", "A/.Env.Local", "KEY.PEM", ".GIT/config", "Node_Modules/x"]) expect(isDenied(p), p).toBe(true);
  });

  it("비슷하지만 다른 이름은 통과시킨다", () => {
    for (const p of [".", "", "src/env.ts", ".envrc", "env", "a.env", "keys/readme.md", "id_rsa.pub", "pem.txt", ".gitignore", "my.git/x", "node_modules2/x"]) {
      expect(isDenied(p), p).toBe(false);
    }
  });

  it("파일 패턴은 마지막 이름에만 적용한다 — '.env'라는 폴더 안의 파일 이름은 따로 본다", () => {
    expect(isDenied(".env/readme.md")).toBe(false);
    expect(isDenied("a.key/readme.md")).toBe(false);
  });

  it("빈 조각과 '.'은 건너뛴다 — './.env', 'a//.env', '.env/'도 .env다", () => {
    for (const p of ["./.env", "a//.env", "a/./.env", ".env/", "a/.env/."]) expect(isDenied(p), p).toBe(true);
  });

  it("glob의 점은 아무 글자가 아니다", () => {
    expect(isDenied("xenv")).toBe(false);
    expect(isDenied("certxpem")).toBe(false);
    expect(isDenied(".envXlocal")).toBe(false);
  });
});

describe("safePath", () => {
  const root = () => {
    const r = tmp("svnmcp-paths-");
    mkdirSync(path.join(r, "src"));
    writeFileSync(path.join(r, "src", "a.ts"), "x");
    writeFileSync(path.join(r, ".env"), "SECRET=1");
    return r;
  };

  it("작업 폴더 안의 경로는 절대 경로로 돌려준다", () => {
    const r = root();
    expect(safePath(r, "src/a.ts")).toBe(path.join(r, "src", "a.ts"));
    expect(safePath(r)).toBe(r);
    expect(safePath(r, "src/../src/a.ts")).toBe(path.join(r, "src", "a.ts"));
    expect(safePath(r, "아직/없는/파일.txt")).toBe(path.join(r, "아직", "없는", "파일.txt"));
  });

  it("작업 폴더 밖은 거부한다 — 이름이 같은 옆 폴더와 절대 경로도", () => {
    const r = root();
    expect(() => safePath(r, "..")).toThrow(/outside the working copy root/);
    expect(() => safePath(r, "../x")).toThrow(/outside the working copy root/);
    expect(() => safePath(r, "src/../../x")).toThrow(/outside the working copy root/);
    expect(() => safePath(r, `../${path.basename(r)}2/x`)).toThrow(/outside the working copy root/);
    expect(() => safePath(r, path.parse(r).root)).toThrow(/outside the working copy root/);
  });

  it("'..'로 시작하는 이름은 밖이 아니다", () => {
    const r = root();
    expect(safePath(r, "..hidden")).toBe(path.join(r, "..hidden"));
  });

  it("비밀 파일은 거부한다 (대소문자를 바꿔도)", () => {
    const r = root();
    expect(() => safePath(r, ".env")).toThrow(/Access denied/);
    expect(() => safePath(r, "src/../.env")).toThrow(/Access denied/);
    // macOS 기본 파일시스템은 대소문자를 무시한다: .ENV를 열면 .env가 열린다 (R44)
    expect(() => safePath(r, ".ENV")).toThrow(/Access denied/);
  });

  it.skipIf(process.platform === "win32")("심볼릭 링크를 풀어서 본다 — 밖을 가리키는 링크, 비밀 파일을 가리키는 링크", () => {
    const r = root();
    const outside = tmp("svnmcp-outside-");
    writeFileSync(path.join(outside, "x.txt"), "x");
    symlinkSync(outside, path.join(r, "link"));
    symlinkSync(path.join(r, ".env"), path.join(r, "secret.txt"));
    mkdirSync(path.join(r, "conf"));
    writeFileSync(path.join(r, "conf", ".env"), "SECRET=2");
    symlinkSync(path.join(r, "conf", ".env"), path.join(r, "src", "settings.txt"));
    expect(() => safePath(r, "link/x.txt")).toThrow(/outside the working copy root/);
    // 아직 없는 파일도 존재하는 상위 폴더까지 풀어서 본다 (R5)
    expect(() => safePath(r, "link/new/file.txt")).toThrow(/outside the working copy root/);
    expect(() => safePath(r, "secret.txt")).toThrow(/Access denied/);
    expect(() => safePath(r, "src/settings.txt")).toThrow(/Access denied/); // 링크가 하위 폴더의 .env를 가리켜도
  });

  it("작업 폴더 자체가 링크를 거쳐도 안쪽 경로는 통과한다", () => {
    const r = root();
    const viaLink = path.join(tmp("svnmcp-via-"), "wc");
    symlinkSync(r, viaLink, "junction");
    expect(safePath(viaLink, "src/a.ts")).toBe(path.join(r, "src", "a.ts"));
  });

  it("Windows가 특별하게 읽는 이름은 모든 OS에서 거부한다 (R8)", () => {
    const r = root();
    expect(() => safePath(r, "a\0b")).toThrow(/NUL/);
    expect(() => safePath(r, "a.txt:stream")).toThrow(/':' is not allowed/);
    for (const dev of ["CON", "nul", "com1", "LPT9", "aux.txt", "src/prn"]) expect(() => safePath(r, dev), dev).toThrow(/Device names/);
    for (const end of ["id_rsa.", "a ", "src./a.ts"]) expect(() => safePath(r, end), end).toThrow(/dot or space/);
  });

  it("장치 이름과 비슷한 이름은 통과시킨다", () => {
    const r = root();
    for (const ok of ["console.txt", "con2", "aux_x", "comx", "nullable.ts", "falcon", "falcon.txt", "my.nul"]) expect(safePath(r, ok), ok).toBe(path.join(r, ok));
  });

  it("드라이브 문자로 시작하는 절대 경로의 ':'는 경로 문법으로 거부하지 않는다", () => {
    const r = root();
    // C:/… 는 드라이브 부분을 빼고 검사한다. 맥·리눅스에서는 상대 경로 "C:"가 아니라 밖으로 판정된다
    expect(() => safePath(r, "C:/x")).not.toThrow(/':' is not allowed/);
  });
});

describe("toPosix", () => {
  it("모델에게 보여 주는 경로는 OS와 상관없이 /로 나눈다", () => {
    expect(toPosix(path.join("r"), path.join("r", "a", "b.ts"))).toBe("a/b.ts");
    expect(toPosix("r", "r")).toBe("");
  });
});
