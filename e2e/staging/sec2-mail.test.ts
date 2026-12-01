import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { createRequire } from "node:module";
import { decodeQuotedPrintable, extractInvitationLink, findInvitationMail } from "./sec2-mail";

const TARGET = "owner+sec2-a-1a2b3c4d@example.org";
const LINK = "https://app-git-branch-x.vercel.app/invitations/accept?token=AbC123_-xyz&tenant=sec2-1a2b3c4d";
const SINCE = new Date("2026-12-01T13:00:00Z");

// ---------- MIME / quoted-printable ----------
test("quoted-printable: saltos blandos, =3D y bytes UTF-8", () => {
  assert.equal(decodeQuotedPrintable("a=3Db=\r\nc =C3=A9").toString("utf8"), "a=bc é");
});
const qpHtml = `<a href=3D"https://app-git-branch-x.vercel.app/invitations/accept?token=3DAbC123=\r\n_-xyz&amp;tenant=3Dsec2-1a2b3c4d">Aceptar</a>`;
const multipart = (html: string) => Buffer.from([
  "From: Gestcopy <sec2-testing@example.net>", "To: " + TARGET, "Subject: =?UTF-8?B?SW52aXRhY2nDs24=?=", "MIME-Version: 1.0",
  'Content-Type: multipart/alternative; boundary="b1"', "", "--b1", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: quoted-printable", "",
  "Sin enlace aqui", "--b1", "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: quoted-printable", "", html, "--b1--", "",
].join("\r\n"));
test("extracción del enlace en multipart con HTML quoted-printable y &amp;", () => { assert.equal(extractInvitationLink(multipart(qpHtml)), LINK); });
test("extracción en texto base64 de una sola parte", () => {
  const raw = Buffer.from(["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", Buffer.from(`Hola ${LINK} fin`).toString("base64").replace(/(.{20})/g, "$1\r\n"), ""].join("\r\n"));
  assert.equal(extractInvitationLink(raw), LINK);
});
test("sin enlace de invitación → undefined", () => { assert.equal(extractInvitationLink(Buffer.from("Subject: x\r\n\r\nhttps://example.org/otra")), undefined); });

// ---------- cliente falso: respuestas incompletas ----------
test("fetchOne devuelve false / sin envelope / sin source: no lanza, descarta y agota el plazo con diagnóstico", async () => {
  let t = 0; const log: string[] = [];
  const responses = [false, {}, { envelope: { date: new Date() } }, undefined];
  const c = { search: async () => [5, 6, 7, 8], fetchOne: async (uid: number) => responses[uid - 5], noop: async () => undefined };
  await assert.rejects(findInvitationMail(c, { to: TARGET, since: SINCE, timeoutMs: 10_000, pollMs: 5_000, now: () => t, sleep: async (ms) => { t += ms; }, progress: (m) => log.push(m) }),
    (e: Error) => e.message.startsWith("mail_not_delivered_within_10s:") && Number(/"malformed":(\d+)/.exec(e.message)?.[1]) >= 8);
  assert.ok(log.some((l) => l.includes("incompleta")));
});

// ---------- servidor IMAP de prueba (protocolo real; ImapFlow real como cliente) ----------
type M = { uid: number; to: string; from: string; date: Date; raw: Buffer; visibleAfterSearch?: number };
const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const idate = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}-${mon[d.getUTCMonth()]}-${d.getUTCFullYear()} ${d.toISOString().slice(11, 19)} +0000`;
const q = (s: string) => `"${s.replace(/(["\\])/g, "\\$1")}"`;
const addr = (a: string) => `((NIL NIL ${q(a.split("@")[0])} ${q(a.split("@")[1])}))`;
const mk = (to: string, from: string, body: string, subj = "Invitacion") => Buffer.from([`From: ${from}`, `To: ${to}`, `Subject: ${subj}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", body, ""].join("\r\n"));

function startServer(messages: M[]) {
  let searches = 0; const cmds: string[] = [];
  const server = net.createServer((s) => {
    s.write("* OK IMAP4rev1 test server\r\n");
    let buf = Buffer.alloc(0);
    const visible = () => messages.filter((m) => (m.visibleAfterSearch ?? 0) < searches || (m.visibleAfterSearch ?? 0) === 0).sort((a, b) => a.uid - b.uid);
    const handle = (tag: string, line: string) => {
      cmds.push(line.split(" ").slice(0, 3).join(" "));
      const u = line.toUpperCase();
      if (u.startsWith("CAPABILITY")) return s.write(`* CAPABILITY IMAP4rev1 UIDPLUS\r\n${tag} OK done\r\n`);
      if (u.startsWith("ID")) return s.write(`* ID NIL\r\n${tag} OK done\r\n`);
      if (u.startsWith("LOGIN")) return s.write(`${tag} OK [CAPABILITY IMAP4rev1 UIDPLUS] ok\r\n`);
      if (u.startsWith("NAMESPACE")) return s.write(`* NAMESPACE (("" "/")) NIL NIL\r\n${tag} OK done\r\n`);
      if (u.startsWith("LIST")) return s.write(`* LIST (\\HasNoChildren) "/" "INBOX"\r\n${tag} OK done\r\n`);
      if (u.startsWith("SELECT") || u.startsWith("EXAMINE")) {
        const v = visible(); return s.write(`* ${v.length} EXISTS\r\n* 0 RECENT\r\n* OK [UIDVALIDITY 1]\r\n* OK [UIDNEXT ${Math.max(0, ...messages.map((m) => m.uid)) + 1}]\r\n* FLAGS (\\Seen)\r\n${tag} OK [READ-WRITE] selected\r\n`);
      }
      if (u.startsWith("NOOP") || u.startsWith("CLOSE") || u.startsWith("UNSELECT")) return s.write(`${tag} OK done\r\n`);
      if (u.startsWith("LOGOUT")) { s.write(`* BYE\r\n${tag} OK bye\r\n`); return s.end(); }
      const sm = /^UID SEARCH (.*)$/i.exec(line);
      if (sm) {
        searches++;
        const to = /TO (?:"((?:[^"\\]|\\.)*)"|(\S+))/i.exec(sm[1]);
        const toV = to?.[1] ?? to?.[2];
        const sd = /SINCE (\d{1,2})-(\w{3})-(\d{4})/i.exec(sm[1]);
        const day = sd ? Date.UTC(+sd[3], mon.indexOf(sd[2][0].toUpperCase() + sd[2].slice(1).toLowerCase()), +sd[1]) : 0;
        const hits = visible().filter((m) => (!toV || m.to.toLowerCase().includes(toV.toLowerCase())) && Date.UTC(m.date.getUTCFullYear(), m.date.getUTCMonth(), m.date.getUTCDate()) >= day);
        return s.write(`* SEARCH ${hits.map((m) => m.uid).join(" ")}\r\n${tag} OK done\r\n`.replace("SEARCH \r", "SEARCH\r"));
      }
      const fm = /^UID FETCH (\S+) \((.*)\)$/i.exec(line);
      if (fm) {
        const want = fm[1].split(",").map(Number); const seq = visible();
        for (const uid of want) {
          const i = seq.findIndex((m) => m.uid === uid); if (i < 0) continue;
          const m = seq[i]; const items: string[] = [`UID ${m.uid}`];
          if (/INTERNALDATE/i.test(fm[2])) items.push(`INTERNALDATE "${idate(m.date)}"`);
          if (/ENVELOPE/i.test(fm[2])) items.push(`ENVELOPE (${q(m.date.toUTCString())} NIL ${addr(m.from)} ${addr(m.from)} ${addr(m.from)} ${addr(m.to)} NIL NIL NIL NIL)`);
          const body = /BODY(\.PEEK)?\[\]/i.test(fm[2]) ? ` BODY[] {${m.raw.length}}\r\n` : "";
          s.write(`* ${i + 1} FETCH (${items.join(" ")}${body}`); if (body) s.write(m.raw); s.write(")\r\n");
        }
        return s.write(`${tag} OK done\r\n`);
      }
      s.write(`${tag} BAD unsupported: ${line.slice(0, 40)}\r\n`);
    };
    s.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        const i = buf.indexOf("\r\n"); if (i < 0) return;
        const line = buf.subarray(0, i).toString("latin1"); buf = buf.subarray(i + 2);
        const sp = line.indexOf(" "); handle(line.slice(0, sp), line.slice(sp + 1));
      }
    });
  });
  return new Promise<{ port: number; close: () => void; cmds: string[] }>((res) => server.listen(0, "127.0.0.1", () => res({ port: (server.address() as net.AddressInfo).port, close: () => server.close(), cmds })));
}

const toolsDir = process.env.SEC2_TOOLS_DIR;
const hasImapFlow = (() => { try { createRequire(`${toolsDir}/package.json`)("imapflow"); return true; } catch { return false; } })();
const itImap = hasImapFlow ? test : test.skip; // ImapFlow no es dependencia del repo: se instala en el directorio temporal del lanzador
const clientFor = async (port: number) => {
  const { imapClient } = await import("./sec2-imap");
  const c = imapClient({ host: "127.0.0.1", port, secure: false, user: "u", pass: "p", toolsDir });
  await c.connect(); const lock = await c.getMailboxLock("INBOX");
  return { c, done: async () => { lock.release(); await c.logout(); } };
};
const minus = (min: number) => new Date(SINCE.getTime() + min * 60_000);
const inbox = (): M[] => [
  { uid: 3, to: TARGET, from: "sec2-testing@example.net", date: minus(-1500), raw: mk(TARGET, "sec2-testing@example.net", "viejo https://app-git-branch-x.vercel.app/invitations/accept?token=OLD&tenant=old") },
  { uid: 4, to: TARGET, from: "sec2-testing@example.net", date: minus(-30), raw: mk(TARGET, "sec2-testing@example.net", "mismo dia, anterior https://app-git-branch-x.vercel.app/invitations/accept?token=SAMEDAYOLD&tenant=old") },
  { uid: 7, to: "otra@example.org", from: "sec2-testing@example.net", date: minus(1), raw: mk("otra@example.org", "sec2-testing@example.net", "https://app-git-branch-x.vercel.app/invitations/accept?token=OTHER&tenant=x") },
  { uid: 9, to: "x" + TARGET, from: "sec2-testing@example.net", date: minus(2), raw: mk("x" + TARGET, "sec2-testing@example.net", "https://app-git-branch-x.vercel.app/invitations/accept?token=SUPERSTRING&tenant=x") },
  { uid: 15, to: TARGET, from: "intruso@example.net", date: minus(3), raw: mk(TARGET, "intruso@example.net", "https://app-git-branch-x.vercel.app/invitations/accept?token=WRONGFROM&tenant=x") },
  { uid: 21, to: TARGET, from: "sec2-testing@example.net", date: minus(4), raw: multipart(qpHtml) },
  { uid: 40, to: TARGET, from: "sec2-testing@example.net", date: minus(5), raw: mk(TARGET, "sec2-testing@example.net", "sin enlace") },
];

itImap("regresión: el código anterior (search sin uid:true) falla con este servidor, como en el run 6f85f537", async () => {
  const srv = await startServer(inbox()); const { c, done } = await clientFor(srv.port);
  try {
    const seqs: number[] = await c.search({ to: TARGET, since: SINCE }); // sin { uid: true } → números de secuencia
    const m = await c.fetchOne(seqs[seqs.length - 1], { source: true, envelope: true }, { uid: true });
    assert.ok(!m || !m.envelope, "con secuencias tratadas como UID no existe el mensaje (el anterior acceso a envelope.date lanzaba TypeError)");
  } finally { await done(); srv.close(); }
});
itImap("ImapFlow real: UIDs no consecutivos, correos anteriores, otro destinatario/remitente, MIME → enlace correcto", async () => {
  const srv = await startServer(inbox()); const { c, done } = await clientFor(srv.port); const log: string[] = [];
  try {
    const r = await findInvitationMail(c, { to: TARGET, since: SINCE, expectedFrom: "SEC2-testing@example.net", pollMs: 10, timeoutMs: 3000, progress: (m) => log.push(m) });
    assert.equal(r.link, LINK); assert.equal(r.uid, 21); assert.equal(r.from, "sec2-testing@example.net"); assert.equal(r.to, TARGET);
    assert.ok(srv.cmds.some((x) => /^UID SEARCH/i.test(x)) && srv.cmds.some((x) => /^UID FETCH/i.test(x)), "debe usar UID SEARCH + UID FETCH");
  } finally { await done(); srv.close(); }
});
itImap("ImapFlow real: el correo llega tras varias consultas (sondeo con progreso)", async () => {
  const msgs = inbox().map((m) => (m.uid === 21 ? { ...m, visibleAfterSearch: 3 } : m)); // aparece en la 4.ª búsqueda
  const srv = await startServer(msgs); const { c, done } = await clientFor(srv.port); const log: string[] = [];
  try {
    const r = await findInvitationMail(c, { to: TARGET, since: SINCE, expectedFrom: "sec2-testing@example.net", pollMs: 10, timeoutMs: 5000, progress: (m) => log.push(m) });
    assert.equal(r.link, LINK);
    assert.ok(log.filter((l) => l.includes("búsqueda")).length >= 3, "mensajes de progreso por consulta");
  } finally { await done(); srv.close(); }
});
itImap("ImapFlow real: sin correo válido → agota el plazo con diagnóstico y sin devolver enlaces de otros", async () => {
  const msgs = inbox().filter((m) => m.uid !== 21);
  const srv = await startServer(msgs); const { c, done } = await clientFor(srv.port);
  try {
    await assert.rejects(findInvitationMail(c, { to: TARGET, since: SINCE, expectedFrom: "sec2-testing@example.net", pollMs: 10, timeoutMs: 400 }),
      (e: Error) => e.message.startsWith("mail_not_delivered_within_") && e.message.includes('"old":2') && e.message.includes('"wrongTo":1') && e.message.includes('"wrongFrom":1') && e.message.includes('"noLink":1'));
  } finally { await done(); srv.close(); }
});
itImap("ImapFlow real: un segundo correo al mismo destinatario respeta el nuevo límite temporal", async () => {
  const second = { uid: 50, to: TARGET, from: "sec2-testing@example.net", date: minus(10), raw: mk(TARGET, "sec2-testing@example.net", "https://app-git-branch-x.vercel.app/invitations/accept?token=SECOND&tenant=sec2-1a2b3c4d") };
  const srv = await startServer([...inbox(), second]); const { c, done } = await clientFor(srv.port);
  try {
    const r = await findInvitationMail(c, { to: TARGET, since: minus(8), pollMs: 10, timeoutMs: 1000 });
    assert.equal(r.uid, 50); assert.match(r.link, /token=SECOND/);
  } finally { await done(); srv.close(); }
});
itImap("ImapFlow real: tolera 30 s de deriva de reloj pero no admite un correo más antiguo (reenvío S4)", async () => {
  const mail = (uid: number, date: Date, tok: string) => ({ uid, to: TARGET, from: "sec2-testing@example.net", date, raw: mk(TARGET, "sec2-testing@example.net", `https://app-git-branch-x.vercel.app/invitations/accept?token=${tok}&tenant=t`) });
  const srv = await startServer([mail(1, new Date(SINCE.getTime() - 62_000), "FIRST")]); const { c, done } = await clientFor(srv.port);
  try {
    await assert.rejects(findInvitationMail(c, { to: TARGET, since: SINCE, pollMs: 10, timeoutMs: 200 }), /mail_not_delivered/); // primer correo, 62 s antes: no vale
  } finally { await done(); srv.close(); }
  const srv2 = await startServer([mail(1, new Date(SINCE.getTime() - 62_000), "FIRST"), mail(2, new Date(SINCE.getTime() - 20_000), "SKEWED")]); const k = await clientFor(srv2.port);
  try { assert.match((await findInvitationMail(k.c, { to: TARGET, since: SINCE, pollMs: 10, timeoutMs: 500 })).link, /token=SKEWED/); } finally { await k.done(); srv2.close(); }
});
