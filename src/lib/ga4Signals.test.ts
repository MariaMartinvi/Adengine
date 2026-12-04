import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAdSignals } from "./google/analytics";

const row = (dims: string[], mets: (string | number)[]) => ({ dimensionValues: dims.map((value) => ({ value })), metricValues: mets.map((v) => ({ value: String(v) })) });

// Datos reales del 2-dic-2026 (Bebés): la imagen 11 trae visitas largas y la imagen 3 rebotes.
test("GA4: una fila por día y anuncio con sesiones y eventos", () => {
  const out = parseAdSignals(
    { rows: [row(["20261202", "120249973277090625"], [10, 8, 1500, 35]), row(["20261202", "120249973272580625"], [6, 3, 30, 6])] },
    { rows: [row(["20261202", "120249973277090625", "view_item"], [7]), row(["20261201", "120249973272580625", "add_to_cart"], [1]), row(["20261201", "120249973272580625", "begin_checkout"], [1]), row(["20261202", "120249973272580625", "purchase"], [1])] },
  );
  const get = (d: string, ad: string) => out.find((x) => x.date === d && x.adContent === ad)!;
  assert.deepEqual(get("2026-12-02", "120249973277090625"), { date: "2026-12-02", adContent: "120249973277090625", sessions: 10, engaged: 8, seconds: 1500, pageViews: 35, viewItems: 7, carts: 0, checkouts: 0 });
  assert.equal(get("2026-12-02", "120249973272580625").seconds, 30);
  assert.deepEqual([get("2026-12-01", "120249973272580625").carts, get("2026-12-01", "120249973272580625").checkouts, get("2026-12-01", "120249973272580625").sessions], [1, 1, 0]);
  assert.equal(out.length, 3);
  assert.deepEqual(parseAdSignals({}, {}), []);
});
