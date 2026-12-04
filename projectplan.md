# AdEngine · plan

## 1. Proteger la app con contraseña

**Problema:** `adengine-omega.vercel.app` es pública. Cualquiera puede crear negocios, aprobar y activar campañas con la cuenta de Google Ads.

**Solución:** Basic Auth en `src/middleware.ts` (un archivo, ~20 líneas). Usuario y contraseña en variables de entorno `ADMIN_USER` / `ADMIN_PASSWORD`. El navegador pide las credenciales una vez y las recuerda.

**Rutas que quedan públicas** (las llaman servicios externos, no personas):
- `/api/track` y `/adengine.js` → las webs anunciadas (snippet)
- `/api/webhooks/stripe` → Stripe (verifica firma propia)
- `/api/cron/sync` → cron de Vercel (ya protegido con `CRON_SECRET`)

Todo lo demás (páginas, `/api/negocios`, `/api/propuestas`, `/api/campanas`, `/api/google/*`) pide contraseña.

- [x] 1.1 Crear `src/middleware.ts` → verificado: `tsc --noEmit` OK y, con `next dev` local, `/` y `/api/negocios` → 401 sin credenciales (y con credenciales malas), `/` → 200 con credenciales; `/adengine.js`, `/api/track`, `/api/webhooks/stripe`, `/api/cron/sync` siguen llegando a su ruta sin pedir contraseña
- [x] 1.2 Añadir `ADMIN_USER` y `ADMIN_PASSWORD` a `.env.example` y README
- [x] 1.3 María añade las dos variables en Vercel; push + deploy (commit 0b98e5e)
- [x] 1.4 Verificado en producción con curl (30/09/2026): `/`, `/negocios/nuevo`, `/api/negocios`, `/api/google/auth` → 401; `/adengine.js` y `/api/track` → 200; `/api/webhooks/stripe` → 400 (firma, llega a la ruta); `/api/cron/sync` → 401 del propio CRON_SECRET
  - `GET /` sin credenciales → 401
  - `GET /` con credenciales → 200
  - `POST /api/track` sin credenciales → 200
  - `GET /adengine.js` sin credenciales → 200
  - `GET /api/cron/sync` sin `CRON_SECRET` → 401 (el suyo, no el de Basic Auth)

## 3. Vincular Stripe (Rankcoworker)

**Cómo funciona:** Stripe avisa a AdEngine de cada pago (`checkout.session.completed`, `invoice.paid`, `payment_intent.succeeded`). AdEngine busca el email del pagador en `Visitor`; si llegó desde un anuncio (tiene `gclid`), registra la venta y la sube a Google Ads como conversión.

**Supuesto:** la cuenta de Stripe de Rankcoworker solo cobra Rankcoworker. Si la misma cuenta cobrase otros negocios, sus ventas también se atribuirían a Rankcoworker (el webhook es por negocio, no por producto).

Sin cambios de código. Todo es configuración:

- [x] 3.1 Webhook creado por API (we_1ULg7fFJyDU54kF6EjE9o2ti, live, 01/10/2026):
  - URL: `https://adengine-omega.vercel.app/api/webhooks/stripe?negocio=cmunxjfi2000010sgyys2f42a`
  - Eventos: solo `checkout.session.completed` (los otros duplicarían la venta)
- [x] 3.2 Copiar el *Signing secret* (`whsec_…`) → Vercel `STRIPE_WEBHOOK_SECRET` → Redeploy
- [x] 3.3 Verificado (01/10/2026): evento `checkout.session.completed` firmado con el secret → 200 `{"ok":true}`; se registró la venta (6 EUR, canal `organic`, sin subir porque el email no tenía gclid) y la línea `VENTA` del historial. Filas de prueba borradas después

## 4. Meta Ads · primer negocio: Equipo Tierra (libro)

**Objetivo:** AdEngine crea y gobierna campañas de Meta (Facebook + Instagram) con el mismo esquema que Google: ficha → propuesta → apruebas → se crea en pausa → activas → sincronización diaria con frenos.

**Cómo se mide (opción A acordada):** el anuncio lleva a equipotierra.com, nunca directo a Amazon. El píxel de Meta registra el clic en "Comprar en Amazon" como conversión (`InitiateCheckout`). Meta optimiza hacia gente que hace ese clic. Las ventas reales se comparan a mano con el informe de KDP (gasto semanal vs libros vendidos).

**Diferencias con Google que marcan el diseño:**
- Sin palabras clave: **público + creatividades**. Público amplio (Advantage+: país + edad), que es lo que Meta recomienda hoy; nada de intereses al principio.
- Las **imágenes las pones tú** (portada, ilustraciones). La IA escribe los textos.
- **Freno nativo de Meta:** el conjunto lleva **presupuesto total** (= gasto total máximo) con fecha de fin (total ÷ diario días). Meta nunca gasta más. (El `spend_cap` de campaña exige mínimo 100 €.) Más el freno de AdEngine (fase 4): pausa un anuncio que gaste 2× CAC sin conversiones.
- **UE (DSA):** cada conjunto declara anunciante y pagador (`dsa_beneficiary`/`dsa_payor`), campo "Anunciante" de la ficha.
- **Acceso sin OAuth:** token de un *usuario del sistema* del Business Manager (no caduca). Una variable `META_ACCESS_TOKEN` para todas las cuentas; cada negocio guarda su `metaAdAccountId` y su `metaPixelId`.

**Decidido:** España, español; público 35-48 años; conversión = clic en el botón de Amazon. Página de Facebook "Equipo Tierra" (1254151691124601). App de Meta publicada (modo Live): en modo desarrollo Meta no deja crear anuncios.

### Fase 0 · Preparación (María, sin código)
- [x] 0.1 Porfolio renombrado a "Comartinvi"; cuenta publicitaria "Equipo Tierra" creada (EUR, Europe/Madrid) con método de pago
- [x] 0.2 Píxel "Equipo Tierra" creado: 1431144915623956, conectado a la cuenta publicitaria
- [x] 0.3 App de Meta "AdEngine" creada en el porfolio Comartinvi con el caso de uso "API de marketing"
- [x] 0.4 Usuario del sistema "AdEngine" con acceso total a la cuenta, al píxel y a la app; token sin caducidad con `ads_management`, `ads_read`, `business_management`. Verificado (01/10/2026): lee la cuenta `act_2190420808485726` (Equipo Tierra, EUR, Europe/Madrid, activa) y el píxel `1431144915623956`. **La Ads API exige v26.0** (las versiones antiguas dan error 2635)
- [ ] 0.4b María pone el token en Vercel como `META_ACCESS_TOKEN`
- [x] 0.5 Código: github.com/evavillaro/equipotierra-web (Astro, Render despliega `main`). María es colaboradora

### Fase 1 · Medición en equipotierra.com
- [x] 1.1 Píxel en todas las páginas, **sin banner de cookies** (decisión de María, 01/10/2026; el código del banner se escribió y se descartó). Privacidad actualizada. Fusionado a `main` (PR #1) y publicado en Render
- [x] 1.2 `InitiateCheckout` en los enlaces `/dp/` de Amazon (Kindle/Papel; la reseña y la página de autora no cuentan). Verificado con la versión compilada servida bajo el dominio real: llegan `PageView` e `InitiateCheckout` al píxel. Ojo: Meta ignora navegadores automáticos y `localhost`
- [x] 1.3 Verificado en la web real (01/10/2026): una visita envía `PageView` y el botón Kindle envía `InitiateCheckout` y abre Amazon

**Creatividades elegidas:** portada (`/img/portada.jpg`, 900×1391) y tráiler (`/video/trailer.mp4`, 32 s). Un conjunto de anuncios con dos anuncios (imagen y vídeo) y los mismos textos; AdEngine los coge de equipotierra.com y los sube a Meta

### Fase 2 · AdEngine: datos y acceso a Meta
- [x] 2.1 Campos nuevos en `Business` (`metaAdAccountId`, `metaPixelId`), `Campaign` (`metaCampaignId`, `metaAdSetId`) y `Ad` (`metaAdId`). SQL revisado antes: solo `ADD COLUMN`. Aplicado; datos existentes intactos (1 negocio, 1 campaña activa, 12 palabras)
- [x] 2.2 `src/lib/meta/ads.ts` (v26.0): `listAdAccounts`, `listPixels`. Verificado en vivo: lee Equipo Tierra (EUR) y su píxel; sin token → "Falta META_ACCESS_TOKEN"; token malo → error de Meta legible
- [x] 2.3 Desplegables "Cuenta de Meta" y "Píxel de Meta" en la ficha (input de respaldo sin token). Verificado con navegador en local sobre un negocio de prueba (borrado después): elegir cuenta → guardar → aparece el píxel → elegir → guardar → al recargar persisten ambos; 0 errores de consola

### Fase 3 · Propuesta y creación en pausa
- [x] 3.1 `writeMetaAds` (texto principal ≤300, titular ≤40, descripción ≤30, recortados por seguridad; habla al adulto si el producto es para menores). Pendiente de probar en producción (la clave de Anthropic solo está en Vercel)
- [x] 3.2 Imagen (URL) + vídeo opcional (URL) se suben a la biblioteca de la cuenta al proponer. Verificado en vivo: portada → hash, tráiler → vídeo procesado (`ready`)
- [x] 3.3 Crear en pausa desde la pantalla de revisión (textos editables). Verificado de punta a punta en local con un negocio de prueba: campaña PAUSED, conjunto con 50 € totales hasta +10 días, optimización `INITIATED_CHECKOUT` del píxel, 2 anuncios con la página. Borrado después en Meta y en la base de datos
- [x] 3.4 `setStatus` distingue canal; verificado pausar vía `/api/campanas/:id/estado` contra Meta

### Fase 4 · Sincronización y frenos
- [x] 4.1 `syncMetaCampaign`: insights por anuncio y día (gasto, impresiones, clics en enlace, `InitiateCheckout`) en `DailyMetric.adId`; el cron incluye campañas de Meta. Probado contra la campaña real (sin entrega aún: 0 filas, sin errores). **Pendiente: comparar con el Administrador de anuncios cuando haya datos**
- [x] 4.2 Reglas: campaña detenida al llegar al tope; anuncio pausado con gasto ≥ 2× CAC sin conversiones (`metaAdsToPause`, función pura). 6 casos de prueba OK
- [x] 4.3 Tabla por anuncio (impresiones, clics, gasto, clics a compra, coste por clic a compra). Verificada en local con datos sembrados (sumas correctas, anuncio pausado atenuado); datos borrados

### Varias portadas (01/10/2026)
- [x] Propuesta con varias imágenes (una URL por línea): un anuncio por imagen + vídeo opcional
- [x] "Añadir portada" en una campaña de Meta ya creada: nuevo anuncio en el mismo conjunto, mismos textos y presupuesto (`createAd` reutilizado). Verificado en vivo con una campaña de prueba en pausa (se añadió la segunda imagen sin errores) y borrado después

## 4b. Una campaña por canal en cada negocio
**Problema:** cada negocio solo muestra una campaña viva; proponer en un canal borra la propuesta pendiente del otro.
- [x] 4b.1 Al proponer, se borran solo los borradores del mismo canal (`channel: "google"` / `"meta"`)
- [x] 4b.2 Panel por canal (propuesta y campaña viva de Google y de Meta, cada una con su estado). Verificado en local: negocio con Google activa + propuesta Meta muestra las dos; "Pausar" actúa sobre la de Google y "Crear en pausa en Meta" sobre la de Meta; datos de prueba borrados

## 5. Amazon Ads (libros) · en espera de acceso a la API
**Por qué:** es el único canal que mide la venta real del libro (ACOS). Objetivo de María: volumen sin perder dinero (coste por libro ≤ regalías).
- [ ] 5.0 María: cuenta de Amazon Ads desde KDP (Marketing → Amazon Ads → Amazon.es)
- [ ] 5.1 María: perfil de seguridad "AdEngine" en Login with Amazon (developer.amazon.com)
- [x] 5.2 María: solicitud de acceso a la Amazon Ads API enviada (01/10/2026). Esperando respuesta de Amazon (puede tardar semanas; incierto si se concede a cuentas de KDP)
- [ ] 5.3 **No construir nada todavía** (decisión de María, 01/10/2026): solo se pide el acceso para no esperar semanas después. El adaptador se decide más adelante, con los resultados de Meta

## 6. TikTok Ads · canal universal de AdEngine

**Objetivo:** mismo ciclo que Google y Meta (ficha → propuesta → apruebas → se crea en pausa → activas → sincronización diaria con frenos), para cualquier negocio. TikTok es solo vídeo.

**Diseño (igual que Meta):**
- **Acceso:** app de desarrollador de TikTok for Business (Marketing API). TikTok tiene que aprobarla; mientras, se puede programar contra su *sandbox*. Conexión por OAuth una vez (token de larga duración, cifrado en la base de datos como el de Google).
- **Por negocio:** `tiktokAdvertiserId` (cuenta publicitaria) y `tiktokPixelId`. Una cuenta publicitaria por producto dentro del Business Center "Comartinvi".
- **Freno nativo:** presupuesto total del grupo de anuncios con fecha de fin (como en Meta). Más el de AdEngine: pausa el anuncio que gaste 2× CAC sin conversiones.
- **Público:** adultos (TikTok no permite anuncios a menores en la UE).
- **Medición:** píxel de TikTok en la web de cada negocio (por GTM donde ya hay GTM; por código en equipotierra.com) con el mismo evento de conversión que use ese negocio.

### Fase 0 · Preparación (María, sin código)
- [x] 0.1 Business Center "Comartinvi_bc_o7vloy" (7691699034276380693); cuenta de ChatSalsa: **Chatsalsa_qwt3d7** (7691700167782842420), en revisión por TikTok (01/10/2026). Hay otras cuentas creadas por error (Chatsalsa, Comartinvi, Comartinvi_adv): se ignoran
- [x] 0.2 María es desarrolladora en business-api.tiktok.com; app "AdEngine" enviada a revisión (01/10/2026) con permisos de cuentas, anuncios, informes, píxel, creatividades y Measurement; retorno `https://adengine-omega.vercel.app/api/tiktok/callback`. **Pendiente de aprobación**: el App ID y el Secret aparecerán al aprobarla
- [ ] 0.3 Píxel de TikTok del primer negocio
- [x] 0.4 Primer negocio en TikTok: **ChatSalsa** (ya tiene GTM GTM-P4PTW3CH; el píxel se pone por GTM) — decidido 01/10/2026

### Fase 1 · Conexión
- [ ] 1.1 `src/lib/tiktok/ads.ts` (cliente mínimo) + OAuth (`/api/tiktok/auth`, `/api/tiktok/callback`), token cifrado → verificar: lista las cuentas publicitarias
- [ ] 1.2 Campos de TikTok en la ficha (cuenta y píxel en desplegables) → verificar: se guardan y se recargan

### Fase 2 · Propuesta y creación en pausa
- [ ] 2.1 IA: texto de anuncio para TikTok (corto) → verificar: límites respetados
- [ ] 2.2 Subir vídeo(s) por URL → verificar: TikTok devuelve el id del vídeo
- [ ] 2.3 Crear campaña + grupo (presupuesto total, fecha de fin, adultos, optimización al evento del píxel) + anuncios EN PAUSA; si falla a medias, se borra → verificar: aparece en pausa con esos ajustes; prueba de fallo no deja restos
- [ ] 2.4 Activar/pausar desde AdEngine

### Fase 3 · Sincronización y frenos
- [ ] 3.1 Métricas por anuncio y día en el cron → verificar: coinciden con TikTok Ads Manager
- [ ] 3.2 Reglas (tope total, 2× CAC sin conversiones) con pruebas
- [ ] 3.3 Tabla por anuncio en el panel

## 7. Borrar fichas

**Problema:** hay fichas duplicadas (4× "ChatSalsa – Porra Halloween") y no se pueden quitar desde la app.

**Lo que ya hay:** `DELETE /api/negocios/[id]` existe (protegido por Basic Auth) y borra en cascada campañas, palabras, anuncios, métricas, propuestas, historial y ventas. Falta el botón y un freno.

**Freno:** si la ficha tiene una campaña **activa** en Google o Meta, no se borra (error 409: "Pausa la campaña antes de borrar"). Motivo: al borrar la ficha, el cron deja de vigilarla y la campaña seguiría gastando en Google/Meta sin tope de AdEngine. Las campañas en pausa sí se pueden borrar: se quedan pausadas en Google/Meta (no gastan) y se pueden eliminar allí a mano.

- [x] 7.1 Freno en `DELETE`: 409 si hay alguna campaña `ENABLED`; 404 si la ficha no existe → verificar: con `next dev`, curl a una ficha con campaña activa → 409 y sigue en la BD; ficha inexistente → 404. Hecho (02/11/2026): `tsc` OK; sin BD local, se verifica en producción en 7.3
- [x] 7.2 Botón "Borrar ficha" en `BusinessPanel` (rojo, al final), con `confirm()` que nombra el negocio; tras borrar vuelve a `/` → verificar: borrar una ficha duplicada sin campaña en local → desaparece de la lista. Hecho: si el borrado falla, el error sale arriba y la página sube hasta él
- [ ] 7.3 Push + borrar en producción los 3 duplicados sin campaña (lo haces tú desde el botón)

## 8. Editar campañas vivas desde AdEngine

**Problema:** una vez creada, AdEngine solo deja activar/pausar. Cambiar presupuesto o público obliga a tocar Meta/Google por fuera y el panel queda desfasado (Cuadros con Alma: Meta tiene 150 €, AdEngine cree 300 €). Además la edad de Meta está fija en 35-48 (la de Equipo Tierra) y un doble clic en "Crear" crea la campaña dos veces.

**Regla:** todo cambio pasa por AdEngine. AdEngine actualiza Meta/Google y su propia BD en el mismo paso, y lo apunta en el historial.

- [x] 8.1 Cambiar presupuesto de una campaña viva. Campos "€/día" y "tope total" + botón "Guardar presupuesto" en el bloque de la campaña. Meta: `lifetime_budget` del conjunto = tope y fecha de fin = hoy + (tope − gastado) ÷ €/día; rechaza un tope por debajo de lo ya gastado. Google: importe diario del presupuesto de la campaña; el tope total lo sigue vigilando el cron → verificar: en producción, Cuadros con Alma (Meta) a 5 €/día y 150 € → el panel muestra 150 €, Meta tiene 150 € y la fecha cuadra, línea en el historial. Hecho (02/11/2026): AdEngine y Meta en 5 €/día · 150 €, fin 2 dic, línea PRESUPUESTO
- [x] 8.2 Edad del público de Meta en la ficha (campos "edad mín./máx."; por defecto 18-65; Equipo Tierra se queda en 35-48). La usan las campañas nuevas → verificar: `tsc` OK y la propuesta de Meta de Caricaturea sale con la edad de su ficha. Hecho: columnas `ageMin`/`ageMax` (18-65 por defecto), Equipo Tierra fijada en 35-48, Cuadros con Alma 35-65; `approveMetaCampaign` usa la ficha (Caricaturea aún no tiene Meta para probarlo en vivo)
- [x] 8.3 Aplicar la edad de la ficha a una campaña de Meta viva (botón junto al presupuesto) → verificar: Cuadros con Alma pasa de 35-48 a 35-65 en Meta y en el historial. Hecho: Meta 35-65, línea PUBLICO. Ojo: Meta solo deja editar un conjunto cada 30 s (error #613); reintentar
- [x] 8.4 Doble clic en "Crear": la campaña pasa a `CREATING` de forma atómica antes de llamar a Meta/Google; un segundo clic recibe "ya se está creando"; si falla, vuelve a `DRAFT` → verificar: dos peticiones simultáneas de aprobar → una crea, la otra da error; solo una campaña en Meta. Hecho con el borrador de Google de Cuadros con Alma: una petición 200 (campaña 24417447066 en pausa, 5 €/día · 150 €), la otra 409
- [x] 8.6 Ficha arriba y debajo dos pestañas, Meta y Google, una al lado de la otra; cada una con su propuesta o su campaña viva → `next build` OK; revisión visual: María en el panel
- [ ] 8.5 Campaña duplicada de Cuadros con Alma en Meta (`120255427744780260`, en pausa): AdEngine no la conoce, así que no puede borrarla. La borra María en el Administrador de anuncios (o yo por API como excepción, si me lo dice)

**Tests:** el proyecto no tiene test runner. Cada tarea se verifica con `tsc --noEmit` y los pasos manuales de arriba, en producción y sobre campañas reales (en pausa salvo Cuadros con Alma Meta, que ya está activa).

## 9. Referencias que funcionan (inspiración para la IA)

**Idea (María):** pasar a AdEngine anuncios de la competencia que llevan tiempo activos (p. ej. Christian Modern, Biblioteca de anuncios) para que la IA escriba con referencias de lo que funciona. Cubre también el antiguo pendiente "Contexto / aprendizajes".

**Límites comprobados (02/11/2026):** la Biblioteca de anuncios es una página dinámica (no se puede leer desde el servidor de forma fiable) y su API pide una autorización aparte (error 10/2332002, facebook.com/ads/library/api) y solo devuelve anuncios comerciales mostrados en la UE.

**Regla (María, 02/11/2026): antes de generar, copiar lo que funciona.** Se copia la fórmula (formato, gancho, estructura, oferta, botón); no el contenido (frases, imágenes, vídeos, marca, cifras de otros).

- [x] 9.1 Referencias por canal, cada canal en su pestaña, subidas por AdEngine (María, 02/11/2026): lista de referencias con nota de texto y captura opcional (se reduce en el navegador a ≤1280 px JPEG y se guarda en la BD; tabla `Reference`). Se pueden borrar. Vídeos no: captura del primer fotograma + nota → verificar: añadir una referencia con captura en cada pestaña, recargar y siguen ahí; borrar una. Hecho (02/11/2026): en producción, añadir y borrar referencia de prueba en Caricaturea OK (queda la línea REFERENCIA en el historial)
- [ ] 9.2 La IA recibe solo las referencias de su canal y **replica su estructura** (formato, gancho, longitud, oferta, botón) con datos reales del negocio; no calca frases, imágenes ni cifras ajenas. Cada anuncio propuesto indica qué referencia imita. Sin referencias no se genera: el botón de proponer pide añadirlas antes → verificar: "Volver a proponer" en Cuadros con Alma con las referencias de Christian Modern → Meta usa el ángulo (testimonio, casa nueva) y Google la oferta del 15 % y detalles reales (marco de madera, envío gratis Península y Baleares), sin repetir sus frases ni inventar reseñas. Código hecho y bloqueo comprobado ("Añade al menos una referencia que funcione en Google antes de proponer"); falta la prueba con las referencias reales que suba María

La IA ve las capturas (bloques de imagen en la llamada a Claude), como máximo las 6 referencias más recientes del canal.
- [ ] 9.5 Campo "Nuestro cuadro" en cada referencia (María, 02/11/2026): el anuncio que se genere a partir de esa referencia es de ese cuadro; la regla de la IA dice que imagen, vídeo y producto son siempre nuestros → verificar: guardar una referencia con cuadro y verlo en la tarjeta
- [ ] 9.4 Referencias de vídeo: casilla "Es un vídeo" y campo obligatorio "Música y audio" (la IA no oye el vídeo; lo describe María). Secuencia: María pone el enlace → Claude dice lo que ve (fotogramas) → María añade la música → se guarda → verificar: guardar un vídeo sin música da error; con música se guarda y la IA lo recibe como "(vídeo) … Música y audio: …"
- [ ] 9.3 (Opcional, más adelante) Leer solos los anuncios activos de una página de la competencia con la API de la Biblioteca. Requiere que María complete la autorización en facebook.com/ads/library/api; útil solo para competidores que anuncian en la UE

## 10. Botón "Comprar" y enlace al cuadro en Meta

**Por qué:** AdEngine pone siempre "Más información" y manda todo a la portada. Christian Modern usa "Comprar" y cada anuncio lleva a la página de su cuadro (titular = nombre del producto).

- [x] 10.1 Botón de Meta en la ficha (Comprar / Más información / Registrarte; por defecto Comprar). Equipo Tierra y ChatSalsa se quedan en "Más información" → verificar: la ficha guarda el botón y los anuncios nuevos lo usan. Hecho (02/11/2026): `metaCta` (SHOP_NOW por defecto), Equipo Tierra fijada en LEARN_MORE; build OK
- [x] 10.2 Enlace por anuncio: al proponer, cada imagen puede llevar su enlace (`imagen | enlace`, una por línea); sin enlace, la web de la ficha → verificar: la propuesta guarda el enlace de cada anuncio. Código hecho; se prueba en vivo con la propuesta nueva de Cuadros con Alma (sección 11)
- [ ] 10.3 Rehacer los anuncios de una campaña de Meta viva con el botón y los enlaces actuales (en Meta el botón no se edita: se crea un anuncio nuevo y se pausa el viejo). Enlace editable por anuncio en el panel → verificar: Cuadros con Alma pasa a "Comprar" y cada anuncio a la página de su cuadro; los viejos quedan en pausa. Código hecho y desplegado (el anuncio viejo queda en pausa con su historial y se crea uno nuevo, para no mezclar el gasto del día). No aplicado: María decide rehacer Cuadros con Alma desde cero

## 11. Cuadros con Alma desde cero

**Decisión (María, 02/11/2026):** parar todo lo de Cuadros con Alma y hacerlo bien desde cero. Hecho: campaña de Meta pausada desde AdEngine (Meta: 0 € gastados), Google ya en pausa. Se mantienen ficha y referencias.

- [x] 11.1 Botón "Archivar campaña" (solo en pausa o detenida): queda en pausa en Meta/Google con su historial, estado ARCHIVED en AdEngine, el cron no la toca, y la pestaña vuelve a permitir proponer → verificar: archivar las dos de Cuadros con Alma; las pestañas muestran "Proponer"; siguen en pausa en Meta/Google. Hecho (02/11/2026): las dos archivadas; Meta sigue PAUSED; la pestaña Meta muestra el campo «imagen | enlace»
- [ ] 11.2 Referencias de Cuadros con Alma: Meta (vídeo de Christian Modern ya guardado + sus 2 anuncios de imagen) y Google (Centro de transparencia), con la secuencia enlace → lo que veo → música → guardar
- [ ] 11.3 Propuesta de Meta: botón Comprar, cada imagen con el enlace a su cuadro, textos que copian la fórmula de las referencias
- [ ] 11.4 Propuesta de Google con referencias: oferta del 15 % y detalles reales, sin reseñas inventadas
- [ ] 11.5 María revisa, se crean en pausa y las activa ella

## 12. Anuncios casi iguales a las referencias, con nuestros productos y en castellano

**Petición (María, 02/11/2026):** que AdEngine proponga anuncios casi al 100 % iguales a las referencias, pero con nuestros productos y en castellano.
**Límite:** testimonios, reseñas y cifras ("#1", "4,9 estrellas", "el más regalado") no se copian: serían falsos. Todo lo demás sí (formato, estructura, longitud, tono, gancho, botón). Si falta una frase real, AdEngine avisa o usa una nuestra.

- [x] 12.1 Productos en la ficha (nombre, enlace, imagen), comunes a Meta y Google; carga inicial desde la web de Cuadros con Alma → verificar: lista de 21 cuadros en la ficha, se pueden quitar y añadir. Hecho (02/11/2026): 20 cuadros + "La tienda en general" cargados desde la web; datos reales y presupuesto 5 €/día · 150 € en la ficha
- [x] 12.2 "Nuestro cuadro" de cada referencia = desplegable de productos → verificar: las referencias existentes quedan enlazadas a su producto. Hecho: las 9 referencias enlazadas
- [x] 12.3 Propuesta de Meta: un anuncio por referencia con imagen y enlace del producto y textos calcados en estructura; para vídeos, además, guion para grabar → verificar: propuesta de Cuadros con Alma con 3 anuncios y "Imita" de cada uno. Hecho: 3 anuncios con enlace a su cuadro y guion de vídeo en los 2 de vídeo. Pendiente de revisión de María (frase de fundadora calcada de StarminStudio; frase entre comillas que parece testimonio)
- [x] 12.4 Propuesta de Google: un anuncio por referencia, calcado en estructura, con el enlace de su producto o la tienda → verificar: propuesta de Cuadros con Alma con un anuncio por referencia de Google. Hecho: 4 anuncios válidos de 6 referencias (la IA a veces da títulos de más de 30: se descartan; el error ya dice qué llegó). Lector de JSON de la IA más robusto

## 13. Vídeos en los anuncios de Meta

**Petición (María, 02/11/2026):** que Claude cree los vídeos (con las fotos de cada cuadro, estilo de la prueba de La oveja que faltaba), pero que AdEngine deje editar cada anuncio y subir su propio vídeo o imagen.

- [x] 13.1 Almacén de archivos: Vercel Blob `adengine-media` (público, enlazado al proyecto; `BLOB_READ_WRITE_TOKEN`). Público porque Meta descarga el vídeo por su enlace
- [x] 13.2 En la propuesta de Meta, cada anuncio con "Cambiar por mi vídeo o imagen": el navegador sube el archivo directo al almacén (sin el límite de 4,5 MB) y AdEngine lo pasa a Meta; el vídeo guarda como miniatura la imagen del anuncio → verificar: subir el vídeo de prueba a un anuncio de Cuadros con Alma, se ve en la tarjeta y Meta lo procesa. Hecho (02/11/2026): vídeo de prueba subido al almacén y puesto en el anuncio 1 de Cuadros con Alma; Meta lo da por listo (8,3 s) con la foto del cuadro de miniatura. La subida desde el navegador (botón del panel) la prueba María
- [ ] 13.3 Vídeos de Claude para los anuncios de vídeo (La oveja que faltaba, Calvario al alba) con la música que elija María de la Sound Collection de Meta, subidos por la misma vía

## 14. "Comprar" en la ruta del enlace de Google

**Decisión (María, 02/11/2026):** en búsqueda no hay botón; se pone "comprar" en la ruta visible del enlace (cuadrosconalma.com/comprar/cuadros). Campo en la ficha, se aplica a todos los anuncios de búsqueda al crearlos.

- [ ] 14.1 Campo "Ruta del enlace en Google" (2 partes, 15 caracteres, sin espacios) → `path1`/`path2` del anuncio adaptable → verificar: Cuadros con Alma guardado como comprar / cuadros; al crear la campaña de Google los anuncios lo llevan

## 15. Imágenes en los anuncios de búsqueda de Google

**Petición (María, 02/11/2026).** Al crear la campaña de Google, AdEngine sube las fotos de hasta 3 cuadros (los de sus anuncios, luego los de las referencias de Meta) recortadas a 1,91:1 y 1:1 y las enlaza a la campaña (AD_IMAGE). Google decide cuándo enseñarlas; si la cuenta aún no las admite, se apunta en el historial y la campaña se crea igual.

- [ ] 15.1 Subida y enlace de imágenes al crear la campaña de Google → verificar: al crear la de Cuadros con Alma, línea IMAGENES en el historial y los recursos de imagen enlazados en Google Ads

## 16. Remarketing en Meta

**Petición (María, 02/11/2026):** usar remarketing en Meta desde el principio. Reparto acordado: 80 % captación, 20 % remarketing, dentro del mismo tope.

- [x] 16.1 Públicos por negocio creados por AdEngine desde el píxel: "Visitantes 30 días" (todo el tráfico) y "Compradores 180 días" (Purchase, para excluir). Se guardan en la ficha y se reutilizan → verificar: aparecen en la cuenta de Meta de Cuadros con Alma. Código hecho; se crean al crear la campaña (comprobar entonces)
- [x] 16.2 Al crear la campaña de Meta: conjunto de captación (80 % del tope, público de la ficha) + conjunto de remarketing (20 %, visitantes sin compradores), con los mismos anuncios en los dos. Si el remarketing falla, la campaña se crea igual y se apunta → verificar: dos conjuntos en Meta con 120 € y 30 €. Código hecho; comprobar al crear la de Cuadros con Alma
- [x] 16.3 Métricas y frenos con dos conjuntos: el gasto de los dos anuncios gemelos se suma por día antes de guardarlo; la regla de pausa pausa los dos; el presupuesto y el rehacer/añadir anuncios tocan los dos conjuntos → verificar: `tsc`, build y, con datos, que el gasto del panel cuadra con Meta. `tsc` y build OK; cuadre con datos reales pendiente

Nota: el píxel se instaló el 02/11/2026; Meta necesita ~100 personas en el público para enseñar remarketing, así que ese conjunto gastará poco al principio.

## 17. Cada palabra clave de Google lleva a su página

**Petición (María, 02/11/2026):** las búsquedas de cuadros concretos o temas (Buen Pastor, Virgen María, versículos…) deben aterrizar en esa página, no en la portada. La web ya tiene una página por cuadro y 36 colecciones (/coleccion/…, p. ej. buen-pastor, virgen-maria, versiculos).

- [x] 17.1 Enlace por palabra clave: la IA que elige las palabras asigna a cada una la página más específica de la ficha (cuadro, colección o tienda); se guarda en la palabra y, al crear, va como `finalUrls` de la palabra en Google; desplegable "Lleva a" en la tabla de la propuesta → `tsc` y build OK
- [x] 17.2 Colecciones de la web cargadas como páginas en la ficha de Cuadros con Alma → verificar: aparecen en "Nuestros productos" y en el desplegable. Hecho: 39 colecciones; la sección de productos es plegable
- [x] 17.3 Volver a proponer Google de Cuadros con Alma → verificar: cada palabra con su página (Buen Pastor → /coleccion/buen-pastor, versículos → /coleccion/versiculos…). Hecho: 6 anuncios, 27 palabras, las 27 con página. Arreglado de paso: descripciones de las referencias = dos de 90; acortado en dos rondas sin cortar frases; filtro de rankings/reseñas/cifras ("más regalado", "nº 1", "estrellas"…)

## 18. Google por temas y negocios nuevos sin ayuda

**Petición (María, 02/11/2026):** que cada búsqueda vea la imagen de su cuadro (grupos por tema) y que el siguiente negocio se pueda montar entero desde AdEngine.

- [x] 18.1 Grupos por tema: la IA que elige las palabras las agrupa en 3-7 temas; cada grupo con su página (colección o cuadro) y hasta 2 fotos de cuadros del tema
- [x] 18.2 Un anuncio por grupo, que habla del tema y calca la referencia que mejor le encaje (indica cuál)
- [x] 18.3 Al crear: un grupo de anuncios de Google por tema, con sus palabras, su anuncio (a la página del grupo) y sus fotos (AD_IMAGE a nivel de grupo); las pausas y cambios de puja usan el grupo de cada palabra
- [x] 18.4 Panel: columna "Grupo" en las palabras y el grupo en cada anuncio de la propuesta
- [x] 18.5 Botón "Importar desde la web" en la ficha: lee /sitemap.xml y carga cada página de producto y colección con su título y su foto (og:image o la del sitemap) → verificar con caricaturea.com. Código de 18.1-18.5 hecho, `tsc` y build OK; falta probar en producción
- [x] 18.6 Volver a proponer Google de Cuadros con Alma → verificar: grupos Virgen María, Buen Pastor, versículos… cada uno con su anuncio, su página y sus fotos. Hecho (02/11/2026): 6 grupos (Religiosos modernos, Virgen María, Buen Pastor, Versículos, Jesús y Sagrado Corazón, Regalos), 32 palabras, 6 anuncios, 2 fotos por grupo. Importar probado con Caricaturea: 14 colecciones + 150 diseños con foto (los productos están en /p/: se saltan páginas por palabras, no por ruta). Pendiente: comprobar al crear que Google acepta grupos e imágenes

## 19. Vídeo obligatorio cuando la referencia es un vídeo

**Petición (María, 03/11/2026):** si una referencia de Meta es un vídeo, la propuesta tiene que traer un vídeo parecido hecho con nuestro producto, no una imagen.

**Cómo es hoy:** cada referencia de Meta da un anuncio con la imagen del producto; el vídeo lo monta Claude a mano (ffmpeg + textos renderizados con Chrome) y María lo sube con "Cambiar medio". Ejemplo: `videos/bebes/bebes-tamano-real.mp4` (misma habitación, 6 estilos de lámina, 2 textos, 10 s, 9:16).

**Suposiciones (a confirmar):**
- Los vídeos de referencia que copiamos son "fotos con cortes o zoom + textos encima + música" (los de The Birth Poster, Karykatura, Cuadros con Alma). No grabamos vídeo real ni voz en off.
- Hace falta más de una foto por producto (en el de Bebés: la lámina en varios estilos). Si el producto tiene 1 sola foto, el vídeo se hace con zoom lento sobre esa foto.
- La música es un archivo por negocio que sube María (bajado de la Sound Collection de Meta). Sin música, el vídeo va en silencio.
- Obligatorio = si la referencia es vídeo y el producto no tiene fotos, la propuesta se para con un aviso claro (igual que hoy cuando falta el producto).

**Cómo se monta en el servidor:** ffmpeg dentro de la función de Vercel (paquete `ffmpeg-static`) y una fuente .ttf en el repo para los textos (sin emojis: ffmpeg no pinta emojis de color). Cada vídeo se monta en su propia llamada (máx. 300 s) para no pasarse del tiempo: la propuesta se crea con "vídeo pendiente" y el panel pide los vídeos uno a uno.

**Alternativa descartada por ahora:** montar el vídeo en el navegador de María (canvas + grabadora). Pinta emojis, pero Chrome graba en WebM y no siempre en MP4, y depende de tener la pestaña abierta.

TODOs (uno a uno, cada uno se prueba antes de pasar al siguiente):
- [x] 19.1 Fotos por producto: en "Nuestros productos" cada producto admite varias fotos (subir, ver y quitar) → verificar: subir las 6 láminas de Bebés a un producto y verlas en el panel. Hecho (03/11/2026): las 6 fotos de la lámina de nacimiento (habitación con cómoda, 6 estilos) guardadas en el producto; la subida desde el botón del panel la prueba María
- [x] 19.2 Música por negocio: campo en la ficha para subir un mp3/mp4 → verificar: subir la Pavane a Cuadros con Alma y oírla desde la ficha. Hecho a medias (03/11/2026): campo, subida y aviso «Sin música» en la ficha y en la propuesta; probado el montaje con la Pavane desde el almacén. Falta que María suba la música de cada negocio
- [x] 19.3 Montador `src/lib/video.ts`: fotos + textos con tiempos + música → mp4 9:16 en Blob. Primero en local → verificar: con las 6 láminas sale un vídeo como `bebes-tamano-real.mp4`. Hecho (03/11/2026): 10 s con textos y música en ~5 s
- [x] 19.4 El montador en Vercel (ruta `POST /api/anuncios/[id]/video`) → verificar: generar el vídeo de un anuncio de prueba en producción y que Meta lo dé por listo. Hecho (03/11/2026): anuncio 1 de la propuesta de Bebés montado en 19 s y subido a Meta. El ffmpeg de Linux no trae drawtext: los textos se pintan como imagen con sharp
- [x] 19.5 Guion del vídeo: la IA, a partir de la descripción de la referencia, devuelve escenas (segundos, foto, texto en castellano adaptado) → verificar: con la referencia de The Birth Poster devuelve ~10 s, 6 cortes, "Recuerda lo pequeño que era" / "Diseña la tuya". Hecho (03/11/2026): 10 s, «Recuerda lo pequeñito que era 👶» (0-4 s) / «Diseña la tuya ahora 👉». La 1.ª versión dejó 4 s fijos al final → regla de mantener el ritmo
- [x] 19.6 Propuesta de Meta: referencia de vídeo → anuncio de vídeo (obligatorio; aviso si faltan fotos); el panel monta los vídeos pendientes y los enseña en la tarjeta → verificar: proponer Bebés y que los anuncios de referencias de vídeo salgan con vídeo. Hecho (03/11/2026): propuesta de Bebés con 7 anuncios, el de la referencia de vídeo con guion; «Crear en pausa» se bloquea hasta que estén montados. Ojo: solo cuentan como vídeo las referencias marcadas como vídeo
- [x] 19.7 "Rehacer vídeo con mis comentarios" en la tarjeta (cambiar textos, orden o duración) → verificar: pedir un cambio de texto y que el vídeo nuevo lo lleve. Hecho (03/11/2026): «que se vea el cuadro entero y cambie cada 1,7 s» → vídeo nuevo con el cuadro entero y el ritmo pedido

## 20. Medir la compra de verdad, por negocio, campaña y anuncio (1.1 del plan de validación de MVPs)

**Petición (María, 03/11/2026):** que AdEngine sepa qué campaña y qué anuncio trae cada venta, para decidir si un MVP vende a un coste que deja margen.

**Cómo está hoy (revisado 03/11/2026):**
- Cada web cobra con su Stripe y tiene su webhook (`checkout.session.completed`): Cuadros (`fe/main.py`), Caricaturea (`app/main.py`, en la cuenta Chatsalsa), Bebés (`bp/main.py`). AdEngine NO recibe esas ventas (su webhook `/api/webhooks/stripe` no está dado de alta en ninguna cuenta).
- Las 3 webs ya lanzan en el navegador `track('purchase')` en la página de gracias → Meta recibe `Purchase` del píxel (sin `eventID`, así que no se puede emparejar con un aviso del servidor). Google solo recibe la conversión si `GADS_LABEL` está puesto, y no lo está en ninguna.
- Meta optimiza y AdEngine cuenta "clic a compra" (`InitiateCheckout`), no compras.
- AdEngine ya sabe subir ventas a Google por gclid (`uploadClickConversion`, acción "Venta · negocio" tipo subida), pero nunca le llegan.
- Bebés usa la cuenta de Google de Caricaturea.

**Enfoque (recomendado):** cada web, al cobrar, avisa a AdEngine; AdEngine apunta la venta y se la pasa a Google y a Meta. Un solo sitio que entiende de anuncios para todos los MVP; en cada web, un cambio pequeño y siempre el mismo.
- En la web, al crear el pago de Stripe, se guardan en `metadata` los identificadores del clic: `gclid` (Google), `_fbc`/`_fbp` (Meta), y la página de entrada.
- El webhook de la web, al cobrar, manda a AdEngine `POST /api/ventas` (con una clave por negocio): pedido, importe, email, gclid, fbc, fbp.
- AdEngine: guarda la venta con su canal; si hay gclid la sube a Google (acción "Venta · negocio"); siempre manda `Purchase` a Meta por la API de conversiones (CAPI) con `event_id` = id del pedido. En el navegador, `fbq('track','Purchase', …, {eventID: id del pedido})` para que Meta no la cuente dos veces.
- Google: solo subida desde AdEngine (sin etiqueta en el navegador), así no hay dobles.

**Alternativa descartada:** poner la etiqueta de Google y la CAPI dentro de cada web. Más rápido para una web, pero hay que repetirlo (claves, código) en cada MVP nuevo y AdEngine seguiría sin ver las ventas.

TODOs (uno a uno, cada uno probado antes de pasar al siguiente):
- [x] 20.1 AdEngine: `POST /api/ventas?negocio=…` con clave por negocio (se ve y se copia en la ficha); guarda la venta (pedido único: si llega dos veces no se duplica) → verificar: mandar una venta de prueba con curl, sale en «Ventas registradas»; repetirla no la duplica; sin clave → 401. Hecho (03/11/2026): sin clave, clave mala o de otro negocio → 401; sin importe o texto raro → 400; modo `test: true` comprueba sin guardar. El índice único (negocio, pedido) pedía `--accept-data-loss` en el despliegue: el duplicado se controla en el código. El duplicado real se verá con la 1.ª venta
- [x] 20.2 AdEngine sube a Google la venta con gclid → verificar: venta de prueba con un gclid real de un clic de hoy; Google la acepta (o explica por qué no). Hecho (03/11/2026): Google ya NO admite `uploadClickConversions` a integraciones nuevas → Data Manager API (`events:ingest`, permiso `datamanager`, API habilitada en el proyecto 149248140387, Google reconectado). Validación (`validateOnly`) OK
- [x] 20.3 AdEngine manda `Purchase` a Meta por CAPI (email con hash, fbc, fbp, importe, event_id) → verificar: evento de prueba con el código de prueba del Administrador de eventos; aparece como «Servidor». Hecho (03/11/2026): Meta responde `events_received: 1` (el token del usuario del sistema puede escribir en el píxel de Bebés)
- [x] 20.4 Web de Bebés: identificadores del clic en el pago de Stripe + aviso a AdEngine en el webhook + `eventID` en el Purchase del navegador → verificar: compra en el entorno de prueba de Stripe de Bebés → venta en AdEngine con canal, y en Meta un único Purchase (navegador + servidor emparejados)
- [x] 20.5 Lo mismo en Caricaturea → verificar: igual que 20.4 (sin comprar de verdad: evento de prueba de Stripe o compra de 1 €, lo decide María)
- [x] 20.6 Lo mismo en Cuadros con Alma → verificar: igual. Hecho (03/11/2026) en las 3 webs: `adengine.py` (clicks + report_sale), gclid en cookie `ae_gclid` (90 días), `_fbc`/`_fbp` del píxel → metadata del pago de Stripe; webhook → AdEngine; `fbq Purchase` con `eventID` = pedido. Probado cada una contra AdEngine en modo prueba (200, canal correcto, Google valida). Variables `ADENGINE_SALES_URL`/`ADENGINE_KEY` puestas por María en Render (otra cuenta); las 3 webs sirven el código nuevo. Falta ver la 1.ª venta real en «Ventas registradas»
- [ ] 20.7 AdEngine lee de Meta las compras (`purchase`) por anuncio además de los clics a compra, y enseña ventas y coste por venta por campaña y anuncio → verificar: tras 20.4–20.6, la tabla de anuncios muestra compras y coste por compra

**Lo que necesito de María:** confirmar que puedo tocar los 3 repos de las webs (despliegan solos en Render al subir) y cómo probamos 20.5/20.6 (evento de prueba de Stripe o compra real pequeña).

## Plan de validación de MVPs (María, 03/11/2026)

Objetivo: que AdEngine no solo lance campañas, sino que diga rápido y con datos si un MVP vende a un coste que deja margen (escalar, iterar o parar).

**Meta de negocio (María, 03/11/2026):** el CAC más bajo posible con el volumen de ventas que lleve la cartera a **10.000 € de EBITDA al mes**. Cada mejora se mide por cuánto acerca a esa cifra: margen por venta (precio × margen − CAC) × ventas − costes fijos.

Orden acordado (03/11/2026): primero aprender rápido copiando lo probado; repartir el dinero cuando haya ventas que comparar.

| # | Qué | Estado |
|---|---|---|
| 1 | Medir la compra de verdad (webs → AdEngine → Google y Meta) | Hecho (sección 20) |
| 2 | CAC real, embudo y veredicto por negocio | Hecho (sección 21) |
| 3 | **Copiar lo probado, pocos anuncios** (hecho, sección 22): fecha de inicio en cada referencia (aviso si < 1 mes) y propuesta de Meta con 4 anuncios marcados como máximo (las referencias más antiguas, vídeo primero) | Siguiente |
| 4 | **Rotación de ganadores**: a los 3-4 días proponer pausar los flojos y dejar el dinero al que vende | Hecho (sección 23) |
| 5 | **CAC de validación vs CAC de escalado** (hecho, sección 24) en la ficha (el veredicto usa el de validación para no parar demasiado pronto). El presupuesto de experimento queda apuntado | Pendiente |
| 6 | ~~Camino a 10.000 €~~ | Descartado por ahora (María, 03/11/2026) |
| 7 | **Reparto del dinero** entre canales y negocios (propuesta semanal, María aprueba) | Hecho (sección 25) |
| 8 | **Escalado progresivo** (+20-30 % cada 3-4 días) y optimizar a compra / CPA objetivo cuando haya datos | Apuntado |
| 9 | **Alertas** (primera venta, anuncio rechazado, gasto sin ventas, tope) | Apuntado |
| 10 | **Diagnóstico de la web** (clics a compra sin ventas → qué cambiar) | Apuntado |
| 11 | **Alta exprés** (URL → ficha, productos, referencias y campañas en < 30 min) | Apuntado |
| 12 | **Aprendizaje entre negocios** y test de demanda sin producto | Apuntado |

## 21. CAC real y veredicto por negocio (1.2)

**Cómo está hoy:** la página principal enseña «Coste por venta» con las conversiones de las plataformas; en Meta esas conversiones son clics a compra (InitiateCheckout), no compras, así que el número engaña. La ficha tiene el CAC tope (coste máximo por venta). Las ventas reales ya llegan a AdEngine (tabla `Sale`, con canal google/meta/organic).

**Qué se enseña (tarjeta arriba en la página del negocio y resumen en la principal):**
- Gasto total (todas las campañas, Google + Meta), ventas reales (las que avisa la web) e ingresos.
- **CAC real = gasto / ventas que vienen de anuncios** (canal google o meta), comparado con el CAC tope. Por canal: Google y Meta por separado.
- Embudo: impresiones → clics → clics a compra → ventas.
- **Veredicto**, con reglas fijas y explicadas en la tarjeta:
  - ⚪ **Aún pronto**: gastado menos que 1 CAC tope.
  - 🟢 **Escalar**: 3 o más ventas y CAC real ≤ CAC tope.
  - 🟡 **Iterar**: hay ventas pero CAC real > tope, o hay clics a compra sin ventas (el problema está en la web o el precio), o menos de 3 ventas con CAC bueno (falta muestra).
  - 🔴 **Parar o pivotar**: gastado 3 × CAC tope o más y 0 ventas.

**Suposiciones:** las ventas «orgánicas» (sin clic de anuncio) no cuentan para el CAC, pero se enseñan aparte. Los umbrales (1×, 3×, 3 ventas) son fijos de momento; si hace falta, luego van a la ficha.

TODOs:
- [x] 21.1 Cálculo en `src/lib/validation.ts` (función pura: gasto, ventas, CAC por canal, embudo, veredicto) con tests (`node --test`) para cada veredicto → verificar: los tests pasan. Hecho (03/11/2026): 9 tests (`npm test`, tsx + node:test) en verde
- [x] 21.2 Tarjeta de validación arriba en la página del negocio → verificar: en los 3 negocios sale «Aún pronto» con su gasto y 0 ventas. Hecho (03/11/2026): Bebés, Caricaturea y Cuadros en «Aún pronto», 0 € gastados (Meta aún en preparación)
- [x] 21.3 Página principal: cambiar «Coste por venta» (engañoso en Meta) por CAC real + veredicto → verificar: la principal enseña el veredicto de cada negocio. Hecho (03/11/2026). Ojo: Equipo Tierra sale «Parar» (gastó sin ventas registradas; su web no avisa de ventas a AdEngine, así que puede tener ventas que AdEngine no ve)

## 22. Copiar lo probado, con pocos anuncios (punto 3)

**Por qué:** un anuncio que lleva más de 1 mes activo en la Biblioteca casi seguro le es rentable a su dueño. Y con 5 €/día, Meta no aprende con 7 anuncios (Bebés salió con 7, 14 con remarketing).

TODOs:
- [x] 22.1 Campo «En circulación desde» en cada referencia (solo la fecha, sin aviso: María, 03/11/2026) → verificar: guardar la fecha en una referencia de Bebés y verla en la tarjeta. Hecho (03/11/2026): campo en el alta y en cada tarjeta; fecha mal escrita → 400
- [x] 22.2 Propuesta de Meta: como mucho 4 anuncios marcados (referencias más antiguas primero, vídeo antes que imagen); el resto sale desmarcado → verificar: con las 7 referencias de Bebés salen 4 marcadas (los 3 vídeos y la imagen más antigua). Hecho (03/11/2026): `pickMetaAds` con 3 tests (caso Bebés incluido); se verá en la próxima propuesta real
- [x] 22.3 Poner la fecha a las referencias que ya hay (las anoté en las notas) → verificar: todas las de Meta de los 3 negocios con fecha. Hecho (03/11/2026): 14 referencias. Menos de 1 mes: Caricaturea 2 oct, Cuadros 11 oct y 23 oct

## 23. Rotación de ganadores en Meta (punto 4)

**Cómo está hoy:** regla automática por anuncio: 2 × CAC tope gastados sin clics a compra → se pausa solo. No se compara un anuncio con otro: uno que vende el doble de caro que el mejor sigue gastando.

**Regla nueva (propuesta, María aprueba con un clic en «Propuestas pendientes»):**
- Se mira cuando la campaña lleva 3 días o más.
- Resultado de cada anuncio = compras; si la campaña aún no tiene compras, clics a compra.
- Si el mejor anuncio tiene resultados, se propone pausar los que hayan gastado al menos 1 CAC tope y cuesten más del doble por resultado que el mejor (o no tengan ninguno). Siempre queda activo el mejor. Al pausar, se pausa también su copia de remarketing. El dinero lo reparte Meta solo entre los que quedan.

TODOs:
- [x] 23.1 Cálculo `metaRotation` (función pura) con tests → verificar: tests (ganador claro, sin datos suficientes, nunca pausa el mejor, compras mandan sobre clics a compra). Hecho (03/11/2026): 6 tests en verde (18 en total)
- [x] 23.2 En la actualización diaria crea la propuesta «Pausar anuncio» (una por anuncio, sin repetir) y al aprobarla lo pausa con su remarketing → verificar: propuesta de prueba aprobada pausa el anuncio en Meta y en AdEngine. Hecho en código (03/11/2026); la pausa usa la misma función que el botón «Pausar». Verificación real: cuando Meta empiece a entregar (mañana se pausan 3 imágenes de Bebés con el botón) y con la 1.ª propuesta tras 3 días de datos

## 24. CAC de validación frente a CAC de escalado (punto 5)

**Por qué:** el CAC tope de la ficha (precio × margen × 0,5: 4-10 €) es el de crecer con margen. Mientras se prueba un MVP se acepta pagar más por venta para aprender; con un solo tope, el veredicto y las pausas automáticas cortan demasiado pronto.

- **CAC de escalado** = el CAC tope de siempre: para «Escalar» y para proponer subir pujas.
- **CAC de validación** (nuevo, en la ficha; vacío = 2 × CAC de escalado): para «Aún pronto» (< 1×), «Parar» (≥ 3× sin ventas) y para las pausas automáticas (anuncio de Meta o palabra de Google que gasta 1 CAC de validación sin conversiones; antes 2 × CAC tope, mismo importe con el valor por defecto).

TODOs:
- [x] 24.1 Campo en la ficha + veredicto con los dos CAC (tests) → verificar: tests; en la ficha se ve y se guarda. Hecho (03/11/2026): en producción Bebés enseña «escalado 6 € · validación 12 €»; guardar vacío → valor por defecto
- [x] 24.2 Pausas automáticas con el CAC de validación → verificar: con el valor por defecto, mismo umbral que antes; con un valor puesto, cambia el umbral (tests). Hecho (03/11/2026): 22 tests en verde

## 25. Reparto del dinero entre canales y negocios (punto 7)

**Idea:** el dinero va donde cada euro trae ventas más baratas. AdEngine **propone** una vez por semana y María aprueba con un clic (nada se mueve solo). Las cifras salen de las ventas reales que avisan las webs (canal google/meta), no de las conversiones de las plataformas.

**Reglas:**
- **A · Entre Google y Meta del mismo negocio** (si tiene las dos activas): con 3 o más ventas de anuncios en total, si un canal vende con CAC ≤ escalado y el otro cuesta más del doble por venta (o no vende tras gastar 1 CAC de validación) → mover el **30 %** del presupuesto diario del peor al mejor. El total del negocio no cambia.
- **B · Entre negocios:**
  - Veredicto **Parar** → proponer pausar sus campañas (libera ese dinero).
  - Veredicto **Escalar** → proponer **+25 %** de presupuesto diario en su mejor canal (tope total proporcional).
- Como mucho una propuesta de presupuesto por campaña cada 7 días (cambios grandes o seguidos hacen que Meta y Google vuelvan a aprender).

**Suposición:** sin presupuesto global de cartera; «mover entre negocios» = cortar los que paran y subir los que escalan. Si María quiere un total fijo al mes, se añade después.

TODOs:
- [x] 25.1 Cálculo `budgetMoves` (función pura) con tests: mover entre canales, pausar si Parar, +25 % si Escalar, nada sin datos → verificar: tests. Hecho (03/11/2026): 6 tests (28 en total)
- [x] 25.2 Propuestas semanales en la actualización diaria (máx. 1 por campaña cada 7 días) y aplicarlas al aprobar (mover, subir, pausar) → verificar: propuesta de prueba aprobada cambia el presupuesto en Google/Meta y en AdEngine. Hecho en código (03/11/2026): se generan tras la actualización diaria; aplicar usa `setBudget`/`setStatus` (los mismos que los botones). Verificación real con la 1.ª propuesta
- [x] 25.3 La página principal avisa de las propuestas de dinero pendientes de cada negocio → verificar: se ve el aviso. Hecho (03/11/2026): «Para decidir» y «Hecho solo (7 días)» en la principal; arriba de cada negocio, las propuestas con Aplicar/Descartar y lo hecho solo esta semana (María: las pausas automáticas siguen solas pero a la vista)

## 26. Presupuesto mensual de la cartera

**Petición (María, 03/11/2026):** un campo con el presupuesto mensual total para todas las campañas.

- Campo en la página principal (ajuste global, no de una ficha). Vacío = sin límite.
- Resumen: comprometido (suma de diarios de campañas activas × 30,4) y gastado este mes, frente al mensual; en rojo si se pasa.
- Reparto (sección 25): la propuesta de +25 % dice si cabe en el mensual o cuánto se pasa y de qué negocio sacarlo. Nada se recorta solo.
- Al crear una campaña nueva, aviso si con ella se pasa del mensual.

TODOs:
- [ ] 26.1 Ajuste `monthlyBudget` + campo y resumen en la principal → verificar: guardar una cifra y ver comprometido/gastado frente a ella
- [ ] 26.2 `budgetMoves` tiene en cuenta el hueco del mensual (tests) → verificar: tests
- [ ] 26.3 Aviso al crear campaña si se pasa del mensual → verificar: con un mensual bajo sale el aviso en la propuesta

## 27. Referencias desde capturas (04/11/2026)

**Petición (María):** «que le pegue ahí directamente los pantallazos y que los transforme en referencias como hacemos aquí». Hoy Claude lee la captura y escribe la nota a mano; AdEngine solo guarda captura + nota.

**Cómo:** en el bloque de referencias, «Pegar o subir capturas» (pegar con Cmd+V o elegir hasta 3 imágenes, de la Biblioteca de Meta o del Centro de transparencia de Google). AdEngine las manda a la IA, que devuelve cada anuncio que ve: nota (titular, texto, enlaces, botón, a quién habla, qué NO copiar), fecha «en circulación desde» si sale, si es vídeo, y dónde está en la captura. AdEngine recorta cada anuncio. María ve las tarjetas, marca cuáles guardar, corrige la nota y pulsa Guardar. Nada se guarda sin ella (como «enseñar antes de guardar»).
- Vídeos: con una captura, la IA describe lo que se ve; la música la escribe María (la IA no oye). El vídeo entero no lo lee aquí.

TODOs:
- [x] 27.1 `POST /api/negocios/[id]/referencias/leer` (no guarda): IA con visión + recorte con sharp → verificar: con la captura de Founderz (19 anuncios de texto) devuelve los anuncios con su texto y recortes que se ven bien. Hecho (04/11): Founderz (Google) 8 anuncios en 35 s, texto y recortes bien; The Birth Poster (Meta) 8 anuncios con identificador, fecha y «N meses», vídeos detectados. Corregidos enlaces «[object Object]» y puntos dobles
- [x] 27.2 Panel: pegar/subir capturas, tarjetas con casilla, nota editable, fecha, vídeo y música; «Guardar seleccionadas» → verificar: guardar 2 de prueba y verlas en la lista
- [x] 27.3 Tests del recorte (cajas fuera de la imagen, porcentajes) → verificar: `npm test`
- [x] 27.4 Vídeos de Meta (María: «en Meta a veces te paso links a vídeos»): el enlace de la Biblioteca no se puede bajar desde el servidor; María sube el vídeo (o capturas) y pega el enlace; AdEngine saca fotogramas con ffmpeg, la IA describe el vídeo (planos, textos, ritmo, duración) y la tira de fotogramas queda como imagen de la referencia; la música, María → verificar: con el vídeo de The Birth Poster sale una descripción como la que hizo Claude. Hecho (04/11) con un vídeo de Bebés del almacén: «VÍDEO vertical de 10 s», cámara fija, cambios de estilo con sus segundos y textos sobreimpresos; tira de 6 fotogramas como imagen. Se le pasa el formato real (la tira engañaba: decía horizontal) y se quita el markdown. El guardado desde el panel lo prueba María

## 28. Aprobar o descartar anuncios de Google (04/11/2026)
- [x] Casilla «Incluir en la campaña» en cada anuncio de la propuesta de Google (como en Meta) → verificar: solo se suben los marcados.
- [x] Aviso y bloqueo si un grupo con palabras se queda sin anuncio (`googleGroups.ts`) → verificar: 3 tests.
- Precio «Desde 300 €» en Formación IA: sale del campo Precio de la ficha (300); se corrige en la ficha, no en el código.

## 29. ¿Falla el anuncio o la página? + aprender de nuestros ganadores (05/11/2026)

**Por qué (objetivo 10.000 €/mes de EBITDA):** hoy vemos clics y ventas, pero no dónde se pierde la gente. Sin eso no sabemos si arreglar el anuncio, la página o el precio, y gastamos en cambiar lo que no está roto. Comparado con AdStellar, solo nos quedamos con esto (María: «solo las features que de verdad importan»). Fuera: cientos de combinaciones, agente que mueve dinero solo, sincronización cada hora, Slack, avatares (de momento).

**Embudo por negocio (últimos 14 días):** impresiones → clics → visitas a la página → inicios de pago → compras.
- Meta: todo sale de Meta (añadir `landing_page_view` a lo que ya leemos).
- Google: impresiones, clics y ventas (Stripe con gclid). Sin visitas ni pagos iniciados.
- Diagnóstico, solo con ≥100 clics (antes: «faltan datos»), con umbrales orientativos que se pueden ajustar:
  - CTR bajo (Meta <0,8 %, Google <3 %) → «el anuncio no atrae: cambia la creatividad o el gancho».
  - Visitas/clics <70 % (Meta) → «la página tarda o falla al abrir».
  - Pagos iniciados/visitas bajo (<3 %) → «la página no convence: oferta, precio o confianza».
  - Compras/pagos iniciados <30 % → «se caen en el pago: precio final, envío o formulario».
  - Se muestra solo el cuello de botella más grave, en la ficha y en «Para hoy».

TODOs:
- [x] 29.1 Leer y guardar visitas a la página de Meta (`landing_page_view`) por día → verificar: test del lector de acciones + una campaña real muestra visitas.
- [x] 29.2 `funnel.ts` (puro): totales del embudo y diagnóstico con los umbrales → verificar: tests (cada cuello de botella, «faltan datos» con <100 clics).
- [x] 29.3 Ficha: bloque «Dónde se pierde la gente» (embudo con % entre pasos + la frase del diagnóstico) → verificar: se ve en Bebés/Caricaturea/Cuadros con sus datos.
- [x] 29.4 Inicio, «Para hoy»: una línea por negocio con cuello de botella claro → verificar: aparece solo cuando hay ≥100 clics.
- [x] 29.5 Ganadores propios: cuando un anuncio de Meta vende con CAC ≤ CAC de escalado (≥2 ventas), AdEngine propone guardarlo como referencia («nuestro ganador»); María lo acepta en «Para decidir» → verificar: test de la regla + la propuesta aparece y, al aceptar, la referencia queda con su imagen/vídeo y textos.

## Pendiente (después)
- [x] Borrada la ruta de diagnóstico `src/app/api/debug/ideas` (01/10/2026)
- [x] App OAuth de Google Cloud publicada ("In production") y Google Ads reconectado (01/10/2026)
- [x] Google Ads conectado; cuenta RankCoworker (9148745988) asignada; campaña creada y activada (01/10/2026)
- ~~Cambiar la contraseña de Neon~~ — descartado por María (01/10/2026)
- [x] Next.js 14.2.15 → 14.2.35 (01/10/2026). Verificado en local: build OK, login 401/200, snippet y track 200, cabecera de bypass del middleware → 401 (también 401 en producción antes del cambio). Quedan avisos que solo se arreglan en Next 15.5+/16 (salto de versión mayor, tarea aparte); casi todos afectan a funciones que no usamos (next/image, Server Actions, rewrites)
- Consent Mode en el banner de Rankcoworker (RGPD)
- Cron: `0 6 * * *` es 08:00 solo en horario de verano
- [x] Google Ads API v22 → v26 (02/11/2026): v22 ya rechazada por Google (400) y el permiso OAuth estaba revocado (`invalid_grant`, reconectado). Desde entonces el cron no leía Google: RankCoworker sin métricas ni frenos. Verificado: campos y enums usados existen en el discovery de v26

## Embudo de Meta: el aviso «se pierden al abrir la página» era falso (11 nov)

Meta solo cuenta visitas y pagos de quien acepta las cookies (las webs cargan el
píxel tras el consentimiento). Con Clarity y pruebas de carga se comprobó que las
tres webs abren bien (rendimiento 82-93/100), así que un % bajo de «visitas» no es
un fallo de carga.

- [x] `funnel.ts`: se quita el diagnóstico «carga»; se sigue diagnosticando página
      y pago, y si Meta ve menos del 70 % de los clics se añade un aviso de que
      visitas y pagos están infracontados.
- [x] Test actualizado (`funnel.test.ts`); 50/50 pasan, tipos sin errores.

## Meta solo en Facebook e Instagram (11 nov)

Desglose de Meta por ubicación: en Cuadros con Alma, Audience Network dio 74 de
223 clics y 0 visitas a la web (clics accidentales). Sin señal de compra, Meta se
va a por el clic más barato.

- [x] `adSetTargeting`: todos los conjuntos (nuevos y al aplicar público) llevan
      `publisher_platforms: facebook, instagram`. Test nuevo; 51/51 pasan.
- [x] Aplicado con «aplicar público» a las campañas de Meta de Caricaturea, Bebés y Cuadros.

## Meta: optimizar por «añadir al carrito» y cambiar la optimización de una campaña viva (11 nov)

Caricaturea: el píxel registra 60 «caricatura generada» y solo 2 pagos iniciados
en 193 clics; optimizando por pago, Meta no tiene de qué aprender.

- [x] Nueva opción de la ficha `ADD_TO_CART` (la web lo envía al generar la caricatura).
- [x] `reoptimizeMeta` + `POST /api/campanas/:id/reoptimizar`: conjunto nuevo en la
      misma campaña con la optimización de la ficha y el presupuesto restante,
      anuncios copiados, conjunto anterior en pausa. La sincronización sigue
      sumando el gasto de los anuncios antiguos (`extras.metaOldAdIds`).
- [ ] Falta botón en la ficha (hoy se llama por API) y que el remarketing cambie también.
- Verificación: tipos y 51 tests; aplicado a Caricaturea y comprobado en Meta.

## Limitar ubicaciones en conjuntos ya publicados (11 nov)

Por qué: el remarketing de Caricaturea se creó antes de limitar a Facebook+Instagram y
«cambiar público» no sirve (reescribe la segmentación y borraría el público de visitantes).

- [x] `meta.placementsOnly` / `limitAdSetPlacements`: lee la segmentación del conjunto y
      solo cambia las ubicaciones (quita Audience Network y Messenger), conservando público.
- [x] `limitMetaPlacements` + `POST /api/campanas/:id/ubicaciones` (conjunto principal y remarketing).
- [x] Test: conserva `custom_audiences`/`excluded_custom_audiences` y deja solo facebook+instagram.
- Verificar: aplicado a Caricaturea, leer `targeting` del remarketing en la Graph API.

## Google Ads: 401 en la sincronización y en la ficha (11 nov)

Síntoma: «Google Ads (401): invalid authentication credentials» en la lista de cuentas y en
12 sincronizaciones: AdEngine no ve gasto ni clics de Google. El token SÍ se renueva (si no,
el error sería «Refresh: …»), así que Google rechaza un token válido.

Hipótesis (no comprobadas: la base de datos no responde desde local):
1. Al conectar se desmarcó el permiso de Google Ads (Google permite desmarcar casillas).
2. Hay más de una conexión: reconectar actualiza la del email, pero `accessToken` usa la
   CREADA más reciente, que no cambia al reconectar.

- [x] `missingAdsScope`: si Google no concede `adwords`, la conexión no se guarda y se avisa.
- [x] Al reconectar se renueva `createdAt`: la última conectada pasa a ser la que se usa.
- [x] Test de `missingAdsScope` (53/53).
- Pendiente (María): reconectar Google Ads marcando todas las casillas y comprobar que la
  ficha lista las cuentas y la sincronización deja de dar 401.

## Variantes de anuncio con otros textos (11 nov)

Por qué: (1) Bebés subió de 49 € a 63,20 € el 6-nov y sus anuncios siguen diciendo
«Desde 49 €»; en Meta el texto no se edita. (2) El desglose por edad dice que quien más
responde tiene más de 55 años: hacen falta anuncios que hablen a abuelos, y de Navidad.

- [x] `variantTexts` (pura, con test) + `addMetaAdVariant`: misma imagen o vídeo, otros
      textos; opcionalmente pausa el original. También crea el gemelo de remarketing.
- [x] `POST /api/campanas/:id/variante {adId, headline?, message?, description?, link?, pauseBase?}`.
- Verificar: variantes creadas en Bebés y Caricaturea visibles en Meta con el texto nuevo.

## Lectura manual de una campaña (12-nov-2026)
- [x] Ruta `POST /api/campanas/:id/sincronizar`: llama a `syncCampaign`, igual que la tarea programada. Motivo: la lectura de las 06:00 falló con 401 de Google y no había forma de repetirla sin esperar a las 16:00.
- Verificación: `npx tsc --noEmit` y llamada en producción a las dos campañas de Google.

## Consulta de solo lectura a Google Ads (12-nov-2026)
- [x] Ruta `POST /api/google/consulta {cid, query}`: solo acepta `SELECT` (usa `googleAds:search`, que no puede escribir). Motivo: en el anuncio de Bebés salía un teléfono que no ha puesto AdEngine y había que ver qué recursos tiene la cuenta.
- Verificación: `npx tsc --noEmit` y consulta en producción de los recursos de llamada.

## Teléfono ajeno en los anuncios de Google (12-nov-2026)
- [x] La cuenta 8420690739 tenía dos recursos de llamada a nivel de cuenta con un número de Brasil, creados el 2-nov a las 15:21 desde la web de Google Ads (primer cambio de la cuenta). Salían en las tres campañas.
- [x] `removeAccountCallAssets(cid)` + ruta `POST /api/google/quitar-telefono {cid}`: desvincula de la cuenta los recursos CALL.
- Verificación: tras llamarla, `customer_asset` con `field_type = 'CALL'` no devuelve ninguno activo.

## Palabras negativas directas (12-nov-2026)
- [x] Ruta `POST /api/campanas/:id/negativas {texts: string[]}`: añade negativas de frase a una campaña de Google ya creada y lo anota en la actividad. Motivo: los términos de búsqueda reales (cestas, constelaciones, detalles de bautizo, regalos de cumpleaños genéricos) gastaban sin intención de compra y solo se podían añadir negativas al crear la campaña.
- Verificación: `npx tsc --noEmit`, llamada en producción y consulta de `campaign_criterion` negativos.

## Ajustes tras el seguimiento del 13-nov-2026 (aprobado por María, hecho el 13-nov)

Por qué: los anuncios de Meta traen clics baratos (0,13-0,21 €) pero casi nadie paga. En
Clarity se ve a la gente generar su diseño, mirarlo y marcharse. María decide: dar mucho más
protagonismo al archivo para imprimir (9,90 € en Caricaturea, 19,90 € en Bebés y, nuevo, en
Cuadros con Alma), poner el botón de pedir en la vista ampliada, dejar menos anuncios y
limpiar Google. Descartado: email obligatorio, simplificar el configurador de Bebés y subir
el ticket de Bebés.

Suposiciones (corregir si no es así):
- «9. ponlo por 19,9» = descarga digital de Cuadros con Alma a 19,90 €.
- Los textos de «bombo» solo prometen lo que el archivo cumple: antes de escribir «alta
  resolución» o un tamaño máximo se mide el archivo real de cada web.
- Los textos del archivo NO dicen que imprimirlo por tu cuenta sale barato: resta valor a
  la lámina impresa y al lienzo (María, 13-nov).
- Cambios de campañas, siempre desde AdEngine. Nada de esto toca el código de AdEngine.

### A. Caricaturea (repo `caricaturas`, `app/static/producto.html`)
- [x] A1. Medir el archivo digital que se entrega (píxeles) y fijar hasta qué tamaño se
      puede imprimir bien. → verificar: dato anotado aquí; es la base de los textos.
- [x] A2. Vista ampliada de la caricatura con botón fijo «Pedir · precio» y «Cerrar» (hoy
      es una imagen a pantalla completa sin salida). → verificar: en móvil, desde la vista
      ampliada se llega a Stripe en un toque; tocar fuera sigue cerrando.
- [x] A3. Bajo las dos visualizaciones, bloque destacado «Archivo de calidad para imprimir
      · 9,90 €» con su botón de compra directa, encima del desplegable de formatos.
      → verificar: el botón abre Stripe con 9,90 € y se registra `begin_checkout`.
- [x] A4. Arriba, en «Tipo y tamaño»: «Solo archivo (sin impresión)» pasa a «Archivo de
      calidad para imprimir» con 3 ventajas cortas. → verificar: se ve en móvil sin empujar
      el botón de subir foto fuera de la primera pantalla.

### B. Regalo para Bebés (repo `poster-nacimiento`)
- [x] B1. Medir el archivo digital (ya se genera con `PRINT_PX_MM`) y anotar resolución.
- [x] B2. En el paso «Formato», «Archivo digital» pasa a «Archivo en alta calidad para
      imprimir · 19,90 €» con sus ventajas, incluida la que ya existe en `upgrade.py`: si
      luego la quieres impresa, se descuenta lo pagado. → verificar: se ve al entrar con
      `?material=digital` (adonde llevan los anuncios) y el precio del carrito no cambia.
- [x] B3. (AdEngine, sin código) Dejar 3 anuncios activos y pausar los otros 5.
      Propuesta: las dos variantes del 12-nov con el precio correcto y «El regalo de los
      abuelos esta Navidad». → verificar: 3 activos en el panel.
- [x] B4. (AdEngine, sin código) Ficha: Meta optimiza por «Añadir al carrito» y aplicar a
      la campaña. → verificar: el conjunto en Meta muestra ese objetivo.
- [ ] B5. (AdEngine, opcional) Variante de anuncio que diga «desde 19,90 €».

### C. Cuadros con Alma (repo `cuadrosconalma`, `fe/`)
- [x] C1. Precio y opción «Archivo para imprimir · 19,90 €» en la página de producto, junto
      a lienzo y lámina. → verificar: test de `price_eur("digital", …)` y se ve en móvil.
- [x] C2. Carrito y Stripe sin dirección de envío cuando todo es digital; no se manda nada
      a Gelato. → verificar: test del pedido solo digital.
- [x] C3. Tras el pago, email con el enlace de descarga, válido solo para ese pedido
      pagado. → verificar: test: pedido sin pagar o id ajeno devuelve 403/404.
- [x] C4. Bloque de «bombo» del archivo en la página de producto (mismas ventajas, con la
      resolución medida). → verificar: visual en móvil.
- [ ] C5. (AdEngine, sin código) Reactivar Meta a 5 €/día con tope de 40-50 € y optimizar
      por «Añadir al carrito». Solo con OK expreso de María tras ver C1-C4 en producción.
- A revisar aparte (no se toca sin pedirlo): `/api/print/{slug}/{size}/{frame}.jpg` es la
  dirección que lee Gelato; si es pública, el archivo de imprenta ya se puede bajar gratis.

### D. Google (AdEngine, sin código)
- [x] D1. Caricaturea: pausar las palabras genéricas de regalo que quedan activas
      (aniversario, 40/50 cumpleaños, boda) y dejar caricatura/retrato de foto y mascota.
- [x] D2. Bebés: pausar «regalo recién nacido», «regalo nacimiento», bautizo y «mamá
      primeriza»; dejar lámina/cuadro/póster de nacimiento y mapa de estrellas.
      → verificar ambas: consulta `keyword_view` con solo las de producto activas.

Orden propuesto: A (es donde hay más tráfico) → B → D → C (lo más largo). Cada bloque se
publica y se comprueba antes de empezar el siguiente.

### Review (13-nov)
- Caricaturea (commit 081af71), Bebés (3440645) y Cuadros con Alma (feffebf) publicados y comprobados en producción.
- Medido: Caricaturea entrega 1152x1536 px → «hasta 20x30 cm»; Bebés, 150 ppp al tamaño de la lámina → «a tamaño real»;
  Cuadros con Alma, original de 1536x1024 → «hasta 20x30 cm».
- B3: activos en Bebés el vídeo «🖤 Diseña tu lámina…» (variante del 12-nov, el único con clic a compra), «La lámina
  de nacimiento a tamaño real» (12-nov) y «El regalo de los abuelos esta Navidad». B4: Meta optimiza por ADD_TO_CART.
- D: 58 palabras genéricas pausadas desde AdEngine. Quedan activas en Google 10 de Caricaturea («regalo 40 cumpleaños
  original», «regalo personalizado jefe»…) que AdEngine no tiene registradas: no se tocan por fuera.
- Pendiente: B5 (variante «desde 19,90 €»), C5 (reactivar Cuadros con Alma, con OK de María) y una compra de prueba
  del archivo de Cuadros con Alma para ver el email y la descarga.
- Aprendizaje: zsh no parte una variable con espacios en un for; usar arrays.

## Preparar EE. UU. + Puerto Rico, México y Chile (13-nov-2026, María: «déjalo todo preparado»)

Sin lanzar anuncios ni gastar. Lo que queda listo:
- [x] AdEngine: el campo País admite varios («US,PR»); Meta y Google segmentan por todos. En EE. UU. Meta
      solo enseña los anuncios a quien usa Facebook/Instagram en español (idiomas pedidos a Meta, no fijados).
      Google: añadido Puerto Rico (2630). Tests 56/56 (`markets.test.ts`). Commit e281a06.
- [x] Las tres webs: `adaptive_pricing` en Stripe Checkout → el cliente ve el precio en su moneda (USD, MXN,
      CLP…) y nosotros cobramos en euros; Stripe suma un 2-4 % al cambio, que paga el cliente.
      Puerto Rico añadido a los envíos. Verificado: Stripe crea el pago con el cambio (Cuadros físico y
      digital, Bebés). NO verificado: la moneda que ve un cliente de fuera (la cuenta de Stripe de estas webs
      no está en el conector) ni el pago de Caricaturea (necesita una caricatura generada).
- México y Chile: solo archivo digital (Gelato no produce allí; Chile no está en los envíos).

Pendiente de decisión de María:
- Impuestos: vender digital a México obliga a registrarse allí (IVA, representante legal). Opción:
  Managed Payments de Stripe (Stripe vende por ti y gestiona impuestos en México, EE. UU. y España, NO Chile;
  el cliente ve «Sold through Link»; comisión extra; solo para pedidos solo digitales). Confirmar con gestor.
- Ventas por país en AdEngine: cada web avisa de sus ventas a una sola ficha; una ficha aparte para EE. UU.
  no vería sus ventas. Habría que repartir las ventas por el país del pago.
- Textos de las webs para visitantes de fuera (precio en euros en la ficha, «Envío gratis a Península»,
  fechas de entrega de España).
- Gelato a Puerto Rico sin comprobar con un pedido real.

### México con Managed Payments (13-nov, María: «actívalo solo para México»)
- [x] Las tres webs: si la visita llega desde México (cabecera `cf-ipcountry` de Cloudflare) y el pedido es solo
      digital, el pago se crea con `managed_payments` de Stripe y el código fiscal `txcd_10505001` (obra digital
      descargada): Stripe es el vendedor y declara el IVA mexicano. Tarjetas regalo de Bebés y pedidos con impreso:
      pago normal. Si Stripe rechaza Managed Payments, se cobra con el pago normal para no perder la venta.
- Verificado: los mismos parámetros crean un pago con Managed Payments en el sandbox de Bebés; tests en las tres
  webs (`tests/test_mexico.py`). Commits f76ea0d (Caricaturea), e58cd56 (Bebés), 1fe917b (Cuadros).
- NO verificado: un pago real desde México (no se puede simular el país a través de Cloudflare), ni que la cuenta
  live de Caricaturea/Cuadros tenga Managed Payments activado (si no, cae al pago normal y lo registra en el log).
- Al cliente mexicano: «Sold through Link», recibo de Stripe además del nuestro, y el IVA de México (16 %); sin
  comprobar si Stripe lo suma al precio o lo descuenta de lo que cobramos.

## 401 de Google en la sincronización automática (14-nov-2026, revisión programada)
- Causa: `/api/cron/sync` es una ruta GET y Next.js 14 guarda por defecto en su caché permanente (Data Cache) los
  `fetch` de esas rutas, también los POST. La petición del token (`oauth2.googleapis.com/token`, mismo cuerpo
  siempre) devolvía el token guardado, caducado a la hora → `Google Ads (401)` en cada lectura de las 06:00 y las
  16:00 (12-nov 16:56, 13-nov 06:54 y 16:56, 14-nov 06:54). Las rutas POST (lectura manual, consultas) no usan esa
  caché: por eso funcionaban y reconectar no lo arreglaba.
- [x] `fetchCache = "force-no-store"` en `/api/cron/sync` (cubre también las lecturas de Meta y los cambios que hace
  la tarea) y `cache: "no-store"` en la petición del token (`src/lib/google/auth.ts`).
- Verificación: test nuevo en `googleAuth.test.ts` (57/57), `npx tsc --noEmit`. Pendiente: que la lectura de las
  16:00 UTC del 14-nov no deje «error sync» en la actividad.
- Aprendizaje: en Next 14, `dynamic = "force-dynamic"` no impide la caché de `fetch` en una ruta solo GET.

## Webs por país: México/Chile solo para imprimir, EE. UU. sin «Península» (16-nov-2026, María: «adelante ya, hazlo»)
Por qué: abrir anuncios en EE. UU. + Puerto Rico, México y Chile. Chile sale ya sin registro fiscal (María: «esperamos
a tener volumen»); ventas por país en AdEngine no hacen falta; Gelato a Puerto Rico se da por bueno.
Cómo: el país llega en la cabecera `cf-ipcountry` de Cloudflare. MX/CL → solo la versión para imprimir, ya elegida;
US/PR → «Envío gratis a EE. UU.»; resto → como ahora. Al pagar, un pedido impreso desde MX/CL se rechaza con un aviso.
- [x] Bebés (poster-nacimiento): `bp/market.py`; en MX/CL solo «Lámina para imprimir» en la de nacimiento y aviso en las demás. Tests 29/29 (`tests/test_paises.py`). Commit e01c1f5.
- [x] Caricaturea (caricaturas): `app/market.py`; en MX/CL la ficha solo ofrece la descarga. Tests 14/14. Commit e50e5b0 (rebasado sobre 60a86d1, que llegó a la vez).
- [x] Cuadros con Alma (cuadrosconalma): `fe/market.py`; en MX/CL se ocultan marco, tamaño y carrito, precio 19,90 €. Tests 12/12. Commit 52ab835.
- [x] Publicado en las tres (Render). Producción desde España: igual que antes y con el código nuevo
      (Cuadros `if (false)`, Caricaturea `MARKET = "es"`, Bebés con lámina/lienzo y digiBox visibles).
      NO verificado en producción la vista de México/EE. UU.: Cloudflare pone el país real y no se puede simular.
- Pendiente de María: campaña de México. No cambiar el país de la ficha actual (reoptimizar o «Aplicar público»
  pasarían la campaña de España a México); ficha aparte «Regalo para Bebés · México» con país MX.

## Bebés en ES, US, MX, CL y PR (16-nov-2026, María: «todo en la campaña actual», 10 €/día, «Google mantenemos Bebés y ampliamos»)
- [x] Ficha de Bebés: país `ES,US,MX,CL,PR`. Meta: público aplicado a la campaña actual (idioma español, que en Meta vale
      para todos los países del conjunto) y 10 €/día con el mismo tope de 150 €. Google de Caricaturea en pausa.
- [x] Meta no devolvía los idiomas «Spanish» (responde en el idioma de la cuenta): `locale=en_US` y se acepta «Español»
      (`isSpanishLocale`, test). Commit 592e503.
- [x] Google: `POST /api/campanas/:id/publico` también vale para campañas de Google: deja exactamente los países de la ficha
      (`setCampaignCountries`, `locationChanges` con test). El idioma (español) no cambia.
- Pendiente: textos de los anuncios de Google que dicen «Entrega en toda España».

## Láminas para imprimir a 300 ppp (17-nov)

- [x] Bebés: la lámina para imprimir sale a 300 ppp a tamaño real (PNG con paleta, ~125 MB de memoria). Probado con el pedido real de Leo: 5906 × 8268 px. Commit 3b76c0e.
- [x] Caricaturea: ampliación con IA (Real-ESRGAN en Replicate) al pagar; A4 a 300 ppp. Commit 1101aa8. Inactiva hasta poner la clave.
- [x] Cuadros: ampliación con IA una vez por cuadro, A4 a 300 ppp. Commit 023d60d. Inactiva hasta poner la clave.
- [x] María puso `REPLICATE_API_TOKEN` en Render (Caricaturea y Cuadros) y saldo. Probado con Replicate: Cuadros 3508×2339 y Caricaturea 3130×3508 a 300 ppp, ~20 s.
- [x] Textos cambiados a «300 ppp en A4» (Caricaturea 8591755, Cuadros 0bf2b3a). Falta ver la primera compra real.
- [ ] Cuadros: la obra original (`fe/<slug>/art.jpg`) es pública en Supabase; se puede descargar sin pagar.

## Meta: conjuntos por país dentro de la misma campaña, con textos en su moneda (19-nov-2026, María)

Por qué: el conjunto de Bebés se enseña en ES, US, PR, MX y CL con el mismo texto («63,20 € · Envío gratis», «Desde 19,90 €»).
Un mexicano ve euros y «envío gratis» (a México no enviamos impresas) y al entrar ve $399 MXN. María: misma cuenta y misma
campaña, sin campañas separadas por país.

Diseño (sin migración de base de datos salvo un campo):
- Una campaña de Meta = conjunto principal + (opcional) remarketing + conjuntos de mercado. Los mercados se guardan en
  `Campaign.extras.markets = [{key, countries, adSetId, share}]`; el principal se queda con los países que no estén en ningún mercado.
- `Ad.market` (nuevo, opcional): a qué conjunto pertenece el anuncio (vacío = principal). Así las reglas de pausa y las
  métricas por anuncio siguen funcionando igual.
- El presupuesto total se reparte entre conjuntos por `share` (como ya se hace con el remarketing).

TODOs:
- [x] 1. `lib/meta`: crear conjunto de mercado copiando la segmentación del principal con otros países, y quitar esos países
      del principal → verificar: test de la segmentación resultante (función pura).
- [x] 2. Motor: `addMarket(campaignId, {key, countries, share})` + reparto de presupuesto (incluido `/presupuesto`) → verificar: test del reparto.
- [x] 3. Anuncios por mercado: duplicar las portadas activas del principal en el conjunto nuevo con el texto propio del mercado
      (mensaje, titular, descripción) → verificar: test de que se crean con su texto y `market`.
- [x] 4. API + ficha de AdEngine: botón «Separar países» con países, reparto y textos → verificar: test de la ruta + prueba en la web.
- [x] 5. Aplicarlo en Bebés (tras OK de los textos) y comprobar en Meta los conjuntos, países, presupuestos y anuncios.

Aplicado en Bebés el 19-nov (OK de María). Commit 8cf26b6, tests 62/62.
Resultado en Meta (lo que queda por gastar): España 28,72 € + remarketing 17,02 € · México y Chile 32,01 € · EE. UU. 13,72 €.
Límites: las portadas nuevas solo van al principal; reoptimizar no toca los conjuntos de mercado.
Propuesta para Bebés:
- España (principal): como ahora. ~50 % del presupuesto.
- EE. UU. + Puerto Rico: «Lámina de nacimiento a tamaño real · Desde $22.90 USD · Envío gratis a EE. UU.». ~15 %.
- México + Chile: sin precio en el texto (México va en pesos mexicanos y Chile en chilenos):
  «Tu lámina de nacimiento para imprimir · Te llega al momento por email · Pagas en tu moneda». ~35 %.

## Regla de pausa automática: no pausar los mejores anuncios cuando aún no hay pagos (20-nov-2026, propuesta)

Por qué: la regla 2 de `syncMetaCampaign` (src/lib/engine.ts) pausa un anuncio cuando gasta 1 CAC de validación sin
«conversiones», y en Meta «conversión» = pago iniciado (`CONV` en src/lib/meta/ads.ts). En Caricaturea nadie llega al pago,
así que el 20-nov pausó la image 2, la que más carritos daba (10 carritos con 20 clics). Al final pausaría todos.

Propuesta: si la campaña entera aún no tiene pagos iniciados, la regla compara por carritos (AddToCart, el evento por el
que ya optimizan los conjuntos) en vez de pausar a ciegas: solo pausa el anuncio que gasta 1 CAC de validación sin carritos.

TODOs:
- [x] 1. `lib/meta/ads.ts`: leer también los carritos por anuncio y día (`addToCarts`), sin migración si cabe en el JSON de
      métricas; si no, un campo nuevo en `DailyMetric` → verificar: test de `metaRow` con carritos.
- [x] 2. `metaAdsToPause`: con 0 pagos iniciados en toda la campaña, usar carritos como señal → verificar: test (image 2 de
      Caricaturea no se pausa; un anuncio con 8 € y 0 carritos sí).
- [ ] 3. Desplegar y comprobar en el siguiente sync que no pausa nada indebido.

Hecho (20-nov, OK de María): campo nuevo `DailyMetric.addToCarts` (lo añade `prisma db push` al desplegar), carritos leídos
de Meta y regla con carritos mientras la campaña no tenga ningún pago iniciado. Tests 67/67.

## Presupuesto con grupos de países: descontar lo gastado por conjuntos antiguos (20-nov-2026, propuesta)

Por qué: `setBudget` reparte el tope entre los conjuntos activos (principal, remarketing y países) con `splitBudget`, que solo
resta lo gastado por esos conjuntos. En Bebés, el «conjunto 1» (en pausa) gastó 38,19 € que no se descuentan: Meta cree que
quedan 83 € cuando bajo el tope de 150 € quedan ~45 €. Resultado: Meta gasta ~13,8 €/día en vez de 5 y AdEngine corta antes.

TODOs:
- [x] 1. `setBudget`: repartir `totalCap − gasto de la campaña fuera de esos conjuntos` (gasto total de AdEngine menos lo
      gastado por los conjuntos que se reparten) → verificar: test puro con el caso de Bebés (150 de tope, 105 gastados, 38 en
      un conjunto antiguo → lo que queda entre los activos suma ~45 €).
- [ ] 2. Desplegar y aplicar en Bebés 5 €/día con tope 150 desde AdEngine → verificar en Meta que lo que queda suma ~45 € y
      acaba en ~9 días.

## Presupuesto de un solo conjunto de Meta (20-nov-2026, María: «sube España»)

Por qué: al pedir 5 €/día, Meta rechazó el mínimo por conjunto a mitad y España quedó con 13,75 € hasta el 30-nov (~1,4 €/día).
AdEngine solo cambia el presupuesto de la campaña entera; hace falta poder fijar «lo que le queda» a un conjunto y su fecha de fin.

TODOs:
- [x] 1. `setSetBudget(campaignId, conjunto, queda, fin)` en el motor (+ función pura que calcula el total = gastado + queda y
      valida fin futuro y queda > 0) y ruta `POST /api/campanas/[id]/conjunto` → verificar: test de la función pura.
- [x] 2. Desplegar y subir España a 26,80 € hasta el 26-nov 10:59 (como estaba) → verificar en Meta.

## Google: cambiar los textos de un anuncio publicado (23-nov-2026, María: «no me gusta mariano… cámbialo»)

Por qué: el anuncio del grupo «Virgen María» de Cuadros dice «Arte mariano moderno» / «Cuadros marianos con alma» y AdEngine
no tiene forma de cambiar textos de un anuncio de Google ya creado (en Google, a diferencia de Meta, se pueden editar).

TODOs:
- [x] 1. `checkRsaTexts` (función pura): 3-15 titulares de ≤30, 2-4 descripciones de ≤90, sin repetidos → verificar: test.
- [x] 2. `ads.updateResponsiveSearchAd` + `updateGoogleAdTexts` en el motor + ruta `POST /api/anuncios/[id]/textos` → verificar: tests y build.
- [x] 3. Desplegar y cambiar en Cuadros «Arte mariano moderno» → «Cuadros modernos de la Virgen», «Cuadros marianos con alma» →
      «Cuadros de la Virgen con alma» y la 1.ª descripción → «Cuadros de la Virgen María hechos con devoción. Un recordatorio
      diario en tu pared.» → verificar: AdEngine y Google con los textos nuevos.

## Presupuesto de un conjunto sube el tope de la campaña (30-nov-2026, María: «Sí, añádelo»)

Por qué: Meta Bebés está STOPPED con 152,30 € gastados y tope 150 €. Si se fija dinero a España y se activa, la regla 1 del
cron la vuelve a parar. Subir el tope con `setBudget` reactivaría también México/Chile, EE. UU. y remarketing.

TODOs:
- [x] 1. `capAfterSet(tope, gastado, queda)` (pura: tope = máx(tope, gastado + queda)) y usarla en `setSetBudget` para guardar
      el tope nuevo en AdEngine → verificar: test de la función pura y build.
- [x] 2. Desplegar, dar a España 35 € hasta el 7-dic 23:59 y activar la campaña → verificar en Meta (España activa con 35 € por
      gastar; resto de conjuntos con fin 26-nov) y en AdEngine (ENABLED, tope ≥ 187,30).

### Review
- Hecho: España con 35 € por gastar hasta el 7-dic 23:59 (Meta: lifetime 98,74 €, quedan 35 €, «IN_PROCESS»), campaña ACTIVE,
  tope en AdEngine 150 → 187,30 €. Remarketing, México/Chile y EE. UU. siguen con fin 26-nov: Meta los marca ACTIVE pero no
  pueden gastar.
- Aprendizaje: fijar dinero a un conjunto sin tocar el tope dejaba la campaña a merced de la regla 1 del cron.

## Un solo criterio: optimizar por señales de interés, sin preguntar cada día (3-dic-2026, propuesta — pendiente de OK)

**Objetivo (María):** no tener que preguntar cada día; optimizar con la calidad de las visitas (Clarity, Analytics) y los pasos previos a la compra, porque con tan pocas ventas las compras no son de fiar. Que el email y el panel digan lo mismo.

**Problema hoy:** dos criterios. AdEngine (`metaRotation.ts`, regla 2 y 3 de `syncMetaCampaign`) juzga por compras y pagos iniciados de Meta. La revisión de la mañana (tarea programada) juzga por Clarity y GA4, que AdEngine no ve. El 3-dic uno decía pausar la imagen 11 y el otro reactivarla. Además la venta del 2-dic sale distinta en Meta (imagen 3), AdEngine («organic») y GA4 (nada).

**Suposiciones (corrígeme):**
- AdEngine puede pausar y reactivar solo anuncios sueltos. Países, conjuntos, campañas y presupuesto siguen siendo propuestas que apruebas tú.
- Las compras vuelven a mandar cuando un anuncio tenga muestra suficiente (propongo 5 ventas); hasta entonces mandan las señales.
- Orden de las señales, el mismo que usa hoy el email: pago iniciado > carrito > visita larga (>2 min con clics o varias páginas) > visita que se queda.

### Fase 0 · Medición fiable (sin esto las reglas deciden con datos malos)
- [x] 0.1 Diagnosticar por qué GA4 no registró purchase ni begin_checkout el 2-dic en regaloparabebes.com → verificar: causa reproducida con una compra de prueba.
- [x] 0.2 Diagnosticar por qué AdEngine marcó «organic» la venta que Meta atribuye a la imagen 3 (¿la web no manda `fbc` a `/api/ventas`?) → verificar: llamada de prueba con `test:true` devuelve canal «meta».
- **Causa (3-dic, comprobada en Stripe):** la compradora llegó el 1-dic desde un anuncio de Meta, aceptó cookies e inició el pago (pedido RB261201FB88DC, con `fbc` y `fbp`), pero no pagó. El 2-dic pagó desde el enlace del correo de recuperación (-10 %). `/recuperar` crea el pago nuevo con las cookies del navegador donde se abre el correo, que no tiene ninguna: el pago RB2612029607AA va sin `fbc`/`fbp` → AdEngine «organic». Ese enlace salta directo a Stripe (no hay begin_checkout) y en ese navegador no hay cookies aceptadas (no hay purchase en GA4). Meta acierta porque AdEngine le manda el email. No es un fallo de GA4: es el camino del correo de recuperación (y también `/imprimir`).
- [ ] 0.3 Web de Bebés: guardar `gclid`/`fbc`/`fbp` en el pedido y reutilizarlos en `/recuperar` e `/imprimir` cuando el navegador no los trae → verificar: test en `tests/test_recovery.py` (pedido con fbc, recuperación sin cookies → el pago nuevo lleva el fbc).
  - Hecho el 4-dic en poster-nacimiento (commit 440fc55, subido a main; 60/60 tests): sin tocar la base de datos, `/recuperar` e `/imprimir` leen el anuncio del primer pago en Stripe (`shop.order_clicks`). Falta confirmar el despliegue: esa web se publica desde otra cuenta de Render y el push no siempre lo dispara. Se marca [x] cuando una venta recuperada llegue a AdEngine con canal «meta» o se confirme el deploy.
- [ ] 0.4 (opcional) GA4: enviar la compra desde el servidor cuando el pedido original tenía cookies aceptadas (hace falta guardar el id de cliente de GA4 y una clave de API de GA4 que crea María) → verificar: la compra de prueba aparece en GA4.
- **Alcance (María, 4-dic):** solo Regalo para Bebés tiene campañas activas; las fases 1-3 se hacen y se prueban con Bebés.
- **Límite a tener en cuenta en la Fase 1:** Clarity, GA4 y el píxel solo ven a quien acepta cookies.

### Fase 1 · Las señales entran en AdEngine
- [x] 1.1 Prueba corta: ¿las API de Clarity y de GA4 dan por anuncio (utm_content) visitas largas, carrito y pago? → verificar: reproducen el 2-dic (imagen 11 = 4 visitas largas, imagen 3 = 0). Si no llegan a ese detalle, alternativa: ampliar el script `adengine.js` que ya está en las webs para medirlo nosotros.
  - Resultado parcial (4-dic):
    - Comprobado: los anuncios no llevan etiquetas nuestras, pero Meta añade sola a cada visita `utm_content` = id del anuncio, `utm_term` = id del conjunto y `utm_campaign` = id de la campaña (visto en las URL de entrada de Clarity). Clarity y GA4 pueden separar por anuncio sin tocar los anuncios.
    - GA4: la API tiene la dimensión «contenido manual del anuncio de la sesión» con sesiones, sesiones con interacción, tiempo de interacción y eventos (add_to_cart, begin_checkout). Para que AdEngine la lea hay que añadir el permiso de lectura de Analytics a su conexión de Google (`src/lib/google/auth.ts` solo pide Ads) y que María vuelva a autorizar. Los números del 2-dic NO están reproducidos todavía (Supermetrics caducado; el informe estándar de GA4 no ofrece esa dimensión).
    - Clarity: la API de exportación necesita un token que crea María (Configuración → Exportación de datos); da solo los últimos 3 días, 10 consultas al día y datos agregados. Sin token no se puede comprobar si llega al detalle por anuncio.
    - Cerrada el 4-dic: María reconectó Google y activó la API de datos de Analytics. GA4 por anuncio coincide con Clarity (2-dic: imagen 11 = 10 visitas, 150 s de media; imagen 3 = 6 visitas, 5 s).
    - Propuesta: GA4 como fuente automática (carrito, pago, tiempo e interacción por anuncio); Clarity se añade después si su API da visitas largas por anuncio.
- [x] 1.2 Guardar las señales por anuncio y día en la sincronización → hecho el 4-dic (4dd0480): `Business.ga4PropertyId` (puesto en Bebés), columnas `ga*` en `DailyMetric`, `ga4AdSignals` en la sincronización de Meta; test `ga4Signals.test.ts`; comprobado en producción con el resumen.
- [ ] 1.3 Enseñarlas en el panel junto a cada anuncio (visitas largas, carrito, pago, coste por señal) → verificar: se ven en Bebés.

### Fase 2 · Una sola regla
- [ ] 2.1 Función pura que decide por señales (pausar / mantener / reactivar) → verificar: tests, incluido el caso del 2-dic (no propone pausar la imagen 11).
- [ ] 2.2 Las reglas 2 y 3 de Meta usan esa función mientras no haya muestra de ventas → verificar: tests antes y después.
- [ ] 2.3 AdEngine pausa y reactiva anuncios sueltos solo cuando está claro (≥2 días, ≥5 € gastados, diferencia grande, nunca el último del conjunto, máx. 5 al día) y lo apunta en el historial; el resto queda como propuesta → verificar: tests de los límites.

### Fase 3 · El email sale del panel
- [x] 3.1 Resumen diario en AdEngine (`/api/resumen`) → hecho el 4-dic (6a85127, d98f64a): por anuncio activo según Meta, ayer y 7 días: gasto, visitas, interacción, carritos, pagos, coste por resultado; ventas, lo hecho y propuestas. Tests `summary.test.ts`.
- [x] 3.2 Tarea de la mañana reescrita el 4-dic: envía el texto de `/api/resumen` tal cual, decide con 7 días, sin decisiones de martes a domingo; decisiones de María solo los lunes → verificar con el correo del 5-dic.

### Fase 4 · Security Gate antes de desplegar cada fase (npm audit, gitleaks, eslint; auth de las rutas nuevas).

### Cambio de forma de trabajar (María, 4-dic): cero trabajo diario
- El correo diario es informativo; las decisiones de María (presupuesto, países, creatividades) van solo los lunes. Se decide con 7 días, no con un día.
- Pendiente que ha salido hoy:
  - [ ] El estado de los anuncios en AdEngine no se entera de lo que se cambia directamente en Meta (el resumen ya lee Meta; las reglas y el panel, no) → sincronizar el estado en `syncMetaCampaign`.
  - [ ] Hay campañas de Google «ENABLED» en AdEngine que están en pausa en Google (Cuadros, Formación, RankCoworker): lo mismo para Google.
  - [ ] 1.3 y Fase 2 siguen pendientes: señales en el panel y regla única con datos de 7 días.
