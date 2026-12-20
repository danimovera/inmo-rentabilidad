// Motor de análisis de rentabilidad inmobiliaria (España). Puro y determinista:
// misma entrada y mismas tablas fiscales => mismo resultado. Sin red ni almacenamiento.
import { cuadroAnual, cuotaFrancesa, tir, biseccion, mediana, redondearAbajo } from './finanzas.mjs';
import { impuestosCompra, reduccionAlquiler, irpfAlquiler, impuestoGanancia } from './fiscal.mjs';

export const DEFAULTS = Object.freeze({
  ccaa: 'aragon',
  operacion: 'segunda_mano',
  tipo: 'vivienda',
  perfil: {},
  zona: { precioM2Venta: null, alquilerM2Mes: null, fuente: null },
  comparables: [],
  // null = estimar. Estimaciones orientativas, no aranceles exactos.
  gastosCompra: { notaria: null, registro: null, gestoria: 350, tasacion: null },
  estimacionGastos: {
    notaria: { pct: 0.003, min: 600, max: 1500 },
    registro: { pct: 0.0015, min: 400, max: 1000 },
    tasacionConHipoteca: 400,
  },
  reforma: { importe: null, eurM2: null },
  reformaEurM2PorEstado: { a_reformar: 500, reforma_parcial: 250, buen_estado: 0, nuevo: 0 },
  alquiler: { mensual: null, mesesVacios: 1, crecimientoAnual: 0.02 },
  gastos: { ibi: null, comunidadMes: 0, seguroHogar: 250, seguroImpagoPct: 0, mantenimientoPct: 0.05, gestionPct: 0, crecimientoAnual: 0.02 },
  fiscalidad: { tipoMarginal: 0.30, pctConstruccion: null, reduccion: { modo: 'primer_alquiler', rentaBajoIndice: null } },
  pctConstruccionPorDefecto: 0.6,
  hipoteca: { usar: false, entradaPct: 0.20, tipo: 0.03, plazoAnios: 30 },
  horizonte: { anios: [10, 20], revalorizacion: 0.02, costesVentaPct: 0.03, plusvaliaMunicipal: 0 },
  objetivos: { rentabilidadNetaObjetivo: 0.05, rentabilidadNetaMinima: 0.04 },
  valoracion: { umbralGanga: 0.90, umbralCaro: 1.05, rangoPct: 0.10, desviacionMaxComparable: 0.35, minComparables: 3 },
  riesgos: { zonaTensionada: false, okupado: false, inundable: false, ruido: false, sueloClase: null },
});

const esObjeto = (x) => x && typeof x === 'object' && !Array.isArray(x);
function fusionar(base, extra) {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra ?? {})) {
    out[k] = esObjeto(v) && esObjeto(base[k]) ? fusionar(base[k], v) : v;
  }
  return out;
}
const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

/** Superficie de referencia para €/m²: parcela en terrenos, construida en el resto. */
export function superficieReferencia(i) {
  if (i.tipo === 'terreno') return i.m2Parcela ?? i.m2Construidos ?? null;
  return i.m2Construidos ?? i.m2Utiles ?? null;
}

/** Completa la entrada con valores por defecto y resuelve las estimaciones. Devuelve {i, avisos}. */
export function normalizar(entrada) {
  // Copias profundas: normalizar nunca muta DEFAULTS ni la entrada del usuario.
  const i = fusionar(structuredClone(DEFAULTS), structuredClone(entrada ?? {}));
  const avisos = [];
  if (!(i.precio > 0)) throw new Error('El precio debe ser mayor que 0.');
  const m2 = superficieReferencia(i);
  if (!(m2 > 0)) throw new Error(i.tipo === 'terreno' ? 'Indica los m² de parcela.' : 'Indica los m² construidos.');
  i.m2 = m2;

  const e = i.estimacionGastos;
  if (i.gastosCompra.notaria == null) {
    i.gastosCompra.notaria = clamp(i.precio * e.notaria.pct, e.notaria.min, e.notaria.max);
    avisos.push('Notaría estimada; pide presupuesto para el importe real.');
  }
  if (i.gastosCompra.registro == null) {
    i.gastosCompra.registro = clamp(i.precio * e.registro.pct, e.registro.min, e.registro.max);
    avisos.push('Registro estimado; el arancel real depende del valor y de las fincas.');
  }
  if (i.gastosCompra.tasacion == null) i.gastosCompra.tasacion = i.hipoteca.usar ? e.tasacionConHipoteca : 0;

  if (i.reforma.importe == null) {
    const eurM2 = i.reforma.eurM2 ?? i.reformaEurM2PorEstado[i.estado] ?? 0;
    i.reforma.importe = eurM2 * m2;
    if (i.reforma.eurM2 == null && i.reformaEurM2PorEstado[i.estado] > 0) avisos.push(`Reforma estimada a ${eurM2} €/m² por el estado "${i.estado}".`);
  }

  if (i.alquiler.mensual == null && i.zona.alquilerM2Mes > 0 && i.tipo !== 'terreno') {
    i.alquiler.mensual = i.zona.alquilerM2Mes * m2;
    avisos.push(`Alquiler estimado con ${i.zona.alquilerM2Mes.toLocaleString('es-ES')} €/m² de la zona.`);
  }

  if (i.fiscalidad.pctConstruccion == null) {
    i.fiscalidad.pctConstruccion = i.tipo === 'terreno' ? 0 : i.pctConstruccionPorDefecto;
    if (i.tipo !== 'terreno') avisos.push(`Parte de construcción supuesta del ${i.pctConstruccionPorDefecto * 100} %; tómala del recibo del IBI (valor catastral construcción / total).`);
  }
  if (i.alquiler.mensual > 0 && i.gastos.ibi == null) {
    i.gastos.ibi = 0;
    avisos.push('IBI no informado: se ha tomado 0 €. Pide el último recibo.');
  }
  const fueraDeRango = [
    ['tipo marginal de IRPF', i.fiscalidad.tipoMarginal, 0, 0.6],
    ['entrada de la hipoteca', i.hipoteca.entradaPct, 0, 1],
    ['interés de la hipoteca', i.hipoteca.tipo, 0, 0.2],
    ['mantenimiento', i.gastos.mantenimientoPct, 0, 0.5],
    ['gestión', i.gastos.gestionPct, 0, 0.5],
    ['seguro de impago', i.gastos.seguroImpagoPct, 0, 0.2],
    ['parte de construcción', i.fiscalidad.pctConstruccion, 0, 1],
    ['meses vacíos', i.alquiler.mesesVacios, 0, 12],
  ].filter(([, v, lo, hi]) => v != null && (v < lo || v > hi));
  for (const [nombre] of fueraDeRango) avisos.push(`Revisa el valor de ${nombre}: está fuera del rango habitual.`);
  if (i.tipo !== 'vivienda' && i.tipo !== 'casa') i.fiscalidad.reduccion = { modo: 'no_vivienda' };
  else if (i.fiscalidad.reduccion.modo === 'primer_alquiler' && i.fiscalidad.reduccion.rentaBajoIndice == null) {
    avisos.push('No se sabe si la renta queda por debajo del índice de referencia del alquiler: se aplica la reducción mínima del IRPF.');
  }
  return { i, avisos };
}

/** Costes de compra y la inversión total. */
export function costesCompra(i, fiscal) {
  const impuestos = impuestosCompra({ precio: i.precio, valorReferencia: i.valorReferencia, tipo: i.tipo, operacion: i.operacion, ccaa: i.ccaa, perfil: i.perfil }, fiscal);
  const { notaria, registro, gestoria, tasacion } = i.gastosCompra;
  const gastos = notaria + registro + gestoria + tasacion;
  const reforma = i.reforma.importe;
  return {
    precio: i.precio,
    impuestos,
    gastos: { notaria, registro, gestoria, tasacion, total: gastos },
    reforma,
    inversionTotal: i.precio + impuestos.total + gastos + reforma,
  };
}

/**
 * Simulación anual del alquiler con o sin hipoteca.
 * Devuelve las filas por año y la financiación.
 */
export function simular(i, fiscal, anios) {
  const compra = costesCompra(i, fiscal);
  const h = i.hipoteca;
  const prestamo = h.usar ? i.precio * (1 - h.entradaPct) : 0;
  const cuadro = cuadroAnual(prestamo, h.tipo, h.plazoAnios, anios);
  const capitalPropio = compra.inversionTotal - prestamo;
  const red = reduccionAlquiler(i.fiscalidad.reduccion, fiscal);
  const tasaAmort = fiscal.estatal.irpfAlquiler.amortizacionAnual;
  const baseAmort = (compra.precio + compra.impuestos.total + compra.gastos.total) * i.fiscalidad.pctConstruccion + compra.reforma;
  const mensual = i.alquiler.mensual ?? 0;
  const g = i.gastos;
  let amortAcum = 0;
  const filas = [];
  for (let a = 1; a <= anios; a++) {
    const fa = (1 + i.alquiler.crecimientoAnual) ** (a - 1);
    const fg = (1 + g.crecimientoAnual) ** (a - 1);
    const rentaPotencial = mensual * 12 * fa;
    const ingresos = mensual * fa * Math.max(12 - i.alquiler.mesesVacios, 0);
    const mantenimiento = ingresos * g.mantenimientoPct;
    const fijos = (g.ibi ?? 0) * fg + g.comunidadMes * 12 * fg + g.seguroHogar * fg;
    const variables = ingresos * (g.seguroImpagoPct + g.gestionPct);
    const gastosOperativos = fijos + variables + mantenimiento;
    const noi = ingresos - gastosOperativos;
    const amortizacion = Math.min(baseAmort * tasaAmort, Math.max(baseAmort - amortAcum, 0));
    amortAcum += amortizacion;
    const { intereses, cuotas, amortizado, saldoFinal } = cuadro[a - 1];
    const comun = { ingresos, conservacion: mantenimiento, otros: fijos + variables, amortizacion, reduccion: red.pct, tipoMarginal: i.fiscalidad.tipoMarginal };
    const irpf = irpfAlquiler({ ...comun, intereses });
    const irpfSinHipoteca = irpfAlquiler({ ...comun, intereses: 0 });
    filas.push({
      anio: a, rentaPotencial, ingresos, gastosOperativos, noi,
      intereses, cuotas, amortizado, saldoFinal, amortizacion,
      irpf: irpf.impuesto, irpfSinHipoteca: irpfSinHipoteca.impuesto,
      rendimientoNeto: irpf.rendimientoNeto,
      cashflow: noi - cuotas - irpf.impuesto,
      cashflowSinHipoteca: noi - irpfSinHipoteca.impuesto,
    });
  }
  return { compra, prestamo, cuotaMensual: cuotaFrancesa(prestamo, h.tipo, h.plazoAnios), capitalPropio, reduccion: red, baseAmort, amortAcum, filas };
}

/** Venta al final del año N y TIR sobre el capital propio. */
export function tirHorizonte(sim, i, fiscal, n) {
  const filas = sim.filas.slice(0, n);
  const ultima = filas[n - 1];
  const hz = i.horizonte;
  const valorVenta = i.precio * (1 + hz.revalorizacion) ** n;
  const costesVenta = valorVenta * hz.costesVentaPct;
  const amortAcum = filas.reduce((s, f) => s + f.amortizacion, 0);
  const valorAdquisicion = sim.compra.inversionTotal - amortAcum;
  const ganancia = valorVenta - costesVenta - hz.plusvaliaMunicipal - valorAdquisicion;
  const impuesto = impuestoGanancia({ ganancia }, fiscal);
  const netoVenta = valorVenta - costesVenta - hz.plusvaliaMunicipal - ultima.saldoFinal - impuesto;
  const flujos = [-sim.capitalPropio, ...filas.map((f) => f.cashflow)];
  flujos[n] += netoVenta;
  return { anios: n, valorVenta, costesVenta, ganancia, impuestoGanancia: impuesto, saldoPendiente: ultima.saldoFinal, netoVenta, flujos, tir: tir(flujos) };
}

function tieneAlquiler(i) {
  return i.alquiler.mensual > 0;
}

/** Métricas del primer año y TIR por horizonte. */
export function metricas(i, fiscal) {
  if (!tieneAlquiler(i)) return null;
  const nMax = Math.max(...i.horizonte.anios);
  const sim = simular(i, fiscal, nMax);
  const f1 = sim.filas[0];
  const inv = sim.compra.inversionTotal;
  const netoSinHip = f1.noi - f1.irpfSinHipoteca;
  const tirs = Object.fromEntries(i.horizonte.anios.map((n) => [n, tirHorizonte(sim, i, fiscal, n)]));
  return {
    rentaAnualBruta: f1.rentaPotencial,
    ingresosAnuales: f1.ingresos,
    gastosOperativos: f1.gastosOperativos,
    noi: f1.noi,
    irpfAnual: f1.irpf,
    reduccionIrpf: sim.reduccion,
    rentabilidadBruta: f1.rentaPotencial / i.precio,
    rentabilidadNeta: f1.noi / inv,
    rentabilidadNetaDespuesImpuestos: netoSinHip / inv,
    beneficioNetoAnual: netoSinHip,
    aniosAmortizacion: netoSinHip > 0 ? inv / netoSinHip : null,
    prestamo: sim.prestamo,
    cuotaMensual: sim.cuotaMensual,
    capitalPropio: sim.capitalPropio,
    cashflowAnual: f1.cashflow,
    cashflowMensual: f1.cashflow / 12,
    cashOnCash: f1.cashflow / sim.capitalPropio,
    roiCapitalPropio: (f1.cashflow + f1.amortizado) / sim.capitalPropio,
    tir: Object.fromEntries(Object.entries(tirs).map(([n, t]) => [n, t.tir])),
    venta: tirs,
    filas: sim.filas,
  };
}

/** Rentabilidad neta (NOI / inversión total) si se comprase a `precio`, con el resto igual. */
export function rentabilidadNetaAPrecio(i, fiscal, precio) {
  const j = { ...i, precio, hipoteca: { ...i.hipoteca } };
  const sim = simular(j, fiscal, 1);
  return sim.filas[0].noi / sim.compra.inversionTotal;
}

/** Precio de compra que da exactamente la rentabilidad neta objetivo. null si no es alcanzable. */
export function precioParaRentabilidadNeta(i, fiscal, objetivo) {
  if (!tieneAlquiler(i)) return null;
  const p = biseccion((x) => rentabilidadNetaAPrecio(i, fiscal, x) - objetivo, 1000, i.precio * 10, { tol: 0.5 });
  return p;
}

/** €/m² de los comparables, descartando los que se desvían más de lo permitido de la mediana. */
export function analizarComparables(comparables, desviacionMax) {
  const todos = comparables
    .map((c) => (c.eurM2 > 0 ? c.eurM2 : c.precio > 0 && c.m2 > 0 ? c.precio / c.m2 : null))
    .filter(Number.isFinite);
  const m0 = mediana(todos);
  if (m0 == null) return { validos: [], descartados: [], mediana: null };
  const validos = todos.filter((x) => Math.abs(x / m0 - 1) <= desviacionMax);
  const descartados = todos.filter((x) => Math.abs(x / m0 - 1) > desviacionMax);
  return { validos, descartados, mediana: mediana(validos) };
}

/** Valoración frente a la zona y veredicto. */
export function valoracion(i) {
  const v = i.valoracion;
  const precioM2 = i.precio / i.m2;
  const comp = analizarComparables(i.comparables ?? [], v.desviacionMaxComparable);
  let referenciaM2 = null, origen = null;
  if (comp.validos.length >= v.minComparables) { referenciaM2 = comp.mediana; origen = 'comparables'; }
  else if (i.zona.precioM2Venta > 0) { referenciaM2 = i.zona.precioM2Venta; origen = i.zona.fuente ?? 'zona'; }
  if (referenciaM2 == null) return { precioM2, referenciaM2: null, origen: null, comparables: comp, veredicto: 'sin_referencia' };
  const ratio = precioM2 / referenciaM2;
  const veredicto = ratio <= v.umbralGanga ? 'ganga' : ratio <= v.umbralCaro ? 'justo' : 'caro';
  const valorCentral = referenciaM2 * i.m2;
  return {
    precioM2, referenciaM2, origen, ratio, veredicto, comparables: comp,
    zonaM2: i.zona.precioM2Venta ?? null,
    rango: { bajo: valorCentral * (1 - v.rangoPct), central: valorCentral, alto: valorCentral * (1 + v.rangoPct) },
  };
}

/** Variantes de la entrada para los escenarios. */
export function variarEscenario(i, nombre) {
  if (nombre === 'base') return i;
  const pes = nombre === 'pesimista';
  return {
    ...i,
    alquiler: { ...i.alquiler, mensual: i.alquiler.mensual * (pes ? 0.90 : 1.05), mesesVacios: pes ? i.alquiler.mesesVacios + 1 : i.alquiler.mesesVacios * 0.5 },
    reforma: { ...i.reforma, importe: i.reforma.importe * (pes ? 1.25 : 0.9) },
    hipoteca: { ...i.hipoteca, tipo: Math.max(i.hipoteca.tipo + (pes ? 0.01 : -0.005), 0) },
    horizonte: { ...i.horizonte, revalorizacion: i.horizonte.revalorizacion + (pes ? -0.02 : 0.01) },
  };
}

export const SUPUESTOS_ESCENARIOS = {
  pesimista: 'Alquiler −10 %, +1 mes vacío, reforma +25 %, interés +1 punto, revalorización −2 puntos',
  optimista: 'Alquiler +5 %, la mitad de meses vacíos, reforma −10 %, interés −0,5 puntos, revalorización +1 punto',
};

function resumenEscenario(i, fiscal) {
  const m = metricas(i, fiscal);
  return {
    rentabilidadNeta: m.rentabilidadNeta,
    rentabilidadNetaDespuesImpuestos: m.rentabilidadNetaDespuesImpuestos,
    cashflowMensual: m.cashflowMensual,
    tir: m.tir,
  };
}

/** Curva precio de compra -> rentabilidad neta, para el gráfico. */
export function curvaSensibilidad(i, fiscal, { desde = 0.7, hasta = 1.1, paso = 0.05 } = {}) {
  const puntos = [];
  for (let k = desde; k <= hasta + 1e-9; k += paso) {
    const precio = Math.round(i.precio * k);
    puntos.push({ factor: Math.round(k * 100) / 100, precio, rentabilidadNeta: rentabilidadNetaAPrecio(i, fiscal, precio) });
  }
  return puntos;
}

/** Alertas de riesgo a partir de la entrada y de los resultados. */
export function riesgos(i, res) {
  const r = i.riesgos;
  const out = [];
  const add = (nivel, codigo, texto) => out.push({ nivel, codigo, texto });
  if (r.zonaTensionada || i.fiscalidad.reduccion?.zonaTensionada) add('alto', 'zona_tensionada', 'Zona de mercado tensionado: puede haber límites a la renta según el índice de referencia. Revisa la renta máxima antes de fiar la rentabilidad.');
  if (r.okupado) add('alto', 'okupado', 'Inmueble ocupado sin título: plazos y costes de desalojo inciertos.');
  if (r.inundable) add('alto', 'inundable', 'Zona inundable (SNCZI): revisa el periodo de retorno, el seguro y las restricciones de uso.');
  if (i.tipo === 'terreno' && (r.sueloClase === 'no_urbanizable' || r.sueloClase === 'rustico')) add('alto', 'suelo_no_urbanizable', 'Suelo rústico o no urbanizable: no se puede edificar vivienda en general. Confirma con el planeamiento municipal.');
  if (i.tipo === 'terreno' && r.sueloClase == null) add('medio', 'suelo_desconocido', 'Clase de suelo sin confirmar: consulta el Catastro y el plan urbanístico.');
  if (r.ruido) add('medio', 'ruido', 'Ruido señalado: afecta a la demanda y al precio del alquiler.');
  if (i.certificadoEnergetico && /^[FG]$/i.test(i.certificadoEnergetico)) add('medio', 'eficiencia', 'Certificado energético F o G: más gasto y posible inversión futura en mejoras.');
  if (i.anio && i.anio < 1980) add('medio', 'antiguedad', 'Edificio anterior a 1980: revisa la inspección técnica, instalaciones y posibles derramas.');
  if (i.hipoteca.usar && 1 - i.hipoteca.entradaPct > 0.8) add('medio', 'financiacion', 'Financiación superior al 80 %: los bancos suelen exigir más entrada en segundas viviendas.');
  const m = res.metricas;
  if (m) {
    if (m.cashflowMensual < 0) add('medio', 'cashflow_negativo', `Cash flow mensual negativo (${m.cashflowMensual.toFixed(0)} €): tendrás que aportar dinero cada mes.`);
    if (m.rentabilidadNeta < i.objetivos.rentabilidadNetaMinima) add('medio', 'rentabilidad_baja', `Rentabilidad neta por debajo de tu mínimo (${(i.objetivos.rentabilidadNetaMinima * 100).toFixed(1)} %).`);
  }
  if (res.valoracion?.veredicto === 'caro') add('medio', 'precio_alto', 'Precio por encima de la referencia de la zona.');
  return out;
}

/** Análisis completo: los 5 bloques del informe. */
export function analizar(entrada, fiscal) {
  const { i, avisos } = normalizar(entrada);
  const compra = costesCompra(i, fiscal);
  avisos.push(...compra.impuestos.avisos);
  const val = valoracion(i);
  const met = metricas(i, fiscal);
  if (!met) avisos.push('Sin alquiler estimado: solo se calculan valoración y costes de compra.');

  // Precio objetivo y máximo de negociación.
  const pObj = met ? precioParaRentabilidadNeta(i, fiscal, i.objetivos.rentabilidadNetaObjetivo) : null;
  const pMin = met ? precioParaRentabilidadNeta(i, fiscal, i.objetivos.rentabilidadNetaMinima) : null;
  const menor = (...xs) => { const v = xs.filter((x) => Number.isFinite(x) && x > 0); return v.length ? Math.min(...v) : null; };
  // Nunca por encima de lo que pide el vendedor.
  const objetivo = menor(val.rango?.central, pObj, i.precio);
  const maximo = menor(val.rango?.alto, pMin, i.precio);
  const precios = {
    objetivo: objetivo != null ? redondearAbajo(objetivo) : null,
    maximoNegociacion: maximo != null ? redondearAbajo(maximo) : null,
    porRentabilidadObjetivo: pObj,
    porRentabilidadMinima: pMin,
  };

  const escenarios = met
    ? Object.fromEntries(['pesimista', 'base', 'optimista'].map((n) => [n, resumenEscenario(variarEscenario(i, n), fiscal)]))
    : null;
  const res = {
    entrada: i,
    valoracion: { ...val, precios },
    compra,
    alquiler: met ? { mensual: i.alquiler.mensual, mesesVacios: i.alquiler.mesesVacios, ingresosAnuales: met.ingresosAnuales, gastosOperativos: met.gastosOperativos, irpfAnual: met.irpfAnual, reduccionIrpf: met.reduccionIrpf } : null,
    metricas: met,
    escenarios,
    supuestosEscenarios: SUPUESTOS_ESCENARIOS,
    sensibilidad: met ? curvaSensibilidad(i, fiscal) : null,
    avisos,
  };
  res.riesgos = riesgos(i, res);
  return res;
}
