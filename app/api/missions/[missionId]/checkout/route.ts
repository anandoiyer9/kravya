import { jsonError, jsonOk } from "@/lib/http";
import { createStripeCheckout } from "@/lib/stripe";

export async function POST(_request: Request, context: { params: Promise<{ missionId: string }> }) {
  try { return jsonOk(await createStripeCheckout((await context.params).missionId)); } catch (error) { return jsonError(error); }
}
