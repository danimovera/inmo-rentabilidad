// Traduce los valores del formulario (texto) a la entrada del motor. Puro y testeable.
// Los campos vacíos no se envían: el motor usa sus valores por defecto y lo avisa.

/** "150.000", "150000", "1.234,5", "3,5" -> número; vacío o inválido -> null. */
export function numero(txt) {
  if (txt == null) return null;
  let s = String(txt).trim().replace(/\s|€|%/g, '');
  if (s === '') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
const pct = (txt) => { const n = numero(txt); return n == null ? null : n / 100; };
const bool = (v) => v === true || v === 'on' || v === 'true';

function poner(obj, ruta, valor) {
  if (valor == null) return;
  const partes = ruta.split('.');
  let o = obj;
  for (const p of partes.slice(0, -1)) o = o[p] ??= {};
  o[partes.at(-1)] = valor;
}

// [campo del formulario, ruta en la entrada, conversor]
export const CAMPOS = [
  ['precio', 'precio', numero],
  ['m2Construidos', 'm2Construidos', numero],
  ['m2Utiles', 'm2Utiles', numero],
  ['m2Parcela', 'm2Parcela', numero],
  ['valorReferencia', 'valorReferencia', numero],
  ['anio', 'anio', numero],
  ['habitaciones', 'habitaciones', numero],
  ['planta', 'planta', numero],
  ['zonaVentaM2', 'zona.precioM2Venta', numero],
  ['zonaAlquilerM2', 'zona.alquilerM2Mes', numero],
  ['alquilerMensual', 'alquiler.mensual', numero],
  ['mesesVacios', 'alquiler.mesesVacios', numero],
  ['reformaImporte', 'reforma.importe', numero],
  ['notaria', 'gastosCompra.notaria', numero],
  ['registro', 'gastosCompra.registro', numero],
  ['gestoria', 'gastosCompra.gestoria', numero],
  ['ibi', 'gastos.ibi', numero],
  ['comunidadMes', 'gastos.comunidadMes', numero],
  ['seguroHogar', 'gastos.seguroHogar', numero],
  ['seguroImpagoPct', 'gastos.seguroImpagoPct', pct],
  ['mantenimientoPct', 'gastos.mantenimientoPct', pct],
  ['gestionPct', 'gastos.gestionPct', pct],
  ['tipoMarginal', 'fiscalidad.tipoMarginal', pct],
  ['pctConstruccion', 'fiscalidad.pctConstruccion', pct],
  ['entradaPct', 'hipoteca.entradaPct', pct],
  ['interes', 'hipoteca.tipo', pct],
  ['plazoAnios', 'hipoteca.plazoAnios', numero],
  ['revalorizacion', 'horizonte.revalorizacion', pct],
  ['plusvaliaMunicipal', 'horizonte.plusvaliaMunicipal', numero],
  ['netaObjetivo', 'objetivos.rentabilidadNetaObjetivo', pct],
  ['netaMinima', 'objetivos.rentabilidadNetaMinima', pct],
];

/**
 * datos: objeto plano {campo: string|boolean} (por ejemplo, de FormData) y
 * comparables: [{precio: string, m2: string}].
 */
export function formularioAEntrada(datos, comparables = []) {
  const e = {
    tipo: datos.tipo || 'vivienda',
    operacion: datos.operacion || 'segunda_mano',
    ccaa: 'aragon',
  };
  if (datos.estado) e.estado = datos.estado;
  if (datos.certificado) e.certificadoEnergetico = datos.certificado;
  if (datos.ubicacion) e.ubicacion = String(datos.ubicacion).trim();
  if (datos.zonaFuente) poner(e, 'zona.fuente', String(datos.zonaFuente).trim());
  if (datos.refCatastral) e.refCatastral = String(datos.refCatastral).trim().toUpperCase();
  e.ascensor = bool(datos.ascensor);
  for (const [campo, ruta, conv] of CAMPOS) poner(e, ruta, conv(datos[campo]));

  // Reducción IRPF: 'si' | 'no' | '' (no sé)
  const red = { modo: 'primer_alquiler', rentaBajoIndice: datos.rentaBajoIndice === 'si' ? true : datos.rentaBajoIndice === 'no' ? false : null };
  if (bool(datos.zonaTensionada)) red.zonaTensionada = true;
  if (bool(datos.inquilinoJoven)) red.inquilinoJoven = true;
  if (bool(datos.rehabilitada)) red.rehabilitada = true;
  poner(e, 'fiscalidad.reduccion', red);

  poner(e, 'hipoteca.usar', bool(datos.usarHipoteca));
  e.riesgos = {
    zonaTensionada: bool(datos.zonaTensionada),
    okupado: bool(datos.okupado),
    inundable: bool(datos.inundable),
    ruido: bool(datos.ruido),
    sueloClase: datos.sueloClase || null,
  };
  e.comparables = comparables
    .map((c) => ({ precio: numero(c.precio), m2: numero(c.m2) }))
    .filter((c) => c.precio > 0 && c.m2 > 0);
  return e;
}
