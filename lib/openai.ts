import { defaultHomeOfficeMandate, type Mandate } from "./contracts";
import { runtimeEnv } from "./runtime-env";

const PROMPT_VERSION = "kraya-mandate-2026-08-12.1";

const mandateSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Short customer-facing name for the purchase mission" },
    budgetCents: { type: "integer", description: "Maximum all-in budget in US cents" },
    currency: { type: "string", enum: ["usd"] },
    requiredCategories: {
      type: "array",
      items: { type: "string", enum: ["desk", "chair", "task_lamp", "rug"] },
    },
    deskMaxWidthInches: { type: "integer" },
    chairRequiresLumbarSupport: { type: "boolean" },
    preferredColors: { type: "array", items: { type: "string" } },
    prohibitedTerms: { type: "array", items: { type: "string" } },
    deliveryDeadline: { type: "string", description: "ISO-8601 timestamp" },
    allowSubstitutions: { type: "boolean" },
    materialChangeThresholdCents: { type: "integer" },
  },
  required: [
    "title",
    "budgetCents",
    "currency",
    "requiredCategories",
    "deskMaxWidthInches",
    "chairRequiresLumbarSupport",
    "preferredColors",
    "prohibitedTerms",
    "deliveryDeadline",
    "allowSubstitutions",
    "materialChangeThresholdCents",
  ],
  additionalProperties: false,
} as const;

export class ProviderUnavailableError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "ProviderUnavailableError";
  }
}

function validateMandate(value: unknown): Mandate {
  if (!value || typeof value !== "object") throw new Error("Mandate is not an object");
  const candidate = value as Record<string, unknown>;
  const requiredCategories = candidate.requiredCategories;
  const preferredColors = candidate.preferredColors;
  const prohibitedTerms = candidate.prohibitedTerms;
  const allowedCategories = new Set(["desk", "chair", "task_lamp", "rug"]);

  if (
    typeof candidate.title !== "string" ||
    typeof candidate.budgetCents !== "number" ||
    candidate.budgetCents < 1 ||
    candidate.currency !== "usd" ||
    !Array.isArray(requiredCategories) ||
    requiredCategories.length === 0 ||
    requiredCategories.some((category) => !allowedCategories.has(String(category))) ||
    typeof candidate.deskMaxWidthInches !== "number" ||
    typeof candidate.chairRequiresLumbarSupport !== "boolean" ||
    !Array.isArray(preferredColors) ||
    preferredColors.some((color) => typeof color !== "string") ||
    !Array.isArray(prohibitedTerms) ||
    prohibitedTerms.some((term) => typeof term !== "string") ||
    typeof candidate.deliveryDeadline !== "string" ||
    Number.isNaN(Date.parse(candidate.deliveryDeadline)) ||
    typeof candidate.allowSubstitutions !== "boolean" ||
    typeof candidate.materialChangeThresholdCents !== "number"
  ) {
    throw new Error("Mandate failed application validation");
  }

  return candidate as Mandate;
}

function outputText(response: Record<string, unknown>): string | null {
  if (typeof response.output_text === "string") return response.output_text;
  if (!Array.isArray(response.output)) return null;
  for (const item of response.output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (
        part &&
        typeof part === "object" &&
        (part as { type?: unknown }).type === "output_text" &&
        typeof (part as { text?: unknown }).text === "string"
      ) {
        return (part as { text: string }).text;
      }
    }
  }
  return null;
}

export type MandateResolution = {
  mandate: Mandate;
  providerMode: "openai-responses" | "deterministic-template";
  promptVersion: string;
  modelId: string | null;
  responseId: string | null;
};

export async function resolveMandate(args: {
  intent: string;
  template?: string;
}): Promise<MandateResolution> {
  if (args.template === "home-office") {
    return {
      mandate: defaultHomeOfficeMandate(),
      providerMode: "deterministic-template",
      promptVersion: "kraya-home-office-template@1",
      modelId: null,
      responseId: null,
    };
  }

  const env = runtimeEnv();
  if (!env.OPENAI_API_KEY) {
    throw new ProviderUnavailableError(
      "openai_not_configured",
      "Arbitrary natural-language mandates require an OpenAI API key. Use the versioned home-office template or configure the provider.",
    );
  }

  const model = env.OPENAI_MODEL || "gpt-5.6-luna";
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      store: false,
      reasoning: { effort: "none" },
      max_output_tokens: 1200,
      input: [
        {
          role: "system",
          content:
            "Translate the customer request into the supplied JSON schema. Preserve explicit constraints, use USD cents, choose only supported categories, and set a concrete future delivery timestamp. Do not infer consent to substitutions. Do not include contact, address, account, or payment data.",
        },
        { role: "user", content: args.intent },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "kraya_purchase_mandate",
          strict: true,
          schema: mandateSchema,
        },
      },
      metadata: { prompt_version: PROMPT_VERSION, workflow: "kraya-mandate" },
    }),
  });

  const body = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    throw new ProviderUnavailableError(
      "openai_request_failed",
      `Mandate provider returned HTTP ${response.status}`,
    );
  }
  if (body.status !== "completed") {
    throw new ProviderUnavailableError(
      "openai_response_incomplete",
      "Mandate provider did not return a completed response",
    );
  }
  const text = outputText(body);
  if (!text) {
    throw new ProviderUnavailableError(
      "openai_output_missing",
      "Mandate provider returned no structured output",
    );
  }

  return {
    mandate: validateMandate(JSON.parse(text)),
    providerMode: "openai-responses",
    promptVersion: PROMPT_VERSION,
    modelId: typeof body.model === "string" ? body.model : model,
    responseId: typeof body.id === "string" ? body.id : null,
  };
}
