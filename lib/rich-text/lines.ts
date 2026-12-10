import sanitizeHtml from "sanitize-html";
import { normalizeRichText, isSafeLinkHref } from "./html";
import { TEXT_ALIGN_ATTRIBUTE, textAlignOf, type TextAlign } from "./text-styles";

export type RichTextRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  href?: string;
};

/**
 * Project only the shared editor's sanitized vocabulary; never render raw HTML.
 * Lines are what the reader sees: whitespace between blocks (pasted or
 * pretty-printed HTML) is not a line, and empty lines before the first or
 * after the last visible line (e.g. Enter after the last line) are dropped.
 * Blank lines between visible lines are kept and counted.
 *
 * `preserveSpaces` keeps runs of spaces typed inside a line (e.g. "a   -   b"),
 * for documents that must print the configured text as typed. Line breaks and
 * tabs inside the HTML source still read as one space. The default collapses
 * them, which is what the Settings counters and limits use.
 */
export function richTextLines(value: string, options: { preserveSpaces?: boolean } = {}): RichTextRun[][] {
  return collectLines(value, options).map((line) => line.runs);
}

/** QUO-09: a line with the alignment of the paragraph it comes from. */
export type AlignedRichTextLine = { align: "left" | TextAlign; runs: RichTextRun[] };

/**
 * Same lines as `richTextLines`, each with the alignment of its paragraph.
 * Only the alignments in `paragraphAligns` survive sanitizing; any other
 * paragraph (and every line outside a paragraph) is aligned left.
 */
export function richTextAlignedLines(
  value: string,
  options: { preserveSpaces?: boolean; paragraphAligns: readonly TextAlign[] }
): AlignedRichTextLine[] {
  return collectLines(value, options);
}

function collectLines(
  value: string,
  options: { preserveSpaces?: boolean; paragraphAligns?: readonly TextAlign[] }
): AlignedRichTextLine[] {
  const html = normalizeRichText(value, { paragraphAligns: options.paragraphAligns });
  if (!html) return [];
  const lines: AlignedRichTextLine[] = [];
  let current: RichTextRun[] = [];
  const marks: { tag: string; href?: string }[] = [];
  const lists: { ordered: boolean; count: number }[] = [];
  const paragraphs: number[] = [];
  const aligns: Array<"left" | TextAlign> = [];
  let prefixOnly = false;
  function flush() {
    if (current.length) {
      current[0].text = current[0].text.trimStart();
      current[current.length - 1].text = current[current.length - 1].text.trimEnd();
    }
    lines.push({ align: aligns[aligns.length - 1] ?? "left", runs: current.filter((run) => run.text) });
    current = [];
    prefixOnly = false;
  }
  // The callbacks see canonical HTML from the existing sanitizer, including safe hrefs.
  sanitizeHtml(html, {
    onOpenTag(tag, attrs) {
      if (tag === "p") {
        if (current.length && !prefixOnly) flush();
        paragraphs.push(lines.length);
        aligns.push(textAlignOf(attrs[TEXT_ALIGN_ATTRIBUTE]) ?? "left");
      } else if (tag === "br") {
        flush();
      } else if (tag === "ul" || tag === "ol") {
        if (current.length) flush();
        lists.push({ ordered: tag === "ol", count: 0 });
      } else if (tag === "li") {
        if (current.length) flush();
        const list = lists[lists.length - 1];
        if (list) {
          list.count++;
          current.push({ text: list.ordered ? `${list.count}. ` : "• " });
          prefixOnly = true;
        }
      } else if (["strong", "em", "u", "s", "a"].includes(tag)) {
        marks.push({ tag, href: tag === "a" && isSafeLinkHref(attrs.href) ? attrs.href : undefined });
      }
    },
    onCloseTag(tag) {
      if (tag === "p") {
        const start = paragraphs.pop();
        if (current.length || lines.length === start) flush();
        aligns.pop();
      } else if (tag === "li") {
        if (current.length) flush();
      } else if (tag === "ul" || tag === "ol") {
        if (current.length) flush();
        lists.pop();
      } else {
        const index = marks.findLastIndex((mark) => mark.tag === tag);
        if (index >= 0) marks.splice(index, 1);
      }
    },
    textFilter(escaped) {
      // sanitize-html already decoded every entity, then escaped these three for HTML.
      const entities: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">" };
      const decoded = escaped.replace(/&(amp|lt|gt);/g, (entity) => entities[entity]);
      const text = options.preserveSpaces
        ? decoded.replace(/\s*[^\S  ]\s*/g, " ").replace(/ /g, " ")
        : decoded.replace(/\s+/g, " ");
      // Whitespace-only text with nothing on the current line sits between blocks.
      if (text && (text.trim() || current.length)) {
        current.push({
          text,
          bold: marks.some((mark) => mark.tag === "strong"),
          italic: marks.some((mark) => mark.tag === "em"),
          underline: marks.some((mark) => mark.tag === "u"),
          strike: marks.some((mark) => mark.tag === "s"),
          href: marks.findLast((mark) => mark.href)?.href,
        });
        prefixOnly = false;
      }
      return escaped;
    },
  });
  if (current.length) flush();
  while (lines.length && lines[0].runs.length === 0) lines.shift();
  while (lines.length && lines[lines.length - 1].runs.length === 0) lines.pop();
  return lines;
}

export function richTextLineStats(value: string) {
  const lines = richTextLines(value);
  return {
    chars: lines.map((line) => line.map((run) => run.text).join("")).join("\n").length,
    lines: lines.length,
  };
}
