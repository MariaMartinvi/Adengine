import { NextResponse } from "next/server";
import { dailySummary, summaryText } from "@/lib/summary";
export const dynamic = "force-dynamic";
// Resumen diario en texto (el correo de la mañana lo envía tal cual): anuncios activos, resultados y coste por resultado.
export async function GET() {
  try {
    const s = await dailySummary();
    return NextResponse.json({ date: s.date, urgent: s.errors.length > 0, text: summaryText(s) });
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}
