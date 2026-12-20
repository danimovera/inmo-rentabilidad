# inmo-rentabilidad

Análisis de rentabilidad inmobiliaria en España, para uso personal. Es una estimación, no una tasación ni asesoramiento fiscal.

## Estado

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Motor de cálculo con tests | Hecho (2026-12-19) |
| 2 | PWA para Android con datos de zona manuales | Hecho (2026-12-20) |
| 3 | Datos oficiales por dirección (Catastro, SERPAVI, MIVAU, SNCZI, Nominatim) | Hecho (2026-12-20) |
| 4 | Explicación del informe, opcionalmente con IA (sin generar cifras) | Hecho (2026-12-20) |
| 5 | Historial, comparador y PDF | Hecho (2026-12-20) |

## Estructura

```
data/fiscal-es.json   Tablas fiscales editables con fuente y fecha (Aragón verificado)
src/finanzas.mjs      Cuota francesa, cuadro anual, VAN, TIR, bisección, mediana
src/fiscal.mjs        ITP/IVA/AJD, reducción IRPF del alquiler, IRPF anual, ganancia al vender
src/engine.mjs        analizar(): valoración, costes, alquiler, métricas, escenarios, sensibilidad, riesgos
src/form.mjs          Formulario (texto con formato español) -> entrada del motor
src/informe.mjs       Informe HTML de 5 bloques y gráfico SVG de sensibilidad
src/geo.mjs           Fase 3: URLs y parsers de Nominatim, Catastro e inundación; sección censal; propuestas
src/geo-ui.mjs        Fase 3: HTML del asistente de búsqueda (dirección, finca, inmueble, propuestas)
src/explicacion.mjs  Fase 4: hechos del informe, explicación automática, validador de cifras, Markdown seguro
src/ia.mjs           Fase 4: proveedores (Gemini, Claude, OpenAI), prompt y llamada con comprobación de cifras
src/explicacion-ui.mjs Fase 4: bloque 6 del informe (explicación y configuración de la IA)
src/historial.mjs    Fase 5: entradas del historial, resumen, copia de seguridad y comparador
src/historial-ui.mjs Fase 5: HTML del historial, del comparador y de la barra del informe
data/zona-aragon.json      SERPAVI 2024 por municipio y sección, valor tasado provincial, zonas tensionadas
data/secciones-aragon.json Polígonos simplificados de las secciones censales de Aragón con dato
scripts/construir-zona.py  Regenera los dos ficheros anteriores a partir de las descargas oficiales
index.html, app.mjs, styles.css   Interfaz móvil (los datos se guardan solo en el navegador del móvil)
manifest.webmanifest, sw.js, icons/   Instalación como app y uso sin conexión
serve.mjs             Servidor local de pruebas
tests/                bun test (casos calculados a mano)
docs/fuentes.md       Normas consultadas y simplificaciones
```

## Uso

```js
import { analizar } from './src/engine.mjs';
const fiscal = JSON.parse(await (await fetch('./data/fiscal-es.json')).text());
const informe = analizar({
  precio: 150000, m2Construidos: 80, tipo: 'vivienda', operacion: 'segunda_mano',
  alquiler: { mensual: 750 }, gastos: { ibi: 400, comunidadMes: 50 },
  hipoteca: { usar: true }, comparables: [{ precio: 168000, m2: 80 }],
}, fiscal);
```

Todo lo que no se indica toma el valor de `DEFAULTS` en `src/engine.mjs`. Cada estimación genera una entrada en `informe.avisos`.

## Datos oficiales (fase 3)

En el bloque Ubicación, «Buscar datos oficiales de esta dirección» guía en cuatro pasos: dirección, finca del Catastro, vivienda o local, y propuestas. Cada propuesta indica su fuente y solo se copia al formulario si la dejas marcada; los campos rellenados así se ven resaltados y muestran la fuente al pasar el dedo.

- Catastro: m² construidos (incluye zonas comunes), año, uso, referencia catastral y, en rústica, superficie de parcela.
- SERPAVI 2024: alquiler mediano en €/m² de la sección censal si tiene al menos 20 contratos; si no, el del municipio. Son rentas declaradas en el IRPF, más bajas que los anuncios.
- Valor tasado medio: solo existe por provincia, así que no se marca por defecto. Mejor usa comparables.
- Zona tensionada: relación oficial del MIVAU (Aragón no tiene ninguna declarada a 2026-12-20).
- Inundabilidad: láminas T10, T100 y T500 del SNCZI. Fuera de los tramos estudiados se indica «sin cartografía».
- El valor de referencia del Catastro no se puede consultar sin certificado; sigue siendo un campo manual.

Privacidad: la dirección que buscas se envía a OpenStreetMap (Nominatim), al Catastro y al servicio de inundaciones del Estado (IDEE). El resto de datos no sale del móvil, salvo las cifras del informe si usas la IA (fase 4).

Para actualizar SERPAVI, valor tasado o zonas tensionadas, descarga los ficheros indicados en `docs/fuentes.md`, ejecuta `python scripts/construir-zona.py SERPAVI.xlsx SECC_CE_20210101_INE_WM.zip VDP006_01.csv` (necesita `openpyxl`, `pyshp` y `shapely`) y sube la `VERSION` de `sw.js`. La lista de zonas tensionadas está dentro del script y toma como fecha de consulta el día en que lo ejecutas: revisa antes la relación del MIVAU.

## Explicación (fase 4)

El informe termina con un bloque 6, «Explicación», que funciona sin internet y sin IA: resume la conclusión, el precio, qué ofrecer, el dinero, el escenario pesimista y qué comprobar, usando solo cifras del propio informe.

La IA es opcional y sirve para explicarlo con otras palabras o para hacer preguntas («¿qué pasa si me piden 10.000 € menos?» no lo recalcula: cambia el precio y vuelve a analizar).

- Cada uno usa su propia clave: Google Gemini (tiene nivel gratuito, https://aistudio.google.com/apikey), Anthropic Claude (https://console.anthropic.com/settings/keys) u OpenAI (https://platform.openai.com/api-keys). Pega la clave, pulsa «Cargar modelos», elige uno y «Guardar».
- La clave se guarda solo en el navegador del móvil, aparte del formulario: «Limpiar» no la borra; «Olvidar clave» sí. Cualquiera con acceso al móvil desbloqueado podría verla, así que pon un límite de gasto en la cuenta del proveedor.
- Al modelo se le envían las cifras y supuestos del informe. Nunca la dirección ni la referencia catastral.
- La IA no calcula: se le dan los números y debe copiarlos tal cual. La app comprueba cada cifra de la respuesta contra el informe; si aparece alguna nueva, se lo pide otra vez y, si vuelve a pasar, descarta la respuesta y muestra qué cifras no cuadraban.
- Las opiniones y el razonamiento sí son del modelo y pueden equivocarse. La comprobación es de números, no de argumentos.

## Historial, comparador y PDF (fase 5)

- **Guardar:** encima del informe, «Guardar en el historial». Se guarda el formulario completo (para volver a abrirlo) y un resumen de las cifras de ese día. Si el análisis viene del historial, el botón pasa a «Actualizar» y aparece «Guardar como nuevo».
- **Historial:** botón arriba a la derecha. «Abrir» carga el formulario y lo recalcula con las tablas fiscales actuales; también se puede renombrar y borrar. Caben 60 análisis; al guardar el 61 se descarta el más antiguo.
- **Comparar:** marca de 2 a 4 y pulsa «Comparar seleccionados». Se ponen en verde los mejores valores de las filas donde tiene sentido comparar: rentabilidades, cash flow, TIR, capital propio, riesgos y precio frente a su referencia. Precio, alquiler y €/m² no se destacan, porque más alto o más bajo no es mejor por sí mismo. Las cifras son las de cuando se guardó cada análisis; si las tablas fiscales cambiaron entre medias, se avisa.
- **PDF:** «PDF / Imprimir» en el informe o en el comparador abre el diálogo de impresión; en Android, elige «Guardar como PDF». Salen los seis bloques, con los desplegables abiertos y sin botones ni la configuración de la IA. Si la app instalada no abre el diálogo, abre la misma URL en Chrome y usa Menú > Compartir > Imprimir.
- **Copia de seguridad:** el historial vive solo en el navegador del móvil y se pierde si borras los datos de Chrome o desinstalas la app. En el historial, «Copia de seguridad» exporta un `.json` (incluye las direcciones) e importa uno, mezclando por análisis.
- «Limpiar» borra el formulario, no el historial ni la clave de la IA.

## Probar en el PC

```
bun serve.mjs        # http://localhost:5173
```

## Instalar en Android

Chrome solo instala la app y activa el modo sin conexión en HTTPS (o en `localhost`). Hay dos opciones:

1. **Publicarla en HTTPS** (recomendado), por ejemplo en GitHub Pages con una cuenta personal: sube la carpeta, abre la URL en Chrome del móvil y usa Menú > Añadir a pantalla de inicio. No incluye datos personales: lo que escribes queda en el móvil.
2. **Sin publicar, por USB**: activa la depuración USB en el móvil, conéctalo al PC, abre `chrome://inspect` en el Chrome del PC, añade el reenvío de puertos 5173 -> localhost:5173 y abre `http://localhost:5173` en el móvil. Así funciona e instala como si fuera local, mientras el PC esté conectado al arrancar por primera vez.

Por la wifi (`http://IP-del-PC:5173`) la app funciona en el navegador, pero no se instala ni funciona sin conexión.

Al publicar cambios, sube la `VERSION` de `sw.js` para que el móvil descargue la versión nueva.

## Tests

```
bun test
```

`node --test` no funciona en esta máquina porque `node` es un envoltorio de Bun.

## Definiciones

- Rentabilidad bruta: renta anual sin vacíos / precio.
- Rentabilidad neta: (ingresos con vacío - gastos operativos) / inversión total. Antes de IRPF y de hipoteca.
- Neta tras IRPF y años de amortización: sin hipoteca, para comparar inmuebles entre sí.
- Cash flow, cash-on-cash y ROI: con la hipoteca, si está activada. El ROI suma el principal amortizado.
- TIR: sobre el capital propio, con venta al final del horizonte (revalorización, costes de venta, plusvalía municipal, IRPF de la ganancia y saldo pendiente de la hipoteca).
- Precio objetivo: el menor entre el valor central de la zona y el precio que da la rentabilidad neta objetivo (5 %). Precio máximo: el menor entre el valor alto del rango y el precio que da la rentabilidad mínima (4 %).
