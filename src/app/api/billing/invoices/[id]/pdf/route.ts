import { authed } from "@/server/lib/api";
import { invoiceFor, invoicePdf } from "@/server/services/billing.service";

export const GET = authed<{ id: string }>({ role: "COMPANY_ADMIN" }, async ({ req, user, params }) => {
  const inv = await invoiceFor(user, params.id);
  const pdf = await invoicePdf(inv);
  const inline = new URL(req.url).searchParams.get("view") === "1";
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${inv.number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
});
