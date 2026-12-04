// Resumen diario: lo mismo que enseña el panel, en texto, para el correo de la mañana. Informativo: no pide respuesta.
import { db } from "./db";
import { marketsOf } from "./metaMarkets";

export type Totals = { cost: number; sessions: number; engaged: number; carts: number; checkouts: number; purchases: number };
export type AdLine = { label: string; yesterday: Totals; week: Totals };
export type CampaignBlock = { title: string; ads: AdLine[] };
export type SummaryInput = { date: string; blocks: CampaignBlock[]; done: string[]; pending: string[]; sales: string[]; errors: string[] };

export const zero = (): Totals => ({ cost: 0, sessions: 0, engaged: 0, carts: 0, checkouts: 0, purchases: 0 });
// Resultado = persona que llega al carrito o al pago (quien paga pasó por el carrito: no se suman).
export const results = (t: Totals) => Math.max(t.carts, t.checkouts);
const eur = (n: number) => n.toFixed(2).replace(".", ",") + " €";
const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;

export function totalsLine(t: Totals) {
  const r = results(t);
  return `${eur(t.cost)} · ${n(t.sessions, "visita", "visitas")} (${t.engaged} con interacción) · ${n(t.carts, "carrito", "carritos")} · ${n(t.checkouts, "pago iniciado", "pagos iniciados")}${t.purchases ? ` · ${n(t.purchases, "compra", "compras")}` : ""} · ${r ? `${eur(t.cost / r)} por resultado` : "sin resultados"}`;
}

export function summaryText(s: SummaryInput) {
  const out: string[] = [];
  if (s.errors.length) out.push("Urgente: " + s.errors.join(" · "), "");
  for (const b of s.blocks) {
    out.push(`${b.title} — ${n(b.ads.length, "anuncio activo", "anuncios activos")}`);
    for (const a of b.ads) out.push(`- ${a.label}`, `  Ayer: ${totalsLine(a.yesterday)}`, `  7 días: ${totalsLine(a.week)}`);
    out.push("");
  }
  if (!s.blocks.length) out.push("No hay campañas activas.", "");
  out.push("Ventas de ayer: " + (s.sales.length ? s.sales.join(" · ") : "ninguna"));
  out.push("Hecho por AdEngine: " + (s.done.length ? "" : "nada"));
  for (const d of s.done) out.push(`- ${d}`);
  if (s.pending.length) { out.push(`Propuestas en el panel (${s.pending.length}), para la revisión semanal:`); for (const p of s.pending) out.push(`- ${p}`); }
  out.push("", "Visitas, carritos y pagos son solo de quien acepta cookies. Resultado = llega al carrito o al pago.");
  return out.join("\n");
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function dailySummary(now = new Date()): Promise<SummaryInput> {
  const y = iso(new Date(now.getTime() - 86400000)), from = new Date(iso(new Date(now.getTime() - 7 * 86400000)));
  const campaigns = await db.campaign.findMany({ where: { status: "ENABLED", OR: [{ googleCampaignId: { not: null } }, { metaCampaignId: { not: null } }] }, include: { business: true, ads: { orderBy: { id: "asc" } } }, orderBy: { createdAt: "asc" } });
  const blocks: CampaignBlock[] = [];
  for (const c of campaigns) {
    const rows = await db.dailyMetric.findMany({ where: { campaignId: c.id, date: { gte: from, lte: new Date(y) } } });
    const sum = (list: typeof rows) => list.reduce((t, r) => ({ cost: t.cost + r.cost, sessions: t.sessions + r.gaSessions, engaged: t.engaged + r.gaEngaged, carts: t.carts + Math.max(r.addToCarts, r.gaCarts), checkouts: t.checkouts + Math.max(c.channel === "meta" ? r.conversions : 0, r.gaCheckouts), purchases: t.purchases + (c.channel === "meta" ? r.purchases : r.conversions) }), zero());
    const line = (label: string, list: typeof rows): AdLine => ({ label, yesterday: sum(list.filter((r) => iso(r.date) === y)), week: sum(list) });
    if (c.channel !== "meta") { blocks.push({ title: `${c.business.name} · Google`, ads: [line("toda la campaña", rows)] }); continue; }
    const markets = marketsOf(c.extras);
    const ads = c.ads.map((a, i) => ({ a, i })).filter(({ a }) => a.status === "ENABLED" && a.metaAdId)
      .map(({ a, i }) => line(`${a.mediaType === "video" ? "vídeo" : "imagen"} ${i + 1} · ${markets.find((m) => m.key === a.market)?.label || "conjunto principal"}`, rows.filter((r) => r.adId === a.id)));
    blocks.push({ title: `${c.business.name} · Meta`, ads });
  }
  const since = new Date(now.getTime() - 86400000);
  const acts = await db.actionLog.findMany({ where: { createdAt: { gte: since } }, orderBy: { createdAt: "asc" }, include: { business: { select: { name: true } } } });
  const pend = await db.proposal.findMany({ where: { status: "PENDING", campaign: { status: "ENABLED" } }, include: { campaign: { include: { business: { select: { name: true } } } } } });
  return {
    date: y, blocks,
    done: acts.filter((a) => a.auto && ["REGLA", "ANUNCIO_PAUSADO", "ANUNCIO_ACTIVADO"].includes(a.kind)).map((a) => `${a.business.name}: ${a.detail}`),
    sales: acts.filter((a) => a.kind === "VENTA").map((a) => `${a.business.name}: ${a.detail}`),
    errors: acts.filter((a) => a.kind.startsWith("ERROR")).map((a) => `${a.business.name}: ${a.detail}`.slice(0, 200)),
    pending: pend.map((p) => `${p.campaign.business.name}: ${p.reason}`),
  };
}
