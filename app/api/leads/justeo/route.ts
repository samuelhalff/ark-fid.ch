import { createJusteoWebhookHandler } from "@/src/lib/justeo-webhook";
import {
  createOdooWebsiteLead,
  findLeadByExternalRef,
  isOdooConfigured,
  isSkippedInternalEmail,
} from "@/src/lib/odoo/leads";

export const runtime = "nodejs";
export const revalidate = 0;

// Formspark webhook for the justeo.ch request form (see src/lib/justeo-webhook.ts).
const handler = createJusteoWebhookHandler({
  secret: () => process.env.JUSTEO_FORMSPARK_WEBHOOK_SECRET || "",
  isDuplicate: (submissionId) => findLeadByExternalRef(submissionId),
  createLead: async (input) => {
    // Without Odoo the delivery must stay queued at Formspark, not be acknowledged.
    if (!isOdooConfigured()) throw new Error("odoo_not_configured");
    if (isSkippedInternalEmail(input.email)) return "skipped";
    const id = await createOdooWebsiteLead(input);
    if (!id || !Number.isFinite(id)) throw new Error("odoo_lead_missing");
    return "created";
  },
});

export async function POST(request: Request) {
  return handler(request);
}
