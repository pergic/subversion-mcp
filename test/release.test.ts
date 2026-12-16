import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SERVER_INFO } from "../src/server.js";

// 버전을 올릴 때 package.json·server.json·서버가 알리는 버전 가운데 하나만 바꾸는 실수를 막는다.
// MCP 레지스트리는 server.json의 이름이 npm 꾸러미의 mcpName과 같아야 등록을 받아 준다
const read = (f: string) => JSON.parse(readFileSync(path.resolve(import.meta.dirname, "..", f), "utf8"));

describe("배포 정보", () => {
  it("package.json, server.json, 서버의 이름·버전이 맞는다", () => {
    const pkg = read("package.json");
    const server = read("server.json");
    expect(server.name).toBe(pkg.mcpName);
    expect(server.version).toBe(pkg.version);
    expect(server.packages).toEqual([expect.objectContaining({ registryType: "npm", identifier: pkg.name, version: pkg.version })]);
    expect(SERVER_INFO).toEqual({ name: pkg.name, version: pkg.version });
    expect(server.description.length).toBeLessThanOrEqual(100); // 레지스트리 스키마의 상한
  });

  it("README 두 개가 같은 설치 단추를 쓰고, 단추의 설정이 꾸러미 이름과 맞는다", () => {
    const pkg = read("package.json");
    const links = (f: string) => readFileSync(path.resolve(import.meta.dirname, "..", f), "utf8").match(/https:\/\/(?:insiders\.vscode\.dev|cursor\.com)\/[^)\s]+/g);
    const ko = links("README.md")!;
    expect(ko).toHaveLength(2);
    expect(links("README-EN.md")).toEqual(ko);
    const vscode = JSON.parse(new URL(ko[0]!).searchParams.get("config")!);
    const cursor = JSON.parse(Buffer.from(new URL(ko[1]!).searchParams.get("config")!, "base64").toString());
    for (const cfg of [vscode, cursor]) expect(cfg).toEqual({ command: "npx", args: ["-y", `${pkg.name}@latest`, "--root", "${workspaceFolder}"] });
  });
});
