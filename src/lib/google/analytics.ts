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
  if (!r.ok) throw new Error(r.status === 403 ? `Analytics (403): ${j?.error?.message || "sin permiso"}. Vuelve a conectar Google y marca la casilla de Analytics.` : `Analytics (${r.status}): ${j?.error?.message || "error"}`);
  return j;
}
