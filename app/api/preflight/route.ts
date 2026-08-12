import { getRuntimeStatus } from "@/lib/stripe";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET() {
  try { return jsonOk(await getRuntimeStatus()); } catch (error) { return jsonError(error); }
}
