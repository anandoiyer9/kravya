import { jsonError, jsonOk } from "@/lib/http";
import { rewriteOperatorCaseFile } from "@/lib/workflow";

export async function POST(
  _request: Request,
  context: { params: Promise<{ missionId: string }> },
) {
  try {
    const { missionId } = await context.params;
    return jsonOk(await rewriteOperatorCaseFile(missionId));
  } catch (error) {
    return jsonError(error);
  }
}
