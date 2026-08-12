import { cancelMerchantCheckout, getMerchantCheckout, updateMerchantCheckout } from "@/lib/acp";
import { jsonError, jsonOk } from "@/lib/http";

type Context = { params: Promise<{ merchantId: string; checkoutId: string }> };

export async function GET(_request: Request, context: Context) {
  try { const p = await context.params; return jsonOk(await getMerchantCheckout(p.merchantId, p.checkoutId)); } catch (error) { return jsonError(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const p = await context.params;
    const body = await request.json() as { items?: Array<{ sku: string; quantity: number }> };
    return jsonOk(await updateMerchantCheckout({ merchantId: p.merchantId, checkoutId: p.checkoutId, items: body.items ?? [] }));
  } catch (error) { return jsonError(error); }
}

export async function DELETE(_request: Request, context: Context) {
  try { const p = await context.params; return jsonOk(await cancelMerchantCheckout(p.merchantId, p.checkoutId)); } catch (error) { return jsonError(error); }
}
