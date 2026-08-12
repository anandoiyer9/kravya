import { jsonError, jsonOk } from "@/lib/http";
import { createIncident } from "@/lib/workflow";

export async function POST(request: Request, context: { params: Promise<{ missionId: string }> }) {
  try {
    const body = await request.json() as { kind?: string };
    return jsonOk(await createIncident((await context.params).missionId, body.kind ?? ""));
  } catch (error) { return jsonError(error); }
}
