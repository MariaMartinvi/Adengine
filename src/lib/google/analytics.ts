import { accessToken } from "./auth";

// Informe de solo lectura de GA4 (API de datos de Analytics). property = id numérico de la propiedad.
export async function ga4Report(property: string, body: unknown): Promise<any> {
  const r = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 403 && /scope/i.test(j?.error?.message || "") ? "Analytics (403): falta el permiso. Vuelve a conectar Google y marca la casilla de Analytics." : `Analytics (${r.status}): ${j?.error?.message || "error"}`);
  return j;
}

export type AdSignal = { date: string; adContent: string; sessions: number; engaged: number; seconds: number; pageViews: number; viewItems: number; carts: number; checkouts: number };
const EVENTS: Record<string, "viewItems" | "carts" | "checkouts"> = { view_item: "viewItems", add_to_cart: "carts", begin_checkout: "checkouts" };

// Une los dos informes de GA4 (sesiones y eventos) en una fila por día y anuncio. utm_content = id del anuncio (Meta lo añade solo).
export function parseAdSignals(sessions: any, events: any): AdSignal[] {
  const out = new Map<string, AdSignal>();
  const row = (d: string, ad: string) => {
    const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, k = `${date}|${ad}`;
    if (!out.has(k)) out.set(k, { date, adContent: ad, sessions: 0, engaged: 0, seconds: 0, pageViews: 0, viewItems: 0, carts: 0, checkouts: 0 });
    return out.get(k)!;
  };
  for (const r of sessions?.rows || []) {
    const [d, ad] = r.dimensionValues.map((x: any) => x.value), m = r.metricValues.map((x: any) => Number(x.value) || 0);
    Object.assign(row(d, ad), { sessions: m[0], engaged: m[1], seconds: m[2], pageViews: m[3] });
  }
  for (const r of events?.rows || []) {
    const [d, ad, ev] = r.dimensionValues.map((x: any) => x.value);
    if (EVENTS[ev]) row(d, ad)[EVENTS[ev]] = Number(r.metricValues[0].value) || 0;
  }
  return [...out.values()];
}

export async function ga4AdSignals(property: string, from: string, to: string): Promise<AdSignal[]> {
  const base = { dateRanges: [{ startDate: from, endDate: to }], limit: 10000 };
  const [s, e] = await Promise.all([
    ga4Report(property, { ...base, dimensions: [{ name: "date" }, { name: "sessionManualAdContent" }], metrics: [{ name: "sessions" }, { name: "engagedSessions" }, { name: "userEngagementDuration" }, { name: "screenPageViews" }] }),
    ga4Report(property, { ...base, dimensions: [{ name: "date" }, { name: "sessionManualAdContent" }, { name: "eventName" }], metrics: [{ name: "eventCount" }], dimensionFilter: { filter: { fieldName: "eventName", inListFilter: { values: Object.keys(EVENTS) } } } }),
  ]);
  return parseAdSignals(s, e);
}
