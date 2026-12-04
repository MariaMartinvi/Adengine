import { NextResponse } from "next/server";
import { ga4Report } from "@/lib/google/analytics";
export const maxDuration = 60;
// Consulta de solo lectura a GA4 (runReport), para ver las señales de interés por anuncio.
export async function POST(req: Request) {
  try {
    const { property, report } = await req.json();
    if (!/^\d+$/.test(String(property)) || !report || typeof report !== "object") return NextResponse.json({ error: "Hace falta property (número) y report." }, { status: 400 });
    return NextResponse.json(await ga4Report(String(property), report));
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}
