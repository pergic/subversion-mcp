import { z } from "zod";

// File content from `svn diff` and `svn cat` is raw bytes: svn does not convert it. Sources saved in a legacy
// code page (CP949 in Korea, Shift-JIS in Japan, GBK in China, Windows-1252 in Western Europe) came out as
// U+FFFD when read as UTF-8. `encoding` names the legacy encoding to read them with.
//
// The names the model sees are the ones people use (cp949, cp932, …). TextDecoder only knows the WHATWG
// labels, and "cp949" is not one of them, so map them here. WHATWG euc-kr is Microsoft's CP949 (a superset),
// shift_jis is CP932, gbk is CP936.
const LABELS = {
  cp949: "euc-kr",
  "euc-kr": "euc-kr",
  cp932: "shift_jis",
  shift_jis: "shift_jis",
  "euc-jp": "euc-jp",
  cp936: "gbk",
  gbk: "gbk",
  gb18030: "gb18030",
  big5: "big5",
  "windows-1252": "windows-1252",
  latin1: "windows-1252",
  "windows-1251": "windows-1251",
} as const;
export type Encoding = keyof typeof LABELS;
export const ENCODINGS = Object.keys(LABELS) as [Encoding, ...Encoding[]];

export const encodingInput = z
  .enum(ENCODINGS)
  .optional()
  .describe(
    "Legacy encoding of the file content, when it is not UTF-8: cp949/euc-kr (Korean), cp932/shift_jis or euc-jp (Japanese), " +
      "cp936/gbk, gb18030 or big5 (Chinese), windows-1252/latin1 (Western European), windows-1251 (Cyrillic). " +
      "Lines that are valid UTF-8 stay UTF-8, so mixed repositories read correctly",
  );

export const NOT_UTF8_NOTE =
  "(some lines are not valid UTF-8 and show as �; if the file uses a legacy encoding, call again with encoding, e.g. cp949, cp932, gbk or windows-1252)";

const utf8 = new TextDecoder("utf-8", { fatal: true });
const lossyUtf8 = new TextDecoder("utf-8");

// Line by line: a line that is valid UTF-8 is read as UTF-8, any other line with `encoding`.
// One diff can hold a UTF-8 file next to a CP949 one, and on Windows svn prints diff headers in the system
// code page. Splitting on LF is safe in every encoding above: their multi-byte sequences never contain 0x0A.
// A legacy line that happens to be valid UTF-8 is possible in theory but needs unusual byte runs
// (CP949's Hangul trail bytes 0xA1-0xFE are not UTF-8 continuation bytes after a lead byte of 0xC2-0xDF).
export function decodeText(bytes: Uint8Array, encoding?: Encoding): { text: string; notUtf8: boolean } {
  const legacy = encoding ? new TextDecoder(LABELS[encoding]) : lossyUtf8;
  const lines: string[] = [];
  let notUtf8 = false;
  let start = 0;
  for (;;) {
    const lf = bytes.indexOf(0x0a, start);
    const line = bytes.subarray(start, lf === -1 ? bytes.length : lf);
    try {
      lines.push(utf8.decode(line));
    } catch {
      notUtf8 = true;
      lines.push(legacy.decode(line));
    }
    if (lf === -1) break;
    start = lf + 1;
  }
  return { text: lines.join("\n"), notUtf8 };
}
