// Fiscalidad española de compra, alquiler y venta. Funciones puras: reciben las tablas
// (data/fiscal-es.json) como parámetro para que sean editables y testeables.

/** Cuota de una escala progresiva por tramos [{hasta, tipo}], último tramo con hasta = null. */
export function escalaProgresiva(base, tramos) {
  if (!(base > 0)) return 0;
  let cuota = 0, desde = 0;
  for (const { hasta, tipo } of tramos) {
    const techo = hasta == null ? Infinity : hasta;
    if (base <= desde) break;
    cuota += (Math.min(base, techo) - desde) * tipo;
    desde = techo;
  }
  return cuota;
}

function tablaCcaa(fiscal, ccaa) {
  const t = fiscal.ccaa?.[ccaa];
  if (!t) throw new Error(`Sin tablas fiscales verificadas para la comunidad "${ccaa}". Añádelas en data/fiscal-es.json.`);
  return t;
}

function pctBonificacion(def, perfil, valor) {
  if (!def || !perfil?.viviendaHabitual) return 0;
  let pct = 0;
  if (valor <= def.limiteValor) {
    for (const c of def.colectivos) if (perfil[c]) pct += def.porColectivo;
  }
  if (perfil.familiaNumerosa) pct += def.familiaNumerosa;
  return Math.min(pct, 1);
}

/**
 * Impuestos de la compra.
 * operacion: 'segunda_mano' (ITP) | 'primera_entrega' (IVA + AJD) | 'renuncia_iva' (IVA + AJD incrementado)
 * tipo: 'vivienda' | 'casa' | 'terreno' | 'local' | 'otro'
 */
export function impuestosCompra({ precio, valorReferencia = 0, tipo, operacion, ccaa, perfil = {} }, fiscal) {
  const t = tablaCcaa(fiscal, ccaa);
  const iva = fiscal.estatal.iva;
  const conceptos = [];
  const avisos = [];
  const esVivienda = tipo === 'vivienda' || tipo === 'casa';

  if (operacion === 'segunda_mano') {
    const base = Math.max(precio, valorReferencia || 0);
    if (valorReferencia > precio) avisos.push(`El valor de referencia (${valorReferencia} €) supera el precio: el ITP se calcula sobre el valor de referencia.`);
    const integra = escalaProgresiva(base, t.itp.tramos);
    const bon = esVivienda ? pctBonificacion(t.itpBonificaciones, perfil, base) : 0;
    conceptos.push({ concepto: 'ITP', base, importe: integra * (1 - bon), cuotaIntegra: integra, bonificacion: bon, fuente: `${t.norma}, art. ${t.itp.articulo}` });
    if (bon > 0) avisos.push(`Bonificación de ITP del ${(bon * 100).toFixed(1)} % aplicada: comprueba que cumples los requisitos (arts. ${t.itpBonificaciones.articulo}).`);
  } else if (operacion === 'primera_entrega' || operacion === 'renuncia_iva') {
    let tipoIva = iva.general;
    if (esVivienda) tipoIva = perfil.vpoRegimenEspecial ? iva.viviendaVpoRegimenEspecial : iva.vivienda;
    conceptos.push({ concepto: 'IVA', base: precio, tipo: tipoIva, importe: precio * tipoIva, fuente: iva.fuente });
    const tipoAjd = operacion === 'renuncia_iva' ? t.ajd.renunciaExencionIva : t.ajd.general;
    const integra = precio * tipoAjd;
    const bon = esVivienda && operacion === 'primera_entrega' ? pctBonificacion(t.ajdBonificaciones, perfil, precio) : 0;
    conceptos.push({ concepto: 'AJD', base: precio, tipo: tipoAjd, importe: integra * (1 - bon), cuotaIntegra: integra, bonificacion: bon, fuente: `${t.norma}, art. ${t.ajd.articulo}` });
    if (operacion === 'renuncia_iva') avisos.push('Renuncia a la exención de IVA: solo posible si compras como empresario o profesional con derecho a deducir el IVA.');
  } else {
    throw new Error(`Operación desconocida: ${operacion}`);
  }

  const total = conceptos.reduce((s, c) => s + c.importe, 0);
  return { conceptos, total, avisos };
}

/**
 * Porcentaje de reducción del rendimiento neto positivo por alquiler de vivienda (art. 23.2 LIRPF, RDL 29/2026).
 * opciones:
 *  - modo: 'primer_alquiler' (por defecto, el caso de una compra nueva) | 'nuevo_contrato' | 'manual' | 'no_vivienda'
 *  - rentaBajoIndice: true/false/null (null = desconocido: se asume que no)
 *  - zonaTensionada, inquilinoJoven (18-35), rehabilitada (2 años previos), alquilerSocial
 *  - variacionRenta: (renta nueva - renta anterior actualizada) / renta anterior, solo en 'nuevo_contrato'
 *  - pctManual: en modo 'manual'
 */
export function reduccionAlquiler(opciones = {}, fiscal) {
  const r = fiscal.estatal.irpfAlquiler;
  const o = { modo: 'primer_alquiler', ...opciones };
  if (o.modo === 'no_vivienda') return { pct: 0, motivo: 'Inmueble no destinado a vivienda: sin reducción' };
  if (o.modo === 'manual') return { pct: o.pctManual ?? 0, motivo: 'Reducción introducida manualmente' };

  const candidatos = [];
  const porPerfil = (tabla, restoClave) => {
    if (o.rentaBajoIndice === true) return { pct: tabla.rentaBajoIndice, motivo: 'Renta por debajo del índice de referencia' };
    if (o.zonaTensionada && o.inquilinoJoven) return { pct: tabla.zonaTensionadaInquilinoJoven, motivo: 'Zona tensionada e inquilino de 18 a 35 años' };
    if (o.zonaTensionada) return { pct: tabla.zonaTensionada, motivo: 'Zona tensionada' };
    if (o.inquilinoJoven) return { pct: tabla.inquilinoJoven, motivo: 'Inquilino de 18 a 35 años' };
    return { pct: tabla[restoClave], motivo: restoClave === 'rentaIgualOSuperiorIndice' ? 'Renta igual o superior al índice de referencia (o desconocida)' : 'Rebaja de renta superior al 5 %' };
  };

  if (o.modo === 'primer_alquiler') {
    candidatos.push(porPerfil(r.primerAlquiler, 'rentaIgualOSuperiorIndice'));
  } else if (o.modo === 'nuevo_contrato') {
    const v = o.variacionRenta ?? 0;
    if (v < -0.05) candidatos.push(porPerfil(r.nuevoContrato.rebajaMasDe5, 'resto'));
    else if (v <= 0) candidatos.push({ pct: r.nuevoContrato.sinSubida, motivo: 'Renta igual o inferior a la anterior' });
    else {
      const tramo = r.nuevoContrato.subidaTramos.find((t) => t.hasta == null || v <= t.hasta);
      candidatos.push({ pct: tramo.reduccion, motivo: `Subida de renta del ${(v * 100).toFixed(1)} %` });
    }
  } else {
    throw new Error(`Modo de reducción desconocido: ${o.modo}`);
  }
  if (o.alquilerSocial) candidatos.push({ pct: r.independientes.alquilerSocialAdministracion, motivo: 'Alquiler social a Administración o entidad sin ánimo de lucro' });
  if (o.rehabilitada) candidatos.push({ pct: r.independientes.rehabilitadaUltimos2Anios, motivo: 'Rehabilitación terminada en los 2 años anteriores' });
  // La ley aplica la de mayor cuantía.
  return candidatos.reduce((a, b) => (b.pct > a.pct ? b : a));
}

/**
 * IRPF anual del alquiler (aproximación con tipo marginal).
 * gastos: { intereses, conservacion, otros } (otros = IBI, comunidad, seguros, gestión...)
 */
export function irpfAlquiler({ ingresos, intereses = 0, conservacion = 0, otros = 0, amortizacion = 0, reduccion = 0, tipoMarginal }) {
  const limitados = Math.min(intereses + conservacion, Math.max(ingresos, 0));
  const rendimientoNeto = ingresos - limitados - otros - amortizacion;
  const reducido = rendimientoNeto > 0 ? rendimientoNeto * (1 - reduccion) : rendimientoNeto;
  const impuesto = Math.max(reducido, 0) * tipoMarginal;
  return { rendimientoNeto, rendimientoReducido: reducido, impuesto, exceso: intereses + conservacion - limitados };
}

/** Impuesto sobre la ganancia patrimonial al vender (escala del ahorro). */
export function impuestoGanancia({ ganancia }, fiscal) {
  return escalaProgresiva(Math.max(ganancia, 0), fiscal.estatal.escalaAhorro.tramos);
}
