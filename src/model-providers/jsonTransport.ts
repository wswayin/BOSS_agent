export interface JsonRequest {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

export interface JsonTransport {
  postJson: (request: JsonRequest) => Promise<unknown>;
}

export interface FetchJsonTransportOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class JsonTransportError extends Error {
  readonly status?: number;
  readonly statusText?: string;
  readonly url: string;

  constructor(message: string, options: { url: string; status?: number; statusText?: string }) {
    super(message);
    this.name = "JsonTransportError";
    this.url = options.url;
    this.status = options.status;
    this.statusText = options.statusText;
  }
}

export class FetchJsonTransport implements JsonTransport {
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: FetchJsonTransportOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async postJson(request: JsonRequest): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(request.url, {
        method: "POST",
        headers: request.headers,
        body: JSON.stringify(request.body),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new JsonTransportError(`JSON transport request failed with HTTP ${response.status}.`, {
          url: request.url,
          status: response.status,
          statusText: response.statusText
        });
      }

      return response.json();
    } catch (error) {
      if (error instanceof JsonTransportError) {
        throw error;
      }

      if (isAbortError(error)) {
        throw new JsonTransportError(`JSON transport request timed out after ${this.timeoutMs} ms.`, {
          url: request.url
        });
      }

      throw new JsonTransportError("JSON transport request failed before receiving a response.", {
        url: request.url
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

export class MockJsonTransport implements JsonTransport {
  readonly requests: JsonRequest[] = [];
  private readonly responses: unknown[];

  constructor(responses: unknown[]) {
    this.responses = [...responses];
  }

  async postJson(request: JsonRequest): Promise<unknown> {
    this.requests.push(request);
    const response = this.responses.shift();

    if (!response) {
      throw new Error("MockJsonTransport has no queued response.");
    }

    return response;
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
