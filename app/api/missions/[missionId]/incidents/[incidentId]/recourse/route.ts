import { jsonError, jsonOk } from "@/lib/http";
import { authorizeRecourse } from "@/lib/workflow";

const actions = new Set(["seek_refund", "dispute_charge", "notify_publisher", "escalate"]);

export async function POST(
  request: Request,
  context: { params: Promise<{ missionId: string; incidentId: string }> },
) {
  try {
    const body = await request.json() as { action?: string; rationale?: string };
    if (!body.action || !actions.has(body.action)) throw new Error("recourse_action_invalid");
    const { missionId, incidentId } = await context.params;
    return jsonOk(await authorizeRecourse(
      missionId,
      incidentId,
      body.action as "seek_refund" | "dispute_charge" | "notify_publisher" | "escalate",
      body.rationale ?? "",
    ));
  } catch (error) {
    return jsonError(error);
  }
}
