import { test } from "node:test";
import assert from "node:assert/strict";
import { adName, googleLine, results, summaryText, totalsLine, zero } from "./summary";

test("resumen: resultado = carrito o pago, sin sumarlos, y coste por resultado", () => {
  assert.equal(results({ ...zero(), carts: 3, checkouts: 1 }), 3);
  assert.equal(results({ ...zero(), carts: 0, checkouts: 1 }), 1);
  assert.equal(totalsLine({ cost: 4.34, clicks: 0, sessions: 8, engaged: 6, carts: 1, checkouts: 1, purchases: 0 }), "4,34 € · 8 visitas (6 con interacción) · 1 carrito · 1 pago iniciado · 4,34 € por resultado");
  assert.match(totalsLine({ ...zero(), cost: 1.65, sessions: 10, engaged: 8 }), /sin resultados$/);
});

test("resumen: anuncios activos por campaña, ventas, lo hecho y urgente arriba", () => {
  const ad = { label: "imagen 3 · conjunto principal", yesterday: { ...zero(), cost: 2 }, week: { ...zero(), cost: 10, carts: 2 } };
  const t = summaryText({ date: "2026-12-03", blocks: [{ title: "Regalo para Bebés · Meta", ads: [ad] }], done: [], pending: ["Bebés: pausar X"], sales: [], errors: [] });
  assert.match(t, /^Regalo para Bebés · Meta — 1 anuncio activo\n- imagen 3 · conjunto principal\n  Ayer: 2,00 €/);
  assert.match(t, /7 días: 10,00 € .* 5,00 € por resultado/);
  assert.match(t, /Ventas de ayer: ninguna\nHecho por AdEngine: nada\nPropuestas en el panel \(1\)/);
  assert.match(summaryText({ date: "x", blocks: [], done: [], pending: [], sales: [], errors: ["Bebés: 401"] }), /^Urgente: Bebés: 401/);
});

test("resumen: número del anuncio como en Meta, Google por campaña y lo que no gasta en una línea", () => {
  assert.equal(adName("Regalo para Bebés · Meta ES · 2026-11-03 15:29 · image 3"), "imagen 3");
  assert.equal(adName("Regalo para Bebés · Meta ES · video 13"), "vídeo 13");
  assert.equal(googleLine({ ...zero(), cost: 5.18, clicks: 12, purchases: 2 }), "5,18 € · 12 clics · 2 conversiones · 2,59 € por conversión");
  const idle = { label: "vídeo 5 · EE. UU.", yesterday: zero(), week: zero() };
  assert.match(summaryText({ date: "x", blocks: [{ title: "Bebés · Meta", ads: [idle] }], done: [], pending: [], sales: [], errors: [] }), /- vídeo 5 · EE\. UU\.: sin gasto en 7 días/);
});
