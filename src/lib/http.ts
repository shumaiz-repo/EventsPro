import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";

/** An error with an HTTP status and a stable code the UI can switch on. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const errors = {
  unauthorized: () => new ApiError(401, "UNAUTHORIZED", "Please sign in."),
  forbidden: (message = "You do not have permission to do this.", code = "FORBIDDEN") =>
    new ApiError(403, code, message),
  notFound: (message = "Not found.") => new ApiError(404, "NOT_FOUND", message),
  invalid: (message: string, extra?: Record<string, unknown>) =>
    new ApiError(422, "INVALID", message, extra),
};

export function zodMessage(e: ZodError): string {
  const first = e.issues[0];
  if (!first) return "Invalid input.";
  const path = first.path.join(".");
  return path ? `${path}: ${first.message}` : first.message;
}

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof ApiError) {
    return NextResponse.json({ code: e.code, message: e.message, ...e.extra }, { status: e.status });
  }
  if (e instanceof ZodError) {
    return NextResponse.json(
      { code: "INVALID", message: zodMessage(e), issues: e.issues },
      { status: 422 },
    );
  }
  console.error(e);
  return NextResponse.json(
    { code: "SERVER_ERROR", message: "Something went wrong. Please try again." },
    { status: 500 },
  );
}

type Ctx<P> = { params: Promise<P> };

/** Wraps a route handler: turns thrown errors into JSON responses. */
export function route<P extends Record<string, string> = Record<string, never>>(
  fn: (req: NextRequest, params: P) => Promise<unknown>,
) {
  return async (req: NextRequest, ctx: Ctx<P>): Promise<Response> => {
    try {
      const params = ctx?.params ? await ctx.params : ({} as P);
      const result = await fn(req, params);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function requireFunctionId(req: NextRequest): string {
  const id = req.nextUrl.searchParams.get("functionId");
  if (!id) throw new ApiError(400, "MISSING_FUNCTION_ID", "functionId is required.");
  return id;
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "BAD_JSON", "Request body must be JSON.");
  }
}
