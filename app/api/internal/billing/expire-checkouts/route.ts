import "server-only";

import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { runExpireCheckouts } from "@/lib/billing/expire-checkouts-route";
import { createAdminClient } from "@/lib/supabase/admin";

function requireCronSecret(): string {
  const value = process.env.CRON_SECRET?.trim() ?? "";
  if (value.length < 32) {
    throw new Error("CRON_SECRET must contain at least 32 characters");
  }
  return value;
}

function authorized(request: NextRequest, secret: string): boolean {
  const expectedBytes = Buffer.from(`Bearer ${secret}`, "utf8");
  const actualBytes = Buffer.from(request.headers.get("authorization") ?? "", "utf8");

  if (expectedBytes.length !== actualBytes.length) {
    return false;
  }

  return timingSafeEqual(expectedBytes, actualBytes);
}

// Vercel Cron calls GET with `Authorization: Bearer ${CRON_SECRET}`.
export async function GET(request: NextRequest) {
  const log = (message: string, details: Record<string, unknown>) => {
    console.error(`[GET /api/internal/billing/expire-checkouts] ${message}`, details);
  };

  let cronSecret: string;
  try {
    cronSecret = requireCronSecret();
  } catch (error) {
    log("cron secret invalid", { message: error instanceof Error ? error.message : "unknown" });
    return NextResponse.json({ error: "Expiry job is not configured" }, { status: 500 });
  }

  if (!authorized(request, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const response = await runExpireCheckouts({
    rpc: (fn, args) => createAdminClient().rpc(fn, args),
    log,
  });

  return NextResponse.json(response.body, { status: response.status });
}
