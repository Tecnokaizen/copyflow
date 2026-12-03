// Test only. Shared by the receipt route tests (FIN-07).
import assert from "node:assert/strict";

import { ALL_WITNESSES } from "./receipt-pdf/fixture";

const ORDER_ID = "6f1c2f8e-1b2a-4c3d-9e4f-0a1b2c3d4e5f";

export function assertAmountsUnavailablePage(response: Response, body: string) {
  assert.equal(response.headers.get("Content-Type"), "text/html; charset=utf-8");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Retry-After"), "5");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.ok(body.includes("No se pudieron leer los importes del pedido. Puedes reintentar."));
  assert.match(body, /<a href="">Reintentar<\/a>/);
  assert.equal(/<script|<link|<img|<iframe|<style|style=|src=|https?:\/\//i.test(body), false, "no scripts, resources or inline styles");
  assert.equal(body.startsWith("%PDF"), false);
  for (const text of [...ALL_WITNESSES, "S4C-0020", "Cliente Uno", "Taller Norte", "643", "540", "102", "tenant-a", ORDER_ID]) {
    assert.equal(body.includes(text), false, text);
  }
}

