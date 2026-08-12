import { jsonError, jsonOk } from "@/lib/http";
import { ingestStripeWebhook } from "@/lib/stripe";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("stripe-signature") ?? "";
    return jsonOk(await ingestStripeWebhook(rawBody, signature));
  } catch (error) { return jsonError(error); }
}
