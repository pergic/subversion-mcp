import { describe, expect, it } from "vitest";
import { z } from "zod";
import { forProjects } from "../src/projects.js";
import { defineTool } from "../src/types.js";

// 실제 svn 없이: 작업 폴더를 그대로 돌려주는 가짜 도구로 project 처리만 본다
const projects = [
  { name: "api", root: "/wc/api" },
  { name: "web", root: "/wc/web" },
];
const fake = (name: string, fail: string[] = []) =>
  defineTool({
    name,
    description: `${name} desc.`,
    input: z.object({ path: z.string().optional(), n: z.number().optional() }),
    run: async (input, ctx) => {
      if (fail.includes(ctx.workspaceRoot)) throw new Error(`down ${ctx.workspaceRoot}`);
      return `${ctx.workspaceRoot} ${JSON.stringify(input)}`;
    },
  });
const ctx = { workspaceRoot: "/unused" };

describe("forProjects", () => {
  it("status·log·info는 project가 선택, 나머지는 필수. 설명에 이름이 나온다", () => {
    for (const name of ["svn_status", "svn_log", "svn_info"]) {
      const t = forProjects(fake(name), projects);
      expect(t.description).toBe(`${name} desc. Several working copies are configured (api, web): pass project for one, or leave it out for all of them.`);
      expect(z.toJSONSchema(t.input)).toMatchObject({
        properties: { project: { enum: ["api", "web"], description: "Which working copy: api, web. Leave it out to cover all of them" } },
      });
      expect(t.input.safeParse({}).success).toBe(true);
    }
    for (const name of ["svn_diff", "svn_blame", "svn_cat"]) {
      const t = forProjects(fake(name), projects);
      expect(t.description).toBe(`${name} desc. Several working copies are configured (api, web): pass project to choose one.`);
      expect(z.toJSONSchema(t.input)).toMatchObject({ required: ["project"], properties: { project: { description: "Which working copy: api, web" } } });
      expect(t.input.safeParse({}).success).toBe(false);
    }
  });

  it("등록되지 않은 이름은 거부한다", () => {
    const t = forProjects(fake("svn_log"), projects);
    for (const bad of ["other", "API", "../api", ""]) expect(t.input.safeParse({ project: bad }).success, bad).toBe(false);
  });

  it("project를 주면 그 작업 폴더에서, project 값은 도구에 넘기지 않는다", async () => {
    const t = forProjects(fake("svn_cat"), projects);
    expect(await t.run(t.input.parse({ project: "web", path: "a.txt" }), ctx)).toBe('/wc/web {"path":"a.txt"}');
  });

  it("project를 비우면 모든 작업 폴더에서, 이름별로 묶는다", async () => {
    const t = forProjects(fake("svn_log"), projects);
    expect(await t.run(t.input.parse({ n: 3 }), ctx)).toBe('## api\n/wc/api {"n":3}\n\n## web\n/wc/web {"n":3}');
  });

  it("path는 작업 폴더 하나 기준이라 project 없이는 안 된다", async () => {
    const t = forProjects(fake("svn_status"), projects);
    await expect(t.run(t.input.parse({ path: "src" }), ctx)).rejects.toThrow("path needs project (api, web): a path is relative to one working copy");
  });

  it("한 곳이 실패해도 나머지 결과는 보여 준다. 모두 실패하면 오류", async () => {
    const some = forProjects(fake("svn_info", ["/wc/api"]), projects);
    expect(await some.run({}, ctx)).toBe("## api\nERROR: down /wc/api\n\n## web\n/wc/web {}");
    const all = forProjects(fake("svn_info", ["/wc/api", "/wc/web"]), projects);
    await expect(all.run({}, ctx)).rejects.toThrow("## api\nERROR: down /wc/api\n\n## web\nERROR: down /wc/web");
    const odd = forProjects(
      defineTool({ name: "svn_info", description: "d", input: z.object({}), run: async () => Promise.reject("plain") }),
      projects,
    );
    await expect(odd.run({}, ctx)).rejects.toThrow("## api\nERROR: plain\n\n## web\nERROR: plain");
  });
});
