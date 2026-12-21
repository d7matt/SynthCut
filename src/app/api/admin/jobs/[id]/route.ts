import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionCookie } from "@/lib/auth/admin-session";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function isAuthorizedOperator(request: Request): Promise<{ ok: boolean; status: number; error: string }> {
  if (!process.env.SYNTHCUT_ADMIN_COOKIE_SECRET) {
    return { ok: false, status: 503, error: "Session auth is not configured" };
  }

  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!verifyAdminSessionCookie(rawCookie)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const originHeader = request.headers.get("origin");
  if (originHeader && originHeader !== new URL(request.url).origin) {
    return { ok: false, status: 403, error: "Forbidden origin" };
  }

  return { ok: true, status: 200, error: "" };
}

async function forwardMutation(
  request: Request,
  context: { params: Promise<{ id: string }> },
  method: "PATCH" | "DELETE"
) {
  const auth = await isAuthorizedOperator(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid job id" }, { status: 400 });
  }

  const token = process.env.SYNTHCUT_ADMIN_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "Mutation auth is not configured" }, { status: 503 });
  }

  const origin = new URL(request.url).origin;
  const rawBody = method === "PATCH" ? await request.text() : undefined;

  const upstream = await fetch(`${origin}/api/jobs/${id}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(method === "PATCH"
        ? { "Content-Type": request.headers.get("content-type") ?? "application/json" }
        : {}),
    },
    body: rawBody,
    cache: "no-store",
  });

  const text = await upstream.text();
  return new NextResponse(text, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return forwardMutation(request, context, "PATCH");
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return forwardMutation(request, context, "DELETE");
}
