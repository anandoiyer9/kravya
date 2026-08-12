import { approveMission } from "@/lib/workflow";
import { jsonError, jsonOk } from "@/lib/http";

export async function POST(_request: Request, context: { params: Promise<{ missionId: string }> }) {
  try { return jsonOk(await approveMission((await context.params).missionId)); } catch (error) { return jsonError(error); }
}
