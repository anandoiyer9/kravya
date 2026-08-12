import { createMerchantCheckout } from "@/lib/acp";
import { jsonCreated, jsonError } from "@/lib/http";

export async function POST(request: Request, context: { params: Promise<{ merchantId: string }> }) {
  try {
    const body = await request.json() as { missionId?: string; items?: Array<{ sku: string; quantity: number }> };
    return jsonCreated(await createMerchantCheckout({
      merchantId: (await context.params).merchantId,
      missionId: body.missionId,
      items: body.items ?? [],
    }));
  } catch (error) { return jsonError(error); }
}
