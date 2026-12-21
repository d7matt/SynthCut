import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("brands")
      .select("id, name, default_language, created_at")
      .order("created_at", { ascending: false })
      .limit(25);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ brands: data ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load brands";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name?: string;
      defaultLanguage?: "en" | "lg" | "sw";
      ownerId?: string;
    };

    const name = body.name?.trim();
    if (!name) {
      return NextResponse.json({ error: "Brand name is required" }, { status: 400 });
    }

    const ownerId =
      body.ownerId && UUID_RE.test(body.ownerId)
        ? body.ownerId
        : "00000000-0000-0000-0000-000000000001";
    const defaultLanguage =
      body.defaultLanguage === "lg" || body.defaultLanguage === "sw"
        ? body.defaultLanguage
        : "en";

    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("brands")
      .insert({ name, owner_id: ownerId, default_language: defaultLanguage })
      .select("id, name, default_language, created_at")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create brand" },
        { status: 500 }
      );
    }

    return NextResponse.json({ brand: data }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid request body";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
