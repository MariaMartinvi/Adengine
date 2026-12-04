// Resumen diario: lo mismo que enseña el panel, en texto, para el correo de la mañana. Informativo: no pide respuesta.
import { db } from "./db";
import { marketsOf } from "./metaMarkets";
import { adStates } from "./meta/ads";

export type Totals = { cost: number; clicks: number; sessions: number; engaged: number; carts: number; checkouts: number; purchases: number };
export type AdLine = { label: string; yesterday: Totals; week: Totals };
export type CampaignBlock = { title: string; google?: boolean; ads: AdLine[] };
export type SummaryInput = { date: string; blocks: CampaignBlock[]; done: string[]; pending: string[]; sales: string[]; errors: string[] };

export const zero = (): Totals => ({ cost: 0, clicks: 0, sessions: 0, engaged: 0, carts: 0, checkouts: 0, purchases: 0 });
// Resultado = persona que llega al carrito o al pago (quien paga pasó por el carrito: no se suman).
export const results = (t: Totals) => Math.max(t.carts, t.checkouts);
const eur = (n: number) => n.toFixed(2).replace(".", ",") + " €";
const n = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;

export function totalsLine(t: Totals) {
  const r = results(t);
  return `${eur(t.cost)} · ${n(t.sessions, "visita", "visitas")} (${t.engaged} con interacción) · ${n(t.carts, "carrito", "carritos")} · ${n(t.checkouts, "pago iniciado", "pagos iniciados")}${t.purchases ? ` · ${n(t.purchases, "compra", "compras")}` : ""} · ${r ? `${eur(t.cost / r)} por resultado` : "sin resultados"}`;
}

// Google: por campaña, con sus propios datos (clics y conversiones); las señales de GA4 son por anuncio de Meta.
export const googleLine = (t: Totals) => `${eur(t.cost)} · ${n(t.clicks, "clic", "clics")} · ${n(t.purchases, "conversión", "conversiones")}${t.purchases ? ` · ${eur(t.cost / t.purchases)} por conversión` : ""}`;
// «Regalo para Bebés · Meta ES · image 11» -> «imagen 11» (el número con el que se ve en Meta).
export const adName = (metaName: string) => { const m = metaName.match(/(image|video) (\d+)\s*$/); return m ? `${m[1] === "video" ? "vídeo" : "imagen"} ${m[2]}` : metaName; };

export function summaryText(s: SummaryInput) {
  const out: string[] = [];
  if (s.errors.length) out.push("Urgente: " + s.errors.join(" · "), "");
  for (const b of s.blocks) {
    const fmt = b.google ? googleLine : totalsLine;
    out.push(b.google ? b.title : `${b.title} — ${n(b.ads.length, "anuncio activo", "anuncios activos")}`);
    for (const a of b.ads) {
      if (!a.week.cost) out.push(`- ${a.label}: sin gasto en 7 días`);
      else out.push(`- ${a.label}`, `  Ayer: ${fmt(a.yesterday)}`, `  7 días: ${fmt(a.week)}`);
    }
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
    const sum = (list: typeof rows) => list.reduce((t, r) => ({ cost: t.cost + r.cost, clicks: t.clicks + r.clicks, sessions: t.sessions + r.gaSessions, engaged: t.engaged + r.gaEngaged, carts: t.carts + Math.max(r.addToCarts, r.gaCarts), checkouts: t.checkouts + Math.max(c.channel === "meta" ? r.conversions : 0, r.gaCheckouts), purchases: t.purchases + (c.channel === "meta" ? r.purchases : r.conversions) }), zero());
    const line = (label: string, list: typeof rows): AdLine => ({ label, yesterday: sum(list.filter((r) => iso(r.date) === y)), week: sum(list) });
    if (c.channel !== "meta") { blocks.push({ title: `${c.business.name} · Google`, google: true, ads: [line("toda la campaña", rows)] }); continue; }
    const markets = marketsOf(c.extras);
    // Activo = lo que dice Meta ahora mismo (también lo que se cambie allí a mano), con el número del nombre de Meta.
    const live = new Map((await adStates(c.metaCampaignId!)).filter((x) => x.active).map((x) => [x.id, x.name]));
    const ads = c.ads.filter((a) => a.metaAdId && live.has(a.metaAdId))
      .map((a) => line(`${adName(live.get(a.metaAdId!)!)} · ${markets.find((m) => m.key === a.market)?.label || "conjunto principal"}`, rows.filter((r) => r.adId === a.id)));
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
