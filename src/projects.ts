import { z } from "zod";
import type { Project } from "./root.js";
import type { Tool } from "./types.js";

// Several working copies in one server (--root given more than once). Each tool gets a `project` input;
// the tools themselves stay single-root and get that project's root as workspaceRoot.
// Without project, status/log/info run in every working copy and come back grouped by name
// ("summarize yesterday's commits" is one call). diff, blame and cat need one: their output is large,
// and blame/cat take a file path, which is relative to one working copy
const ACROSS = new Set(["svn_status", "svn_log", "svn_info"]);

export function forProjects(tool: Tool, projects: Project[]): Tool {
  const names = projects.map(p => p.name) as [string, ...string[]];
  const list = names.join(", ");
  const across = ACROSS.has(tool.name);
  const project = z
    .enum(names)
    .describe(across ? `Which working copy: ${list}. Leave it out to cover all of them` : `Which working copy: ${list}`);
  const rootOf = new Map(projects.map(p => [p.name, p.root]));
  return {
    name: tool.name,
    description:
      `${tool.description} Several working copies are configured (${list}): ` +
      (across ? "pass project for one, or leave it out for all of them." : "pass project to choose one."),
    input: tool.input.extend({ project: across ? project.optional() : project }),
    async run({ project, ...rest }, ctx) {
      if (project) return tool.run(rest, { ...ctx, workspaceRoot: rootOf.get(project as string)! });
      if (rest.path !== undefined) throw new Error(`path needs project (${list}): a path is relative to one working copy`);
      // One unreachable server (VPN, another repository) must not hide the others' results
      const results = await Promise.allSettled(projects.map(p => tool.run(rest, { ...ctx, workspaceRoot: p.root })));
      const sections = results.map((r, i) => {
        const body = r.status === "fulfilled" ? r.value : `ERROR: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`;
        return `## ${projects[i]!.name}\n${body}`;
      });
      if (results.every(r => r.status === "rejected")) throw new Error(sections.join("\n\n"));
      return sections.join("\n\n");
    },
  };
}
