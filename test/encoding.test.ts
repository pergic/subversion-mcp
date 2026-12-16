import { describe, expect, it } from "vitest";
import { decodeText, ENCODINGS, type Encoding } from "../src/encoding.js";

// 레거시 인코딩의 바이트는 Python의 codecs로 만든 값이다 (예: "한글 주석".encode("cp949"))
const SAMPLES: [Encoding, number[], string][] = [
  ["cp949", [199, 209, 177, 219, 32, 193, 214, 188, 174], "한글 주석"],
  ["euc-kr", [199, 209, 177, 219], "한글"],
  ["cp932", [147, 250, 150, 123, 140, 234], "日本語"],
  ["shift_jis", [147, 250, 150, 123, 140, 234], "日本語"],
  ["euc-jp", [198, 252, 203, 220, 184, 236], "日本語"],
  ["cp936", [214, 208, 206, 196], "中文"],
  ["gbk", [214, 208, 206, 196], "中文"],
  ["gb18030", [214, 208, 206, 196], "中文"],
  ["big5", [193, 99, 197, 233], "繁體"],
  ["windows-1252", [99, 97, 102, 233], "café"],
  ["latin1", [99, 97, 102, 233], "café"],
  ["windows-1251", [207, 240, 232, 226, 229, 242], "Привет"],
];
const bytes = (...parts: (string | number[])[]) => Buffer.concat(parts.map(p => (typeof p === "string" ? Buffer.from(p) : Buffer.from(p))));

describe("decodeText", () => {
  it("도구가 받는 인코딩 이름마다 실제로 읽는다 (Node가 모르는 이름이 섞이지 않게)", () => {
    expect(SAMPLES.map(s => s[0]).sort()).toEqual([...ENCODINGS].sort());
    for (const [enc, raw, text] of SAMPLES) {
      expect(decodeText(bytes("// ", raw, "\n"), enc), enc).toEqual({ text: `// ${text}\n`, notUtf8: true });
    }
  });

  it("인코딩을 주지 않으면 UTF-8로 읽고, UTF-8이 아닌 줄이 있었는지 알린다", () => {
    expect(decodeText(bytes("ok 한글\n"))).toEqual({ text: "ok 한글\n", notUtf8: false });
    const lossy = decodeText(bytes("a\n", [199, 209], "\n"));
    expect(lossy.notUtf8).toBe(true);
    expect(lossy.text).toMatch(/^a\n�+\n$/);
  });

  // 한 diff에 UTF-8 파일과 CP949 파일이 같이 나올 수 있다. Windows에서는 diff 머리말도 시스템 코드페이지다
  it("줄마다 판단한다: UTF-8인 줄은 UTF-8, 아닌 줄만 주어진 인코딩", () => {
    const diff = bytes("Index: utf8.txt\n+유니코드 줄\nIndex: legacy.txt\n+", [199, 209, 177, 219], "\n");
    expect(decodeText(diff, "cp949").text).toBe("Index: utf8.txt\n+유니코드 줄\nIndex: legacy.txt\n+한글\n");
  });

  it("CRLF, 빈 입력, 끝 줄바꿈 없음은 그대로", () => {
    expect(decodeText(bytes("a\r\n", [199, 209], "\r\nb"), "cp949").text).toBe("a\r\n한\r\nb");
    expect(decodeText(bytes(""))).toEqual({ text: "", notUtf8: false });
  });
});
