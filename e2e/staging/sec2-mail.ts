/**
 * SEC-2 · localización del correo de invitación en IMAP y extracción del enlace.
 * Todo el recorrido (búsqueda por UID, validación del mensaje recuperado, destinatario/remitente/fecha exactos,
 * decodificación MIME + quoted-printable/base64 y extracción del enlace) vive aquí para poder acreditarse con ImapFlow real.
 */

// ---------- MIME mínimo y estricto ----------
export type MimePart = { type: string; charset: string; headers: Map<string, string>; body: Buffer; children: MimePart[] };

const splitHeadBody = (raw: Buffer): [string, Buffer] => {
  const s = raw.toString("latin1");
  const m = /\r?\n\r?\n/.exec(s);
  if (!m) return [s, Buffer.alloc(0)];
  return [s.slice(0, m.index), raw.subarray(m.index + m[0].length)];
};
const parseHeaders = (head: string) => {
  const map = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) { const k = line.slice(0, i).trim().toLowerCase(); if (!map.has(k)) map.set(k, line.slice(i + 1).trim()); }
  }
  return map;
};
const param = (value: string, name: string) => {
  const m = new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i").exec(value);
  return m ? (m[1] ?? m[2]) : "";
};

export function decodeQuotedPrintable(input: string): Buffer {
  const s = input.replace(/=\r?\n/g, "");
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; }
    else out.push(s.charCodeAt(i) & 0xff);
  }
  return Buffer.from(out);
}

export function parseMime(raw: Buffer, depth = 0): MimePart {
  const [head, bodyRaw] = splitHeadBody(raw);
  const headers = parseHeaders(head);
  const ct = headers.get("content-type") ?? "text/plain; charset=us-ascii";
  const type = ct.split(";")[0].trim().toLowerCase();
  const charset = (param(ct, "charset") || "utf-8").toLowerCase();
  const cte = (headers.get("content-transfer-encoding") ?? "7bit").toLowerCase();
  const children: MimePart[] = [];
  let body = bodyRaw;
  if (type.startsWith("multipart/") && depth < 6) {
    const boundary = param(ct, "boundary");
    if (boundary) {
      const text = bodyRaw.toString("latin1");
      const marker = `--${boundary}`;
      const chunks = text.split(marker).slice(1);
      for (const ch of chunks) {
        if (ch.startsWith("--")) break;
        children.push(parseMime(Buffer.from(ch.replace(/^\r?\n/, ""), "latin1"), depth + 1));
      }
    }
  } else if (cte === "quoted-printable") body = decodeQuotedPrintable(bodyRaw.toString("latin1"));
  else if (cte === "base64") body = Buffer.from(bodyRaw.toString("latin1").replace(/\s+/g, ""), "base64");
  return { type, charset, headers, body, children };
}

const decodeText = (p: MimePart) => { try { return new TextDecoder(p.charset).decode(p.body); } catch { return p.body.toString("utf8"); } };
export function textParts(p: MimePart): { type: string; text: string }[] {
  if (p.children.length) return p.children.flatMap(textParts);
  return p.type === "text/plain" || p.type === "text/html" ? [{ type: p.type, text: decodeText(p) }] : [];
}
const unescapeHtml = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x3d;|&#61;/gi, "=").replace(/&#x26;|&#38;/gi, "&").replace(/&quot;/g, '"');

/** Primer enlace de aceptación de invitación en cualquier parte de texto/HTML del mensaje, ya decodificado. */
export function extractInvitationLink(rawMessage: Buffer): string | undefined {
  for (const part of textParts(parseMime(rawMessage))) {
    const hit = unescapeHtml(part.text).match(/https:\/\/[^\s"'<>]+\/invitations\/accept\?[^\s"'<>]+/);
    if (hit) return hit[0];
  }
  return undefined;
}

// ---------- búsqueda IMAP ----------
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- cliente ImapFlow cargado en tiempo de ejecución
export type ImapLike = any;
type Addr = { address?: string };
type Msg = { envelope?: { date?: Date | string; to?: Addr[]; from?: Addr[] }; source?: Buffer; internalDate?: Date | string; uid?: number } | false | null | undefined;

export type FindOptions = {
  to: string; since: Date; expectedFrom?: string;
  timeoutMs?: number; pollMs?: number; skewMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void>;
  progress?: (m: string) => void;
};
export type FoundMail = { link: string; from: string; to: string; date: Date; uid: number };

const asDate = (v: unknown) => { const d = v instanceof Date ? v : typeof v === "string" ? new Date(v) : undefined; return d && !Number.isNaN(d.getTime()) ? d : undefined; };
const lower = (s: string | undefined) => (s ?? "").trim().toLowerCase();

export async function findInvitationMail(c: ImapLike, o: FindOptions): Promise<FoundMail> {
  const now = o.now ?? Date.now, sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const timeoutMs = o.timeoutMs ?? 120_000, pollMs = o.pollMs ?? 5_000, say = o.progress ?? (() => undefined);
  const skew = o.skewMs ?? 30_000, floor = new Date(o.since.getTime() - skew), deadline = now() + timeoutMs, seen = new Set<number>();
  const stats = { polls: 0, candidates: 0, old: 0, malformed: 0, wrongTo: 0, wrongFrom: 0, noLink: 0 };
  while (true) {
    stats.polls++;
    await c.noop?.().catch(() => undefined);
    // SINCE de IMAP solo tiene granularidad de día (y zona del servidor): se pide con un día de margen y el límite efectivo
    // (since menos la deriva de reloj tolerada) se aplica abajo con INTERNALDATE y la cabecera Date.
    const uids: number[] = (await c.search({ to: o.to, since: new Date(o.since.getTime() - 86_400_000) }, { uid: true })) || [];
    for (const uid of [...uids].sort((a, b) => b - a)) {
      if (seen.has(uid)) continue;
      const m = (await c.fetchOne(uid, { uid: true, source: true, envelope: true, internalDate: true }, { uid: true })) as Msg;
      if (!m || !m.envelope || !Buffer.isBuffer(m.source)) { stats.malformed++; say(`  uid ${uid}: respuesta incompleta (sin envelope o source); se reintentará`); continue; }
      stats.candidates++;
      const received = asDate(m.internalDate), header = asDate(m.envelope.date);
      const when = received && header ? new Date(Math.max(received.getTime(), header.getTime())) : (received ?? header);
      if (!when || when < floor) { stats.old++; seen.add(uid); continue; }
      const tos = (m.envelope.to ?? []).map((a) => lower(a.address));
      if (!tos.includes(lower(o.to))) { stats.wrongTo++; seen.add(uid); continue; }
      const from = lower(m.envelope.from?.[0]?.address);
      if (o.expectedFrom && from !== lower(o.expectedFrom)) { stats.wrongFrom++; seen.add(uid); continue; }
      const link = extractInvitationLink(m.source);
      if (!link) { stats.noLink++; seen.add(uid); continue; }
      say(`  correo localizado (uid ${uid}) tras ${stats.polls} consulta(s)`);
      return { link, from, to: lower(o.to), date: when, uid };
    }
    const left = deadline - now();
    say(`  búsqueda ${stats.polls}: ${uids.length} coincidencia(s) IMAP, ${stats.candidates} leídas, descartadas: ${stats.old} antiguas, ${stats.wrongTo} otro destinatario, ${stats.wrongFrom} otro remitente, ${stats.noLink} sin enlace, ${stats.malformed} incompletas; quedan ${Math.max(0, Math.round(left / 1000))}s`);
    if (left <= 0) break;
    await sleep(Math.min(pollMs, left));
  }
  throw new Error(`mail_not_delivered_within_${Math.round(timeoutMs / 1000)}s:${JSON.stringify(stats)}`);
}
