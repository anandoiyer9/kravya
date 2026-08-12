import { getMissionView } from "@/lib/workflow";
import { jsonError, jsonOk } from "@/lib/http";

export async function GET(_request: Request, context: { params: Promise<{ missionId: string }> }) {
  try { return jsonOk(await getMissionView((await context.params).missionId)); } catch (error) { return jsonError(error); }
}
