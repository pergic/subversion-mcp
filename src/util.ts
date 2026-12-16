import { execFile } from "node:child_process";
import { promisify } from "node:util";

// 쉘을 거치지 않고 인자 배열로 실행한다. 쉘 주입은 막지만 옵션 주입은 못 막으니,
// 모델이 준 값은 `--` 뒤에 두거나 형식을 검사한다
export const run = promisify(execFile);

export function truncateLines(text: string, max: number, hint: string) {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop(); // 끝 줄바꿈 하나는 빈 줄로 세지 않는다
  if (lines.length <= max) return lines.join("\n");
  return lines.slice(0, max).join("\n") + `\n... (${lines.length - max} more lines; ${hint})`;
}
