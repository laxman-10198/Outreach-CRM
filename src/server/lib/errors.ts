import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, details);
export const unauthorized = (msg = "Not authenticated") => new HttpError(401, msg);
export const forbidden = (msg = "You don't have permission to do that") => new HttpError(403, msg);
export const notFound = (msg = "Not found") => new HttpError(404, msg);
export const conflict = (msg: string) => new HttpError(409, msg);
export const tooMany = (msg = "Too many requests, slow down") => new HttpError(429, msg);

/** Errors from third-party providers. `retryable` drives queue retry behaviour. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public retryable: boolean,
    public code?: string | number,
  ) {
    super(message);
  }
}

export function toErrorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return Response.json({ error: err.message, details: err.details }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return Response.json(
      { error: "Validation failed", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 422 },
    );
  }
  if (err instanceof ProviderError) {
    return Response.json({ error: err.message, code: err.code }, { status: 502 });
  }
  // Malformed ObjectId in a URL param or filter
  if (typeof err === "object" && err && (err as { name?: string }).name === "CastError") {
    return Response.json({ error: "Invalid id" }, { status: 400 });
  }
  // Duplicate key from a unique index
  if (typeof err === "object" && err && "code" in err && (err as { code: number }).code === 11000) {
    return Response.json({ error: "A record with these details already exists" }, { status: 409 });
  }
  console.error("[api] unhandled error", err);
  return Response.json({ error: "Something went wrong" }, { status: 500 });
}
