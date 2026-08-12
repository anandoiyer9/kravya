import { getMerchantCatalog } from "@/lib/acp";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET(_request: Request, context: { params: Promise<{ merchantId: string }> }) {
  try { return jsonOk(await getMerchantCatalog((await context.params).merchantId)); } catch (error) { return jsonError(error); }
}
