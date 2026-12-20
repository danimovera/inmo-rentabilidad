// Fase 3: datos oficiales a partir de una dirección. Sin dependencias del navegador:
// las funciones de red reciben `fetch` como parámetro y los parsers son puros (testeables con respuestas guardadas).
//
// Servicios (todos con CORS abierto, comprobado el 2026-12-20):
//  - Nominatim (OpenStreetMap): dirección -> coordenadas. Máx. 1 petición por segundo; solo se llama al pulsar el botón.
//  - Catastro OVC: coordenadas -> parcelas cercanas; referencia catastral -> datos no protegidos (uso, m², año).
//  - IDEE / MITECO: peligrosidad por inundación fluvial de las ARPSI (T10, T100, T500).
//  - Datos locales: data/zona-aragon.json (SERPAVI, valor tasado, zonas tensionadas) y data/secciones-aragon.json.

export const URLS = {
  nominatim: 'https://nominatim.openstreetmap.org/search',
  cercanas: 'https://ovc.catastro.meh.es/ovcservweb/OVCSWLocalizacionRC/OVCCoordenadas.asmx/Consulta_RCCOOR_Distancia',
  dnprc: 'https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/COVCCallejero.svc/json/Consulta_DNPRC',
  inundacion: 'https://servicios.idee.es/wms-inspire/riesgos-naturales/inundaciones',
  sedeCatastro: 'https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCConCiud.aspx',
};
// Rectángulo de Aragón (lon mín, lat máx, lon máx, lat mín) para no devolver calles homónimas de otras comunidades.
export const VIEWBOX_ARAGON = '-2.18,42.93,0.78,39.84';
export const CAPAS_INUNDACION = [
  ['T10', 'NZ.Flood.FluvialT10', 'alta probabilidad (periodo de retorno de 10 años)'],
  ['T100', 'NZ.Flood.FluvialT100', 'probabilidad media (100 años)'],
  ['T500', 'NZ.Flood.FluvialT500', 'baja probabilidad (500 años)'],
];
// Por debajo de este número de alquileres en la sección censal se prefiere el dato del municipio.
export const MIN_TESTIGOS_SECCION = 20;

const q = (o) => new URLSearchParams(o).toString();

// ---------- Nominatim ----------
export function urlNominatim(texto) {
  return `${URLS.nominatim}?${q({ q: texto, format: 'jsonv2', addressdetails: 1, limit: 5, countrycodes: 'es', viewbox: VIEWBOX_ARAGON, bounded: 1, 'accept-language': 'es' })}`;
}

// El viewbox es un rectángulo que también abarca Lleida, Navarra, Soria o Castellón: se filtra por comunidad.
const esAragon = (a) => a['ISO3166-2-lvl4'] === 'ES-AR' || a.state === 'Aragón';
export const PROVINCIAS_ARAGON = /^(22|44|50)/;

export function parseNominatim(json) {
  if (!Array.isArray(json)) throw new Error('Respuesta de búsqueda de direcciones no válida.');
  return json.filter((r) => esAragon(r.address ?? {})).map((r) => {
    const a = r.address ?? {};
    return {
      etiqueta: r.display_name,
      lat: Number(r.lat),
      lon: Number(r.lon),
      municipio: a.city ?? a.town ?? a.village ?? a.municipality ?? null,
      cp: a.postcode ?? null,
      exacta: Boolean(a.house_number),
    };
  }).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon));
}

// ---------- Catastro ----------
/** Números del Catastro: "1.454" (miles con punto), "3,481000" (decimal con coma). */
export function numeroCatastro(txt) {
  if (txt == null || txt === '') return null;
  const n = Number(String(txt).trim().replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function urlCercanas(lat, lon) {
  return `${URLS.cercanas}?${q({ SRS: 'EPSG:4326', Coordenada_X: lon, Coordenada_Y: lat })}`;
}

const etiqueta = (xml, nombre) => {
  const m = xml.match(new RegExp(`<${nombre}>([\\s\\S]*?)</${nombre}>`));
  return m ? m[1].trim() : null;
};

/** XML de Consulta_RCCOOR_Distancia -> [{rc, direccion, distancia, ine}] ordenado por distancia. */
export function parseCercanas(xml) {
  if (typeof xml !== 'string' || !xml.includes('consulta_coordenadas')) throw new Error('Respuesta del Catastro no válida.');
  const err = etiqueta(xml, 'des');
  if (Number(etiqueta(xml, 'cuerr')) > 0) {
    if (/NO HAY REFERENCIA|NO EXISTE/i.test(err ?? '')) return [];
    throw new Error(`Catastro: ${err ?? 'error desconocido'}`);
  }
  const res = [];
  for (const m of xml.matchAll(/<pcd>([\s\S]*?)<\/pcd>/g)) {
    const b = m[1];
    const cp = etiqueta(b, 'cp'), cm = etiqueta(b, 'cm');
    res.push({
      rc: `${etiqueta(b, 'pc1') ?? ''}${etiqueta(b, 'pc2') ?? ''}`,
      direccion: etiqueta(b, 'ldt'),
      distancia: Number(etiqueta(b, 'dis')),
      ine: cp && cm ? `${cp.padStart(2, '0')}${cm.padStart(3, '0')}` : null,
    });
  }
  return res.filter((r) => r.rc.length === 14).sort((a, b) => a.distancia - b.distancia);
}

export function urlDNPRC(rc) {
  return `${URLS.dnprc}?${q({ RefCat: rc })}`;
}

const rcCompleta = (rc) => (rc ? `${rc.pc1}${rc.pc2}${rc.car ?? ''}${rc.cc1 ?? ''}${rc.cc2 ?? ''}` : null);
const ineDe = (dt) => (dt?.loine?.cp && dt?.loine?.cm ? `${String(dt.loine.cp).padStart(2, '0')}${String(dt.loine.cm).padStart(3, '0')}` : null);
const CLASE = { UR: 'urbano', RU: 'rustico' };

/**
 * JSON de Consulta_DNPRC.
 * - Parcela con varios inmuebles: {tipo:'lista', inmuebles:[{rc, planta, puerta, uso, m2, anio}]}
 * - Un inmueble: {tipo:'inmueble', inmueble:{rc, direccion, uso, clase, m2, anio, sueloM2, ine, construcciones}}
 */
export function parseDNPRC(json) {
  const r = json?.consulta_dnprcResult;
  if (!r) throw new Error('Respuesta del Catastro no válida.');
  if (r.control?.cuerr) {
    const des = [].concat(r.lerr ?? []).map((e) => e.des).join('; ');
    throw new Error(`Catastro: ${des || 'error desconocido'}`);
  }
  if (r.lrcdnp) {
    const lista = [].concat(r.lrcdnp.rcdnp ?? []);
    return {
      tipo: 'lista',
      inmuebles: lista.map((x) => {
        const li = x.dt?.locs?.lous?.lourb?.loint ?? {};
        return {
          rc: rcCompleta(x.rc),
          planta: li.pt ?? null,
          puerta: li.pu ?? null,
          escalera: li.es ?? null,
          uso: x.debi?.luso ?? null,
          m2: numeroCatastro(x.debi?.sfc),
          anio: numeroCatastro(x.debi?.ant),
          ine: ineDe(x.dt),
        };
      }),
    };
  }
  const bi = r.bico?.bi;
  if (!bi) throw new Error('El Catastro no devolvió datos del inmueble.');
  const construcciones = [].concat(r.bico.lcons ?? []).map((c) => ({
    uso: c.lcd ?? null,
    m2: numeroCatastro(c.dfcons?.stl),
    planta: c.dt?.lourb?.loint?.pt ?? null,
    puerta: c.dt?.lourb?.loint?.pu ?? null,
  }));
  return {
    tipo: 'inmueble',
    inmueble: {
      rc: rcCompleta(bi.idbi?.rc),
      direccion: bi.ldt ?? null,
      uso: bi.debi?.luso ?? null,
      clase: CLASE[bi.idbi?.cn] ?? null,
      m2: numeroCatastro(bi.debi?.sfc),
      anio: numeroCatastro(bi.debi?.ant),
      sueloM2: numeroCatastro(r.bico.finca?.dff?.ss),
      ine: ineDe(bi.dt),
      construcciones,
    },
  };
}

// ---------- Inundación (WMS GetFeatureInfo sobre un ráster de calados) ----------
export function urlInundacion(lat, lon, capa) {
  const d = 0.0005; // ventana de unos 100 m; se consulta el píxel central
  return `${URLS.inundacion}?${q({
    SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetFeatureInfo', LAYERS: capa, QUERY_LAYERS: capa, STYLES: '',
    CRS: 'EPSG:4326', BBOX: [lat - d, lon - d, lat + d, lon + d].map((v) => v.toFixed(6)).join(','),
    WIDTH: 101, HEIGHT: 101, I: 50, J: 50, INFO_FORMAT: 'application/json',
  })}`;
}

// Límite de calado verosímil. Valores del ráster comprobados el 2026-12-20:
//  -3 = estudiado y seco; 999 o 3.4e38 (máximo float32) = sin dato, el punto queda fuera de los tramos estudiados.
export const CALADO_MAX = 100;
export const SIN_DATO = 'sin-dato';

/**
 * Lee el píxel: calado en m si está dentro de la lámina, null si está estudiado y seco,
 * SIN_DATO si queda fuera del tramo estudiado y undefined si la respuesta no se entiende.
 */
export function parseInundacion(json) {
  const f = json?.features;
  if (!Array.isArray(f)) return undefined;
  if (f.length === 0) return null;
  const v = f[0]?.properties?.GRAY_INDEX;
  if (typeof v !== 'number' || Number.isNaN(v)) return undefined;
  if (v >= CALADO_MAX) return SIN_DATO;
  if (v > 0) return v;
  // Solo -3 (y 0) están comprobados como «seco»; otro negativo puede ser un «sin dato» distinto.
  return v === -3 || v === 0 ? null : undefined;
}

/**
 * Resume las capas: {nivel: 'T10'|'T100'|'T500'|null, calado, descripcion, capas, incompleto, sinEstudio}.
 * undefined = capa que no respondió. `incompleto` avisa de que no se puede afirmar que el punto esté fuera;
 * `sinEstudio` indica que ninguna capa tiene cartografía en ese punto.
 */
export function resumenInundacion(entrada) {
  // Las láminas están anidadas (T10 dentro de T100 dentro de T500): si una capa menos frecuente está
  // estudiada y seca, las más frecuentes también lo están aunque no hayan respondido.
  const capas = { ...entrada };
  const orden = CAPAS_INUNDACION.map(([n]) => n);
  orden.forEach((n, i) => {
    if (capas[n] === undefined && orden.slice(i + 1).some((m) => capas[m] === null)) capas[n] = null;
  });
  const incompleto = orden.some((n) => capas[n] === undefined);
  const sinEstudio = orden.every((n) => capas[n] === SIN_DATO);
  for (const [nivel, , desc] of CAPAS_INUNDACION) {
    if (typeof capas[nivel] === 'number') return { nivel, calado: capas[nivel], descripcion: desc, capas, incompleto, sinEstudio };
  }
  return { nivel: null, calado: null, descripcion: null, capas, incompleto, sinEstudio };
}

// ---------- Sección censal (punto en polígono, datos locales) ----------
function enAnillo(x, y, anillo) {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
function enPoligono(x, y, anillos) {
  return enAnillo(x, y, anillos[0]) && !anillos.slice(1).some((h) => enAnillo(x, y, h));
}
export function puntoEnGeometria(lon, lat, g) {
  if (g?.type === 'Polygon') return enPoligono(lon, lat, g.coordinates);
  if (g?.type === 'MultiPolygon') return g.coordinates.some((p) => enPoligono(lon, lat, p));
  return false;
}
const cajas = new WeakMap();
function caja(f) {
  let b = cajas.get(f);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    const recorrer = (c) => { if (typeof c[0] === 'number') { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); } else c.forEach(recorrer); };
    recorrer(f.geometry.coordinates);
    cajas.set(f, b);
  }
  return b;
}
/** Código de sección censal (10 cifras) que contiene el punto, o null. */
export function buscarSeccion(lon, lat, coleccion) {
  for (const f of coleccion?.features ?? []) {
    const [x0, y0, x1, y1] = caja(f);
    if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
    if (puntoEnGeometria(lon, lat, f.geometry)) return f.properties.c;
  }
  return null;
}

// ---------- Datos de zona ----------
const TIPOLOGIA = { vivienda: 'vc', casa: 'vu' };

/**
 * Busca alquiler SERPAVI (sección o municipio), valor tasado provincial y zona tensionada.
 * ine: código INE del municipio (5 cifras); cusec: sección censal o null; tipo: tipo del formulario.
 */
export function datosZona(zona, { ine, cusec, tipo }) {
  if (!zona?.municipios) throw new Error('Faltan los datos de zona.');
  // Los datos locales son solo de Aragón: fuera no se afirma nada (ni siquiera «no tensionada»).
  if (ine && !PROVINCIAS_ARAGON.test(ine)) return { fueraAragon: true, municipio: null, ine, cusec: null, alquiler: null, valorTasado: null, tensionada: null };
  const tip = TIPOLOGIA[tipo] ?? null;
  const muni = ine ? zona.municipios[ine] : null;
  let alquiler = null;
  if (tip) {
    const sec = cusec && cusec.startsWith(ine ?? '-') ? zona.secciones[cusec]?.[tip] : null;
    const mun = muni?.[tip];
    const usarSeccion = sec && (sec.n ?? 0) >= MIN_TESTIGOS_SECCION;
    const b = usarSeccion ? sec : mun ?? sec ?? null;
    if (b) {
      alquiler = {
        nivel: b === sec ? 'sección censal' : 'municipio',
        codigo: b === sec ? cusec : ine,
        nombre: muni?.nombre ?? null,
        tipologia: tip === 'vc' ? 'vivienda colectiva' : 'vivienda unifamiliar',
        pocosDatos: (b.n ?? 0) < MIN_TESTIGOS_SECCION,
        anio: zona.fuentes.alquiler.anioDatos,
        ...b,
      };
    }
  }
  const vt = ine ? zona.valorTasado?.[ine.slice(0, 2)] : null;
  const ultimo = vt?.serie?.at(-1);
  const haceUnAnio = vt?.serie?.length >= 5 ? vt.serie.at(-5) : null;
  const tz = zona.zonasTensionadas;
  return {
    municipio: muni?.nombre ?? null,
    ine,
    cusec,
    alquiler,
    valorTasado: ultimo ? { provincia: vt.nombre, periodo: ultimo.periodo, eurM2: ultimo.eurM2, variacionAnual: haceUnAnio ? ultimo.eurM2 / haceUnAnio.eurM2 - 1 : null } : null,
    tensionada: ine ? { valor: tz.municipios.includes(ine), consultado: tz.consultado, url: tz.url } : null,
  };
}

// ---------- Propuesta de campos para el formulario ----------
const fmt = (n, dec = 0) => n.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/**
 * Lista de cambios sugeridos: {campo, valor (texto o booleano), texto, fuente, marcar}.
 * `marcar` indica si la casilla de "aplicar" sale activada por defecto.
 */
export function propuestas({ inmueble = null, zona = null, inundacion = null, tipo = 'vivienda' } = {}) {
  const p = [];
  const consultado = zona?.tensionada?.consultado;
  if (inmueble) {
    const fuente = `Catastro, ref. ${inmueble.rc}`;
    if (tipo === 'terreno') {
      if (inmueble.sueloM2) p.push({ campo: 'm2Parcela', valor: String(inmueble.sueloM2), texto: `Superficie de parcela: ${fmt(inmueble.sueloM2)} m²`, fuente, marcar: true });
      if (inmueble.clase) p.push({ campo: 'sueloClase', valor: inmueble.clase, texto: `Clase catastral: ${inmueble.clase === 'urbano' ? 'urbano' : 'rústico'} (no es la clasificación urbanística; confírmala en el Ayuntamiento)`, fuente, marcar: true });
    } else if (inmueble.m2) {
      p.push({ campo: 'm2Construidos', valor: String(inmueble.m2), texto: `Superficie construida: ${fmt(inmueble.m2)} m² (incluye la parte de zonas comunes)`, fuente, marcar: true });
    }
    if (inmueble.anio && tipo !== 'terreno') p.push({ campo: 'anio', valor: String(inmueble.anio), texto: `Año de construcción: ${inmueble.anio}`, fuente, marcar: true });
    p.push({ campo: 'refCatastral', valor: inmueble.rc, texto: `Referencia catastral: ${inmueble.rc}`, fuente: 'Catastro', marcar: true });
  }
  const a = zona?.alquiler;
  if (a && tipo !== 'terreno') {
    const [p25, med, p75] = a.m2mes;
    p.push({
      campo: 'zonaAlquilerM2', valor: fmt(med, 2),
      texto: `Alquiler ${a.tipologia}, ${a.nivel}${a.nombre ? ` (${a.nombre})` : ''}: mediana ${fmt(med, 2)} €/m² al mes; la mitad entre ${fmt(p25, 2)} y ${fmt(p75, 2)}. ${fmt(a.n)} contratos de ${a.anio}${a.pocosDatos ? ', pocos datos' : ''}. Son rentas declaradas, suelen ir por debajo de los anuncios.`,
      fuente: `SERPAVI ${a.anio} (MIVAU), ${a.nivel} ${a.codigo}`, marcar: true,
    });
  }
  const vt = zona?.valorTasado;
  if (vt) {
    const vari = vt.variacionAnual != null ? `, ${vt.variacionAnual >= 0 ? '+' : ''}${fmt(vt.variacionAnual * 100, 1)} % en un año` : '';
    p.push({
      campo: 'zonaVentaM2', valor: fmt(Math.round(vt.eurM2)),
      texto: `Valor tasado medio de la provincia de ${vt.provincia}: ${fmt(Math.round(vt.eurM2))} €/m² (${vt.periodo}${vari}). Es una media provincial; mejor usa comparables de la zona.`,
      fuente: `MIVAU, valor tasado ${vt.periodo}`, marcar: false,
    });
  }
  if (zona?.tensionada) {
    p.push({
      campo: 'zonaTensionada', valor: zona.tensionada.valor,
      texto: zona.tensionada.valor ? 'El municipio está declarado zona tensionada.' : `El municipio no figura como zona tensionada en la relación del MIVAU (consultada el ${consultado}).`,
      fuente: 'MIVAU, zonas de mercado residencial tensionado', marcar: true,
    });
  }
  if (inundacion) {
    const dentro = inundacion.nivel != null;
    p.push({
      campo: 'inundable', valor: dentro,
      texto: dentro
        ? `Dentro de zona inundable de ${inundacion.descripcion}, calado estimado ${fmt(inundacion.calado, 1)} m.${inundacion.incompleto ? ' Alguna capa más frecuente no respondió: el riesgo podría ser mayor.' : ''}`
        : inundacion.incompleto
          ? 'Fuera de las capas que respondieron, pero alguna no se pudo consultar. Revisa el visor del SNCZI.'
          : inundacion.sinEstudio
            ? 'Sin cartografía de inundación en este punto: queda fuera de los tramos de río estudiados (ARPSI). No descarta riesgo en arroyos sin estudiar.'
            : 'Fuera de las zonas inundables cartografiadas (ARPSI). No descarta riesgo en arroyos sin estudiar.',
      fuente: 'MITECO / IDEE, peligrosidad por inundación fluvial', marcar: dentro ? inundacion.nivel !== 'T500' : !inundacion.incompleto && !inundacion.sinEstudio,
    });
  }
  return p;
}

// ---------- Llamadas de red (fetch inyectable) ----------
async function pedir(f, url, como, servicio) {
  let res;
  try {
    res = await f(url);
  } catch {
    throw new Error(`No se pudo conectar con ${servicio}. Comprueba la conexión.`);
  }
  if (!res.ok) throw new Error(`${servicio} respondió con error ${res.status}.`);
  if (como === 'texto') return res.text();
  try {
    return await res.json();
  } catch {
    throw new Error(`${servicio[0].toUpperCase()}${servicio.slice(1)} respondió con un formato no válido (posible mantenimiento). Prueba más tarde.`);
  }
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// OpenStreetMap suele guardar las calles sin el tipo de vía («Coso Alto», no «Calle Coso Alto»).
const TIPO_VIA = /^\s*(calle|c\/|cl\.?|c\.)\s+/i;
export const sinTipoVia = (texto) => texto.replace(TIPO_VIA, '');

/**
 * Busca la dirección; si no hay resultados y empieza por «Calle», repite una vez sin el prefijo.
 * La segunda petición espera `pausa` ms para respetar el límite de Nominatim (1 por segundo).
 */
export async function buscarDirecciones(texto, f = fetch, pausa = 1100) {
  const r = parseNominatim(await pedir(f, urlNominatim(texto), 'json', 'el buscador de direcciones'));
  const otro = sinTipoVia(texto);
  if (r.length || otro === texto) return r;
  await dormir(pausa);
  return parseNominatim(await pedir(f, urlNominatim(otro), 'json', 'el buscador de direcciones'));
}
export const parcelasCercanas = async (lat, lon, f = fetch) => parseCercanas(await pedir(f, urlCercanas(lat, lon), 'texto', 'el Catastro'));
export const consultarRC = async (rc, f = fetch) => parseDNPRC(await pedir(f, urlDNPRC(rc), 'json', 'el Catastro'));

/**
 * Consulta las tres capas por separado: si una falla, las demás siguen valiendo.
 * Devuelve null solo si no se pudo leer ninguna.
 */
export async function consultarInundacion(lat, lon, f = fetch, pausa = 700) {
  // El servicio del IDEE devuelve 503 o excepciones XML de forma intermitente: dos reintentos por capa.
  const capa = async (nombre) => {
    for (let intento = 0; ; intento++) {
      try {
        return parseInundacion(await pedir(f, urlInundacion(lat, lon, nombre), 'json', 'el servicio de inundación'));
      } catch (e) {
        if (intento >= 2) throw e;
        await dormir(pausa * (intento + 1));
      }
    }
  };
  const res = await Promise.allSettled(CAPAS_INUNDACION.map(([, nombre]) => capa(nombre)));
  const capas = Object.fromEntries(CAPAS_INUNDACION.map(([n], i) => [n, res[i].status === 'fulfilled' ? res[i].value : undefined]));
  if (Object.values(capas).every((v) => v === undefined)) return null;
  return resumenInundacion(capas);
}
