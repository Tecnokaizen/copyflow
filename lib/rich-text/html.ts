import sanitizeHtml from "sanitize-html";
import {
  TEXT_ALIGN_ATTRIBUTE,
  TEXT_COLOR_ATTRIBUTE,
  TEXT_SIZE_ATTRIBUTE,
  paragraphAlignAttributes,
  paragraphStyleAttributes,
  textStyleAttributes,
  type TextAlign,
} from "./text-styles";

export type RichTextOptions = {
  /**
   * Keep the closed set of text styles from `./text-styles`: sizes and colors
   * (a `<span>` with `data-text-size` / `data-text-color`) and paragraph
   * alignment (`<p data-text-align>`). Off by default: every other field keeps
   * the basic vocabulary, and a styled value read without this option just
   * loses its styles.
   */
  textStyles?: boolean;
  /**
   * QUO-09: keep only these paragraph alignments (`<p data-text-align>`) on
   * top of the basic vocabulary: no sizes, colors or other alignments. Ignored
   * when `textStyles` is set, which already keeps every text style.
   */
  paragraphAligns?: readonly TextAlign[];
};

const ALLOWED_TAGS = [
  "p",
  "br",
  "strong",
  "em",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "a",
];

const RICH_TEXT_TAG =
  /<\/?(?:strike|strong|br|em|ul|ol|li|del|p|u|s|b|i|a)\b/i;
const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ["href"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: {
    a: ["http", "https", "mailto"],
  },
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  exclusiveFilter: (frame) => frame.tag === "a" && !isSafeLinkHref(frame.attribs.href) ? "excludeTag" : false,
  transformTags: {
    b: "strong",
    i: "em",
    strike: "s",
    del: "s",
    a: (tagName, attribs): sanitizeHtml.Tag => {
      if (!isSafeLinkHref(attribs.href)) {
        return { tagName, attribs: {} };
      }
      return { tagName, attribs: { href: attribs.href.trim() } };
    },
  },
};

// Same vocabulary plus `<span>` carrying only allowed text style tokens and
// `<p>` with an allowed alignment. A span left without a valid token is
// unwrapped and its text kept, and a paragraph loses any other attribute, as
// in the basic profile, so values without tokens sanitize identically.
const STYLED_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  ...SANITIZE_OPTIONS,
  allowedTags: [...ALLOWED_TAGS, "span"],
  allowedAttributes: {
    ...SANITIZE_OPTIONS.allowedAttributes,
    span: [TEXT_SIZE_ATTRIBUTE, TEXT_COLOR_ATTRIBUTE],
    p: [TEXT_ALIGN_ATTRIBUTE],
  },
  exclusiveFilter: (frame) => {
    if (frame.tag === "span") {
      return Object.keys(frame.attribs).length === 0 ? "excludeTag" : false;
    }
    return SANITIZE_OPTIONS.exclusiveFilter?.(frame) ?? false;
  },
  transformTags: {
    ...SANITIZE_OPTIONS.transformTags,
    span: (tagName, attribs): sanitizeHtml.Tag => ({
      tagName,
      attribs: textStyleAttributes(attribs),
    }),
    p: (tagName, attribs): sanitizeHtml.Tag => ({
      tagName,
      attribs: paragraphStyleAttributes(attribs),
    }),
  },
};

export function looksLikeHtml(value: string) {
  return RICH_TEXT_TAG.test(value);
}

export function isSafeLinkHref(value: string | null | undefined) {
  const href = value?.trim() ?? "";
  if (!href || /[\u0000-\u001F\u007F\s]/.test(href)) {
    return false;
  }

  try {
    return SAFE_PROTOCOLS.has(new URL(href).protocol);
  } catch {
    return false;
  }
}

export function normalizeLinkInput(value: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  return isSafeLinkHref(candidate) ? candidate : null;
}

function escapeText(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function decodeEntities(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ");
}

function legacyToHtml(value: string) {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/\u00a0/g, " ")
    .trim()
    .split("\n")
    .map((line) => {
      if (!line.trim()) {
        return "<p><br></p>";
      }
      return `<p>${escapeText(line.trim())}</p>`;
    })
    .join("");
}

function withSafeLinkRel(html: string) {
  return html.replace(/<a\b([^>]*)>/gi, (_match, rawAttrs: string) => {
    const hrefMatch = /href\s*=\s*("([^"]*)"|'([^']*)')/i.exec(rawAttrs);
    const href = hrefMatch?.[2] ?? hrefMatch?.[3] ?? "";
    if (!isSafeLinkHref(href)) {
      return "<a>";
    }
    // sanitize-html already escaped this attribute. Escaping again changes query
    // strings on each save/read cycle and makes the canonical value unstable.
    return `<a href="${href}" rel="noopener noreferrer">`;
  });
}

// QUO-09: the basic vocabulary plus `<p>` with one of the given alignments.
// Spans, sizes, colors and any other attribute are dropped as in the basic profile.
const alignOnlyOptions = new Map<string, sanitizeHtml.IOptions>();
function alignOnlySanitizeOptions(aligns: readonly TextAlign[]): sanitizeHtml.IOptions {
  const key = [...aligns].sort().join(",");
  let options = alignOnlyOptions.get(key);
  if (!options) {
    options = {
      ...SANITIZE_OPTIONS,
      allowedAttributes: { ...SANITIZE_OPTIONS.allowedAttributes, p: [TEXT_ALIGN_ATTRIBUTE] },
      transformTags: {
        ...SANITIZE_OPTIONS.transformTags,
        p: (tagName, attribs): sanitizeHtml.Tag => ({
          tagName,
          attribs: paragraphAlignAttributes(attribs, aligns),
        }),
      },
    };
    alignOnlyOptions.set(key, options);
  }
  return options;
}

function sanitizeOptions(options: RichTextOptions): sanitizeHtml.IOptions {
  if (options.textStyles) return STYLED_SANITIZE_OPTIONS;
  if (options.paragraphAligns?.length) return alignOnlySanitizeOptions(options.paragraphAligns);
  return SANITIZE_OPTIONS;
}

export function sanitizeRichText(
  value: string | null | undefined,
  options: RichTextOptions = {}
) {
  const clean = sanitizeHtml(value ?? "", sanitizeOptions(options)).trim();
  return withSafeLinkRel(clean);
}

export function richTextToPlainText(value: string | null | undefined) {
  const raw = value ?? "";
  if (!raw) {
    return "";
  }

  if (!looksLikeHtml(raw)) {
    return raw.replace(/\r\n/g, "\n").replace(/\u00a0/g, " ");
  }

  const html = sanitizeRichText(raw)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|ul|ol)>/gi, "\n");
  const stripped = decodeEntities(html.replace(/<[^>]+>/g, ""));

  return stripped
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export function plainTextSnippet(value: string | null | undefined) {
  return richTextToPlainText(value).replace(/\s+/g, " ").trim();
}

export function isRichTextEmpty(value: string | null | undefined) {
  return richTextToPlainText(value).trim().length === 0;
}

export function normalizeRichText(
  value: string | null | undefined,
  options: RichTextOptions = {}
) {
  const raw = value ?? "";
  if (!raw.trim()) {
    return "";
  }

  const html = looksLikeHtml(raw) ? raw : legacyToHtml(raw);
  const clean = sanitizeRichText(html, options);
  if (isRichTextEmpty(clean)) {
    return "";
  }

  return clean;
}

export function persistRichText(
  value: string | null | undefined,
  options: RichTextOptions = {}
) {
  const html = normalizeRichText(value, options);
  return html || null;
}

export function appendRichText(
  existing: string | null | undefined,
  addition: string | null | undefined,
  options: RichTextOptions = {}
) {
  const base = normalizeRichText(existing, options);
  const next = normalizeRichText(addition, options);
  if (!next) {
    return base;
  }
  if (!base) {
    return next;
  }
  return `${base}${next}`;
}
