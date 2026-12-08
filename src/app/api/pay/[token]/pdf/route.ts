import { open } from "@/server/lib/api";
import { clientIp, rateLimit } from "@/server/lib/rate-limit";
import { invoiceFromPayLink, invoicePdf } from "@/server/services/billing.service";

export const GET = open<{ token: string }>(async ({ req, params }) => {
  await rateLimit(`pay-pdf:${clientIp(req.headers)}`, 30, 60);
  const { inv } = await invoiceFromPayLink(params.token);
  return new Response(Buffer.from(await invoicePdf(inv)), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${inv.number}.pdf"`, "Cache-Control": "private, no-store" },
  });
});
