import { createMission, listMissions } from "@/lib/workflow";
import { jsonCreated, jsonError, jsonOk } from "@/lib/http";

export async function GET() {
  try { return jsonOk(await listMissions()); } catch (error) { return jsonError(error); }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { intent?: string; template?: string };
    return jsonCreated(await createMission({ intent: body.intent ?? "", template: body.template }));
  } catch (error) { return jsonError(error); }
}
