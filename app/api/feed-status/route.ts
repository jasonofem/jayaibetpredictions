import { NextResponse } from "next/server";
import { feedStatus } from "@/lib/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(feedStatus(), {
    headers: { "Cache-Control": "no-store" },
  });
}
