import { test } from "node:test";
import assert from "node:assert/strict";

test("conexión de Google: detecta que falta el permiso de Google Ads", async () => {
  const { missingAdsScope } = await import("./google/auth");
  assert.equal(missingAdsScope("https://www.googleapis.com/auth/adwords https://www.googleapis.com/auth/datamanager openid"), false);
  assert.equal(missingAdsScope("https://www.googleapis.com/auth/userinfo.email openid"), true);
  assert.equal(missingAdsScope(""), true);
});

// En la tarea programada (ruta GET), Next.js 14 guarda en su caché permanente los fetch: el token de Google
// salía siempre el mismo, ya caducado, y la sincronización de las 06:00/16:00 daba 401 (12-14 nov).
test("token de Google: se pide sin caché y la tarea programada no cachea fetch", async () => {
  process.env.ENCRYPTION_KEY = "11".repeat(32);
  const { encrypt } = await import("./crypto");
  const { db } = await import("./db");
  (db as any).googleConnection = { findFirst: async () => ({ refreshTokenEnc: encrypt("rt") }) };
  let init: any;
  (globalThis as any).fetch = async (_url: string, i: any) => { init = i; return new Response(JSON.stringify({ access_token: "a", expires_in: 3600 })); };
  const { accessToken } = await import("./google/auth");
  assert.equal(await accessToken(), "a");
  assert.equal(init.cache, "no-store");
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../app/api/cron/sync/route.ts", import.meta.url), "utf8"), /export const fetchCache = "force-no-store"/);
});

test("conexión de Google: pide leer Analytics y el informe de GA4 va a la propiedad con el token", async () => {
  const { SCOPE, authUrl } = await import("./google/auth");
  assert.ok(SCOPE.split(" ").includes("https://www.googleapis.com/auth/analytics.readonly"));
  assert.match(decodeURIComponent(authUrl("x")), /auth\/analytics\.readonly/);
  process.env.ENCRYPTION_KEY = "11".repeat(32);
  const { encrypt } = await import("./crypto");
  const { db } = await import("./db");
  (db as any).googleConnection = { findFirst: async () => ({ refreshTokenEnc: encrypt("rt") }) };
  const calls: { url: string; init: any }[] = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    calls.push({ url, init });
    if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "a", expires_in: 3600 }));
    return url.includes("/properties/1:") ? new Response(JSON.stringify({ rows: [1] })) : new Response(JSON.stringify({ error: { message: "Request had insufficient authentication scopes." } }), { status: 403 });
  };
  const { ga4Report } = await import("./google/analytics");
  assert.deepEqual(await ga4Report("1", { metrics: [] }), { rows: [1] });
  const c = calls.at(-1)!;
  assert.equal(c.url, "https://analyticsdata.googleapis.com/v1beta/properties/1:runReport");
  assert.equal(c.init.headers.Authorization, "Bearer a");
  await assert.rejects(ga4Report("2", {}), /Vuelve a conectar Google/);
});
