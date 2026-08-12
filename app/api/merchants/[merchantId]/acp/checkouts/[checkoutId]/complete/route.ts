import { completeMerchantCheckout } from "@/lib/acp";
import { jsonError, jsonOk } from "@/lib/http";

export async function POST(request: Request, context: { params: Promise<{ merchantId: string; checkoutId: string }> }) {
  try {
    const p = await context.params;
    const body = await request.json() as { shared_payment_granted_token?: string };
    return jsonOk(await completeMerchantCheckout({
      merchantId: p.merchantId,
      checkoutId: p.checkoutId,
      sharedPaymentToken: body.shared_payment_granted_token ?? "",
    }));
  } catch (error) { return jsonError(error); }
}
