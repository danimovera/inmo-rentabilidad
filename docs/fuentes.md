# Fuentes y simplificaciones (fiscal consultado el 2026-12-19; datos de zona el 2026-12-20)

## Normas verificadas en el BOE

| Concepto | Norma | Versión consultada |
|---|---|---|
| ITP Aragón: 8 % hasta 400.000 €, 8,5 % / 9 % / 9,5 % / 10 % por tramos | DLeg 1/2005 Aragón, art. 121-1 | Consolidado BOE, actualización publicada el 07/07/2025. https://www.boe.es/buscar/act.php?id=BOA-d-2005-90006 |
| Bonificaciones ITP (12,5 % por colectivo hasta 100.000 €; 50 % familia numerosa) | arts. 121-4 y 121-5 | Ídem |
| AJD Aragón 1,5 %; 2 % con renuncia a la exención de IVA | arts. 122-1 y 122-2 | Ídem |
| Bonificaciones AJD (30 % por colectivo; 60 % familia numerosa) | arts. 122-10 y 122-3 | Ídem |
| Reducción del rendimiento del alquiler de vivienda | LIRPF art. 23.2, redacción del RDL 29/2026 | Consolidado BOE, actualización publicada el 25/11/2026. https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764 |
| Escala del ahorro 19 / 21 / 23 / 27 / 30 % | LIRPF arts. 66 y 76 | Ídem |

El RDL 29/2026 (BOE del 07/10/2026) fue convalidado el 12/11/2026. Según su régimen transitorio, el nuevo sistema de reducciones se aplica a los contratos firmados desde el 01/12/2026. Fuente secundaria: Legal 500, https://www.legal500.com/intelligence/spain/tax/real-decreto-ley-29-2026-de-6-de-octubre-medidas-tributarias-en-materia-de-vivienda

IVA 10 % / 4 % / 21 % (Ley 37/1992, arts. 90 y 91): tipos estatales estables, sin cotejar artículo por artículo en esta revisión.

## Simplificaciones conocidas

- El IRPF se calcula con un tipo marginal fijo (30 % por defecto) y no con tu declaración completa.
- Un rendimiento negativo del alquiler no compensa otras rentas, y el exceso de intereses y conservación no se arrastra a los 4 años siguientes.
- La reducción del IRPF del primer contrato se aplica a todos los años. No se modelan la prórroga tácita (80 %) ni los contratos anteriores al 01/12/2026.
- Si no se sabe si la renta queda por debajo del índice de referencia, se aplica la reducción mínima (50 %).
- Notaría y registro son estimaciones con porcentaje, mínimo y máximo, no el arancel real.
- La hipoteca se calcula sobre el precio, sin comisiones ni seguros vinculados. Por ley, el AJD y la notaría de la hipoteca los paga el banco.
- La reforma no aumenta el valor de venta futuro.
- La plusvalía municipal es un importe que introduces tú (0 por defecto).
- La base de amortización del IRPF es el coste por la parte de construcción, más la reforma. No compara con el valor catastral.
- Bonificaciones de familia numerosa: se aplican si las marcas, sin comprobar los requisitos de renta y superficie.
- Solo hay tablas de Aragón. Para cualquier otra comunidad el motor da error en lugar de inventar un tipo.

## Fase 3: datos oficiales de zona (consultado el 2026-12-20)

| Dato | Fuente | Notas |
|---|---|---|
| Dirección a coordenadas | Nominatim (OpenStreetMap), https://nominatim.openstreetmap.org | Política de uso: máximo 1 petición por segundo y sin búsquedas automáticas. La app solo llama al pulsar el botón y, si no hay resultados, repite una vez sin «Calle» tras 1,1 s. OSM no tiene todas las calles: comprueba el municipio del resultado. |
| Parcelas cercanas | Catastro, `OVCCoordenadas.asmx/Consulta_RCCOOR_Distancia` | `Consulta_RCCOOR` sin distancia falla (error 16) en el centro de muchos edificios. |
| Datos del inmueble | Catastro, `COVCCallejero.svc/json/Consulta_DNPRC` | Datos no protegidos: uso, superficie construida (con parte de zonas comunes), año, clase de suelo y superficie de parcela. |
| Alquiler de referencia | SERPAVI 2011-2024 (MIVAU), fichero `2026-03_09_bd_SERPAVI_2011-2024 - DEFINITIVO WEB_v2.xlsx`, https://cdn.mivau.gob.es/portal-web-mivau/vivienda/serpavi/ | Columnas `ALQM2_LV_{M,25,75}_{VC,VU}_24` (mediana y cuartiles €/m² al mes, vivienda colectiva o unifamiliar) y número de testigos. Son rentas declaradas en el IRPF de contratos vigentes en 2024, incluidos los antiguos: quedan por debajo del precio de anuncio actual. |
| Secciones censales | INE, `SECC_CE_20210101_INE_WM.zip` (contornos 2021) | Simplificadas para que pesen 1,5 MB. La API OGC del INE no admite CORS y no se puede usar desde el navegador. |
| Valor tasado | MIVAU, `Datos_MIVAU/CSV/VDP006_01.csv` | Solo provincial (Zaragoza 1944,3 €/m² en 2026T2). No hay serie municipal publicada en abierto. |
| Zonas tensionadas | MIVAU, consultar-zonas-de-mercado-residencial-tensionado | A 2026-12-20 no figura ningún municipio de Aragón. |
| Inundabilidad | IDEE, WMS INSPIRE `riesgos-naturales/inundaciones`, capas `NZ.Flood.FluvialT10/T100/T500` | GetFeatureInfo da el calado en m. Valores especiales: -3 = estudiado y seco; 999 y 3,4·10³⁸ = sin dato (fuera del tramo estudiado). El servicio falla a ratos (503): dos reintentos por capa. El WMS antiguo `wms.mapama.gob.es/sig/Agua/ZI_*` está roto. |

### Simplificaciones de la fase 3

- Las láminas están anidadas (T10 dentro de T100 dentro de T500): si una capa menos frecuente sale seca, las más frecuentes se dan por secas aunque no respondan.
- Se consulta un único punto (el de la dirección), no el contorno de la parcela.
- Fuera de las ARPSI no hay cartografía: no descarta riesgo en barrancos o arroyos sin estudiar.
- Sección censal con menos de 20 contratos: se usa el dato del municipio.
- Los polígonos son del seccionado de 2021 y los datos de SERPAVI 2024. Las 874 secciones con dato cruzan al 100 % por código, pero si alguna sección se redibujó después de 2021 el punto podría caer en el polígono antiguo. En ese caso basta con cambiar el dato por el del municipio.
- Solo se buscan direcciones de Aragón. Fuera de Aragón no hay datos locales y la app no afirma nada sobre zona tensionada.

## Fase 4: explicación con IA (consultado el 2026-12-20)

| Proveedor | API | Notas |
|---|---|---|
| Google Gemini | `generativelanguage.googleapis.com/v1beta`, `models` y `models/{m}:generateContent?key=` | Admite CORS. La clave va en la URL (así lo documenta Google), por lo que puede quedar en el historial de red del navegador. |
| Anthropic | `api.anthropic.com/v1/models` y `/v1/messages` | Admite CORS con la cabecera `anthropic-dangerous-direct-browser-access: true`. |
| OpenAI | `api.openai.com/v1/models` y `/v1/chat/completions` | Admite CORS. |

La lista de modelos se pide al proveedor con tu clave, y se descartan los que no son de texto (imagen, audio, embeddings y similares). No hay nombres de modelo fijos en el código.

### Simplificaciones de la fase 4

- El validador extrae los números de la respuesta (formato español: 1.234,56; 3,5 %; también miles con espacio, 163 750) con su signo, y los compara con los del informe, los de tu pregunta y 12 (meses). Los dígitos tras una letra y los números de lista o de título no cuentan. Un dato negativo se acepta sin signo («pierdes 143 €»), pero uno positivo no se acepta en negativo. Las cantidades con letra («dos mil», «un millón») se rechazan porque no se pueden comprobar.
- Los enteros pequeños (1, 2, 3, 5, 10, 20, 30...) casi siempre están en el informe, así que un recuento inventado puede pasar.
- Los errores pasajeros del proveedor (500, 502, 503, 504, 529) y de red se reintentan una vez a los 2 s; cada petición tiene un límite de 60 s. El código de sección censal se quita de la fuente antes de enviarla.
- «1.500» se lee como 1500, igual que en el informe. Una cifra que coincide por casualidad con otra del informe pasa la comprobación aunque esté mal aplicada.
- Comprueba números, no razonamientos: una conclusión equivocada con cifras correctas no se detecta.
- Sin internet solo queda la explicación automática.

## Fase 5: historial, comparador y PDF

No usa fuentes externas. Simplificaciones:

- El comparador usa el resumen guardado, no recalcula. Para comparar con las tablas fiscales actuales, abre cada análisis y vuelve a guardarlo.
- La TIR solo se destaca si todos los análisis tienen el mismo horizonte.
- El PDF lo genera el navegador al imprimir: el aspecto depende de Chrome y del tamaño de papel elegido.
