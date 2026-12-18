type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function readApiResponse<T extends JsonObject>(
  response: Response,
  fallbackMessage: string
): Promise<T> {
  const text = await response.text();
  let payload: unknown;

  if (text.trim()) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (!response.ok) throw new Error(`${fallbackMessage} (HTTP ${response.status})`);
      throw new Error("The server returned an invalid response. Please try again.");
    }
  }

  if (!response.ok) {
    const message = isJsonObject(payload) && typeof payload.error === "string" ? payload.error : fallbackMessage;
    throw new Error(message);
  }
  if (!text.trim() || !isJsonObject(payload)) {
    throw new Error("The server returned an empty or invalid response. Please try again.");
  }

  return payload as T;
}
