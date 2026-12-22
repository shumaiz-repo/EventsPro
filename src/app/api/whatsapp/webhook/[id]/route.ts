import { route } from "@/lib/http";
import { receiveWebhook, verifyWebhook } from "@/lib/services/whatsapp";

// Meta calls this address. GET is its one-time check, POST carries replies and delivery updates.
export const GET = route<{ id: string }>(async (req, { id }) => {
  const challenge = await verifyWebhook(id, req.nextUrl.searchParams);
  return new Response(challenge ?? "Forbidden", { status: challenge ? 200 : 403, headers: { "content-type": "text/plain" } });
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  // The signature covers the exact bytes, so check it before reading the JSON.
  const ok = await receiveWebhook(id, await req.text(), req.headers.get("x-hub-signature-256"));
  return new Response(ok ? "OK" : "Forbidden", { status: ok ? 200 : 403 });
});
