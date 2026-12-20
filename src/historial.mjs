// Fase 5: historial y comparador. Puro: no toca localStorage ni el DOM (app.mjs guarda y pinta).
// Cada entrada guarda el formulario tal cual (para reabrirlo y recalcular) y un resumen de los
// resultados tal como salieron ese día (para listar y comparar sin recalcular).

export const CLAVE_HISTORIAL = 'inmo-rentabilidad:historial:v1';
export const MAX_ENTRADAS = 60;
const FORMATO = 'inmo-rentabilidad/historial';

const TIPOS = { vivienda: 'Piso', casa: 'Casa', local: 'Local', terreno: 'Terreno', otro: 'Inmueble' };

/** Cifras clave de un resultado de analizar(), sin la dirección ni la referencia catastral. */
export function resumen(r, versionFiscal = null) {
  const e = r.entrada, v = r.valoracion, m = r.metricas;
  const anios = m ? Object.keys(m.tir) : [];
  const n = anios.length ? anios[anios.length - 1] : null;
  return {
    tipo: e.tipo,
    precio: e.precio,
    m2: e.m2 ?? null,
    precioM2: v.precioM2 ?? null,
    referenciaM2: v.referenciaM2 ?? null,
    veredicto: v.veredicto,
    objetivo: v.precios.objetivo,
    maximo: v.precios.maximoNegociacion,
    inversionTotal: r.compra.inversionTotal,
    alquilerMensual: r.alquiler?.mensual ?? null,
    bruta: m?.rentabilidadBruta ?? null,
    neta: m?.rentabilidadNeta ?? null,
    netaIRPF: m?.rentabilidadNetaDespuesImpuestos ?? null,
    cashflow: m?.cashflowMensual ?? null,
    capitalPropio: m?.capitalPropio ?? null,
    tir: n != null ? m.tir[n] : null,
    tirAnios: n != null ? Number(n) : null,
    netaPesimista: r.escenarios?.pesimista?.rentabilidadNeta ?? null,
    riesgosAltos: r.riesgos.filter((x) => x.nivel === 'alto').length,
    riesgosMedios: r.riesgos.filter((x) => x.nivel !== 'alto').length,
    versionFiscal,
  };
}

const nuevoId = (ahora) => `${ahora.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Nombre por defecto: la ubicación o, si no hay, tipo y precio. */
export function nombrePorDefecto(r) {
  const u = String(r.entrada.ubicacion ?? '').trim();
  if (u) return u.slice(0, 80);
  const p = r.entrada.precio ? `${Math.round(r.entrada.precio).toLocaleString('es-ES')} €` : '';
  return `${TIPOS[r.entrada.tipo] ?? 'Inmueble'} ${p}`.trim();
}

/** estado = {datos, comparables}: lo que guarda app.mjs del formulario. */
export function crearEntrada(estado, r, { ahora = new Date(), versionFiscal = null, nombre } = {}) {
  return { id: nuevoId(ahora), nombre: nombre ?? nombrePorDefecto(r), fecha: ahora.toISOString(), estado: clonar(estado), resumen: resumen(r, versionFiscal) };
}

/** Sustituye estado y resumen de una entrada existente (conserva id y nombre). */
export function actualizarEntrada(entrada, estado, r, { ahora = new Date(), versionFiscal = null } = {}) {
  return { ...entrada, fecha: ahora.toISOString(), estado: clonar(estado), resumen: resumen(r, versionFiscal) };
}

const clonar = (x) => JSON.parse(JSON.stringify(x ?? {}));

/** Pone la entrada la primera (o la sustituye si ya estaba) y recorta al máximo. */
export function guardarEn(lista, entrada, max = MAX_ENTRADAS) {
  return [entrada, ...lista.filter((x) => x.id !== entrada.id)].slice(0, max);
}
export const borrarDe = (lista, id) => lista.filter((x) => x.id !== id);
export function renombrarEn(lista, id, nombre) {
  const n = String(nombre ?? '').trim().slice(0, 80);
  return n ? lista.map((x) => (x.id === id ? { ...x, nombre: n } : x)) : lista;
}

/** Lee el historial guardado. Ignora lo que no tenga forma de entrada. */
export function leerHistorial(texto) {
  let j;
  try { j = JSON.parse(texto); } catch { return []; }
  return Array.isArray(j) ? j.map(sanear).filter(Boolean) : [];
}

// Validación estricta: el historial puede venir de una copia importada (un archivo cualquiera).
const NUMEROS = ['precio', 'm2', 'precioM2', 'referenciaM2', 'objetivo', 'maximo', 'inversionTotal', 'alquilerMensual', 'bruta', 'neta', 'netaIRPF', 'cashflow', 'capitalPropio', 'tir', 'netaPesimista'];
const ENTEROS = ['tirAnios', 'riesgosAltos', 'riesgosMedios'];
const VEREDICTOS = new Set(['ganga', 'justo', 'caro', 'sin_referencia']);
const esObjeto = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const cadena = (v, max) => (typeof v === 'string' ? v.slice(0, max) : Number.isFinite(v) ? String(v) : '');

/** Devuelve una copia limpia de la entrada o null si no vale. Solo deja pasar strings, booleanos y números finitos. */
export function sanear(x) {
  if (!esObjeto(x) || typeof x.id !== 'string' || !x.id || x.id.length > 40 || typeof x.nombre !== 'string') return null;
  const t = typeof x.fecha === 'string' ? Date.parse(x.fecha) : NaN;
  if (!Number.isFinite(t) || !esObjeto(x.estado) || !esObjeto(x.resumen) || !Number.isFinite(x.resumen.precio)) return null;
  const datos = {};
  if (esObjeto(x.estado.datos)) {
    for (const [k, v] of Object.entries(x.estado.datos).slice(0, 200)) {
      if (k === '__proto__' || k.length > 60) continue;
      if (typeof v === 'boolean') datos[k] = v; else if (typeof v === 'string') datos[k] = v.slice(0, 300);
    }
  }
  const comparables = (Array.isArray(x.estado.comparables) ? x.estado.comparables : [])
    .filter(esObjeto).slice(0, 30).map((c) => ({ precio: cadena(c.precio, 30), m2: cadena(c.m2, 30) }));
  const s = x.resumen, r = {};
  for (const k of NUMEROS) r[k] = Number.isFinite(s[k]) ? s[k] : null;
  for (const k of ENTEROS) r[k] = Number.isInteger(s[k]) && s[k] >= 0 ? s[k] : null;
  if (r.tirAnios == null) r.tir = null; // una TIR sin horizonte no se puede comparar
  r.tipo = typeof s.tipo === 'string' ? s.tipo.slice(0, 20) : null;
  r.veredicto = VEREDICTOS.has(s.veredicto) ? s.veredicto : 'sin_referencia';
  r.versionFiscal = typeof s.versionFiscal === 'string' ? s.versionFiscal.slice(0, 40) : null;
  return { id: x.id, nombre: x.nombre.trim().slice(0, 80) || 'Sin nombre', fecha: new Date(t).toISOString(), estado: { datos, comparables }, resumen: r };
}

// ---------- Copia de seguridad ----------
export function exportar(lista, ahora = new Date()) {
  return JSON.stringify({ formato: FORMATO, version: 1, exportado: ahora.toISOString(), entradas: lista }, null, 1);
}

/** Mezcla una copia con el historial actual. Las entradas con el mismo id se quedan con la fecha más reciente. */
export function importar(texto, lista, max = MAX_ENTRADAS) {
  let j;
  try { j = JSON.parse(texto); } catch { throw new Error('El archivo no es una copia del historial (no es JSON).'); }
  if (j?.formato !== FORMATO || !Array.isArray(j.entradas)) throw new Error('El archivo no es una copia del historial de esta app.');
  const validas = j.entradas.map(sanear).filter(Boolean);
  const porId = new Map(lista.map((x) => [x.id, x]));
  let añadidas = 0, actualizadas = 0;
  for (const x of validas) {
    const previa = porId.get(x.id);
    if (!previa) { porId.set(x.id, x); añadidas++; } else if (x.fecha > previa.fecha) { porId.set(x.id, x); actualizadas++; }
  }
  const todas = [...porId.values()].sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
  return { lista: todas.slice(0, max), añadidas, actualizadas, ignoradas: j.entradas.length - validas.length, recortadas: Math.max(0, todas.length - max) };
}

// ---------- Comparador ----------
/**
 * Filas del comparador. mejor: 'alto' | 'bajo' | null (sin destacar).
 * El precio por m² se compara con la referencia de cada uno (ratio), no entre sí: no tiene sentido comparar €/m² de zonas distintas.
 */
export const FILAS_COMPARADOR = [
  { clave: 'precio', etiqueta: 'Precio pedido', formato: 'eur', mejor: null },
  { clave: 'precioM2', etiqueta: 'Precio por m²', formato: 'eurm2', mejor: null },
  { clave: 'ratioRef', etiqueta: 'Frente a su referencia', formato: 'pctSigno', mejor: 'bajo' },
  { clave: 'veredicto', etiqueta: 'Veredicto', formato: 'veredicto', mejor: null },
  { clave: 'objetivo', etiqueta: 'Precio objetivo', formato: 'eur', mejor: null },
  { clave: 'rebajaObjetivo', etiqueta: 'Rebaja hasta el objetivo', formato: 'pct1', mejor: null },
  { clave: 'inversionTotal', etiqueta: 'Inversión total', formato: 'eur', mejor: null },
  { clave: 'capitalPropio', etiqueta: 'Capital propio', formato: 'eur', mejor: 'bajo' },
  { clave: 'alquilerMensual', etiqueta: 'Alquiler mensual', formato: 'eur', mejor: null },
  { clave: 'bruta', etiqueta: 'Rentabilidad bruta', formato: 'pct', mejor: 'alto' },
  { clave: 'neta', etiqueta: 'Rentabilidad neta', formato: 'pct', mejor: 'alto' },
  { clave: 'netaIRPF', etiqueta: 'Neta tras IRPF', formato: 'pct', mejor: 'alto' },
  { clave: 'netaPesimista', etiqueta: 'Neta pesimista', formato: 'pct', mejor: 'alto' },
  { clave: 'cashflow', etiqueta: 'Cash flow mensual', formato: 'eur', mejor: 'alto' },
  { clave: 'tir', etiqueta: 'TIR', formato: 'pct', mejor: 'alto' },
  { clave: 'riesgosAltos', etiqueta: 'Riesgos altos', formato: 'entero', mejor: 'bajo' },
  { clave: 'riesgosMedios', etiqueta: 'Riesgos medios', formato: 'entero', mejor: 'bajo' },
];

const ESCALA = { pct: 1e4, pct1: 1e3, pctSigno: 1e3, eur: 1, eurm2: 1, entero: 1 };

function valor(s, clave) {
  if (clave === 'ratioRef') return s.precioM2 > 0 && s.referenciaM2 > 0 ? s.precioM2 / s.referenciaM2 - 1 : null;
  if (clave === 'rebajaObjetivo') return s.precio > 0 && s.objetivo > 0 ? 1 - s.objetivo / s.precio : null;
  return s[clave] ?? null;
}

/**
 * entradas: 2 a 4 del historial. Devuelve {columnas, filas, avisos}.
 * En cada fila, `mejores` son los índices con el mejor valor (si hay al menos dos valores y no son todos iguales).
 */
export function comparar(entradas) {
  if (entradas.length < 2) throw new Error('Elige al menos dos análisis para comparar.');
  if (entradas.length > 4) throw new Error('Se comparan como mucho cuatro análisis a la vez.');
  const res = entradas.map((x) => x.resumen);
  const filas = [];
  for (const f of FILAS_COMPARADOR) {
    const valores = res.map((s) => valor(s, f.clave));
    if (valores.every((x) => x == null)) continue;
    let mejores = [];
    // Se compara lo que se ve: dos 5,04 % o dos 120 € son un empate aunque difieran en decimales ocultos.
    const escala = ESCALA[f.formato] ?? 1;
    const vistos = valores.map((x) => (Number.isFinite(x) ? Math.round(x * escala) : null));
    const nums = vistos.filter((x) => x != null);
    if (f.mejor && nums.length >= 2 && new Set(nums).size > 1) {
      const top = f.mejor === 'alto' ? Math.max(...nums) : Math.min(...nums);
      mejores = vistos.flatMap((x, k) => (x === top ? [k] : []));
    }
    if (f.clave === 'tir') {
      const anios = [...new Set(res.filter((s) => s.tir != null).map((s) => s.tirAnios))];
      filas.push({ ...f, etiqueta: anios.length === 1 ? `TIR ${anios[0]} años` : 'TIR (horizontes distintos)', valores, mejores: anios.length === 1 ? mejores : [] });
      continue;
    }
    filas.push({ ...f, valores, mejores });
  }
  const avisos = [];
  const versiones = new Set(res.map((s) => s.versionFiscal ?? '?'));
  if (versiones.size > 1) avisos.push('Algunos análisis se hicieron con otra versión de las tablas fiscales: ábrelos y vuelve a guardarlos para comparar con las mismas.');
  if (res.some((s) => s.neta == null)) avisos.push('Alguno no tiene alquiler: solo se comparan precio y costes.');
  if (new Set(res.map((s) => s.tipo)).size > 1) avisos.push('Comparas tipos de inmueble distintos: la rentabilidad sí es comparable; el precio por m², no.');
  return { columnas: entradas.map((x) => ({ id: x.id, nombre: x.nombre, fecha: x.fecha })), filas, avisos };
}
