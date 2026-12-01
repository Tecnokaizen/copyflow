/**
 * SEC-2 · carga y comprobación de imapflow (instalado por el lanzador en un directorio temporal, fuera de package.json).
 * La importación dinámica de una ruta de directorio no funciona en ESM (ERR_UNSUPPORTED_DIR_IMPORT): se resuelve con
 * createRequire anclado al package.json del directorio de herramientas.
 */
import { createRequire } from "node:module";

export type ImapOptions = { host: string; user: string; pass: string; port?: number; secure?: boolean; toolsDir?: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- imapflow se carga en tiempo de ejecución
export function loadImapFlow(toolsDir?: string): any {
  const anchor = toolsDir ? `${toolsDir.replace(/\/$/, "")}/package.json` : `${process.cwd()}/package.json`;
  return createRequire(anchor)("imapflow").ImapFlow;
}

export function imapClient(o: ImapOptions) {
  const ImapFlow = loadImapFlow(o.toolsDir);
  return new ImapFlow({ host: o.host, port: o.port ?? 993, secure: o.secure ?? true, auth: { user: o.user, pass: o.pass }, logger: false });
}

const detail = (e: unknown) => {
  const x = e as { name?: string; code?: string; responseText?: string; authenticationFailed?: boolean; message?: string } | null;
  return [x?.name, x?.code, x?.authenticationFailed ? "authenticationFailed" : "", x?.responseText, x?.message].filter(Boolean).join("|").slice(0, 240);
};

/** Carga, conexión TLS, autenticación y apertura de INBOX; no lee ni modifica mensajes. */
export async function imapPreflight(o: ImapOptions): Promise<void> {
  let c;
  try { c = imapClient(o); } catch (e) { throw new Error(`imap_load:${detail(e)}`); }
  try {
    await c.connect();
    const lock = await c.getMailboxLock("INBOX");
    lock.release();
  } catch (e) { throw new Error(`imap_preflight:${detail(e)}`); }
  finally { await c.logout().catch(() => undefined); }
}
