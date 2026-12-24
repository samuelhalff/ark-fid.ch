import type { NextResponse } from "next/server";
import { admitStaffRequest } from "../../kyc-questionnaire/server/signature";
import { errorResponse, json, tokenSecret } from "./http";
import { fileLedger } from "./ledger";
import { appCampaignDeps, taxApiKeys, type StaffDeps } from "./staff";
import { getStorage } from "./storage";

/**
 * Signed server-to-server routes for Cadence (/api/tax-questionnaire/staff/*): the KYC signature
 * (x-kyc-* headers, five-minute window, single-use nonce, Idempotency-Key on POST) checked against
 * TAX_QF_API_KEYS only. No request content is logged.
 */
export type StaffContext = { keyId: string; body: Record<string, unknown>; idempotencyKey: string; payloadHash: string; deps: StaffDeps };

const env = (name: string) => (process.env[name] || "").trim();

export function staffDeps(): StaffDeps {
  const storage = getStorage();
  const ledger = fileLedger(storage);
  return { campaign: appCampaignDeps(storage, ledger), storage, ledger, origin: env("TAX_QF_PUBLIC_ORIGIN") || "https://tax.ark-fid.ch", now: () => new Date() };
}

export async function staffRoute(request: Request, handler: (ctx: StaffContext) => Promise<NextResponse>): Promise<NextResponse> {
  if (!tokenSecret()) return json({ error: "missing_configuration" }, 500);
  const verified = await admitStaffRequest(request, taxApiKeys(), "tax");
  if (!verified.ok) return json({ error: verified.error, ...(verified.reason ? { reason: verified.reason } : {}) }, verified.status, verified.retryAfterSeconds ? { "Retry-After": `${verified.retryAfterSeconds}` } : {});
  try {
    return await handler({ keyId: verified.keyId, body: verified.body, idempotencyKey: verified.idempotencyKey, payloadHash: verified.payloadHash, deps: staffDeps() });
  } catch (error) {
    return errorResponse(error, "staff");
  }
}
