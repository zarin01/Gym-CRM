import { API_VERSION, type ApiErrorBody, type ApiErrorCode, type Me, type Meta, type Schedule } from "./types.ts";

export class ApiError extends Error {
  status: number;
  code: ApiErrorCode;
  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export type ApiClientOptions = {
  /** Origin of the web app, e.g. "https://app.example.com". No trailing path. */
  baseUrl: string;
  /**
   * Mobile: return the bearer token from secure storage. Browser: leave unset,
   * the session cookie is sent automatically (same origin).
   */
  getToken?: () => string | null | Promise<string | null>;
  /** Sent as X-App-Version so the server can see which builds are still in use. */
  appVersion?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

const isErrorBody = (v: unknown): v is ApiErrorBody =>
  !!v && typeof v === "object" && typeof (v as ApiErrorBody).error?.code === "string";

/** Typed client for /api/v1. No dependencies, works in browsers, Node and React Native. */
export function createApiClient(opts: ApiClientOptions) {
  const doFetch = opts.fetch ?? globalThis.fetch.bind(globalThis);
  // Trim trailing slashes with one scan, not a regex (linear on any input).
  let end = opts.baseUrl.length;
  while (end > 0 && opts.baseUrl[end - 1] === "/") end--;
  const base = `${opts.baseUrl.slice(0, end)}/api/${API_VERSION}`;

  async function get<T>(path: string, query?: Record<string, string | undefined>): Promise<T> {
    const url = new URL(base + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) url.searchParams.set(k, v);
    const headers: Record<string, string> = { accept: "application/json" };
    const token = await opts.getToken?.();
    if (token) headers.authorization = `Bearer ${token}`;
    if (opts.appVersion) headers["x-app-version"] = opts.appVersion;

    let res: Response;
    try {
      res = await doFetch(url, { headers, signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000) });
    } catch (err) {
      throw new ApiError(0, "internal", `Network error: ${(err as Error).message}`);
    }
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      if (isErrorBody(body)) throw new ApiError(res.status, body.error.code, body.error.message);
      throw new ApiError(res.status, "internal", `HTTP ${res.status}`);
    }
    return body as T;
  }

  return {
    meta: () => get<Meta>("/meta"),
    me: () => get<Me>("/me"),
    schedule: (slug: string, range: { from?: string; to?: string } = {}) =>
      get<Schedule>(`/gyms/${encodeURIComponent(slug)}/schedule`, range),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
