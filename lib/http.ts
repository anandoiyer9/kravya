export function jsonOk(body: unknown, init?: ResponseInit) {
  return Response.json(body, { status: 200, ...init });
}

export function jsonCreated(body: unknown) {
  return Response.json(body, { status: 201 });
}

export function jsonError(error: unknown) {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code)
      : error instanceof Error
        ? error.message.split(":", 1)[0]
        : "internal_error";
  const message = error instanceof Error ? error.message : "Unexpected server error";
  const status =
    code.includes("not_found") ? 404 :
      code.includes("not_configured") || code.includes("not_enabled") ? 503 :
        code.includes("authority") || code.includes("signature") ? 403 :
          code.includes("invalid") || code.includes("required") || code.includes("mismatch") ? 400 : 409;
  return Response.json({ error: { code, message } }, { status });
}
