import { NextResponse } from "next/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function forwardMutation(
  request: Request,
  context: { params: Promise<{ id: string }> },
  method: "PATCH" | "DELETE"
) {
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
