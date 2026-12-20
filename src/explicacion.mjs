// Fase 4: explicación del informe. Puro y sin red.
//  - hechos(r): la lista cerrada de datos (ya formateados) que se puede citar. La IA solo recibe esto.
//  - explicacionBase(r): explicación escrita por código, sin IA; funciona sin conexión.
//  - validarCifras(texto, permitidos): comprueba que la respuesta de la IA no trae cifras nuevas.
//  - textoAHTML(texto): Markdown mínimo y seguro (escapa todo antes de dar formato).
import { eur, pct, esc } from './informe.mjs';

const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const TIPOS = { vivienda: 'vivienda (piso)', casa: 'casa', local: 'local', terreno: 'terreno', otro: 'otro inmueble' };
const VEREDICTOS = { ganga: 'por debajo de la referencia (posible ganga)', justo: 'en línea con la referencia', caro: 'por encima de la referencia (caro)', sin_referencia: 'sin referencia de zona para comparar' };

/** Diferencia relativa entre el precio pedido y otro precio (negativa = hay que bajar). */
const rebaja = (pedido, otro) => (pedido > 0 && otro > 0 ? otro / pedido - 1 : null);

/**
 * Datos citables, en grupos. Cada dato es [etiqueta, valor ya formateado].
 * No incluye la dirección ni la referencia catastral: no hacen falta para explicar y no salen del móvil.
 */
export function hechos(r) {
  const e = r.entrada, v = r.valoracion, c = r.compra, m = r.metricas, o = e.objetivos;
  const g = [];
  const grupo = (titulo, filas) => { const f = filas.filter((x) => x && x[1] != null && x[1] !== '—'); if (f.length) g.push({ titulo, filas: f }); };

  grupo('Inmueble', [
    ['Tipo', TIPOS[e.tipo] ?? e.tipo],
    ['Superficie', e.m2 ? `${e.m2} m²` : null],
    e.anio ? ['Año de construcción', String(e.anio)] : null,
    e.estado ? ['Estado', e.estado] : null,
    ['Precio pedido', eur(e.precio)],
  ]);
  grupo('Valoración', [
    ['Veredicto', VEREDICTOS[v.veredicto]],
    ['Precio por m²', `${eur(v.precioM2)}/m²`],
    v.referenciaM2 != null ? ['Referencia de zona', `${eur(v.referenciaM2)}/m² (${v.origen === 'comparables' ? `mediana de ${v.comparables.validos.length} comparables` : sinCodigos(v.origen)})`] : null,
    v.referenciaM2 != null ? ['Diferencia con la referencia', pct(v.ratio - 1, 1)] : null,
    v.rango ? ['Rango de valor razonable', `${eur(v.rango.bajo)} a ${eur(v.rango.alto)}`] : null,
    ['Precio objetivo de compra', eur(v.precios.objetivo)],
    ['Diferencia del precio objetivo con el pedido', pct(rebaja(e.precio, v.precios.objetivo), 1)],
    ['Máximo de negociación', eur(v.precios.maximoNegociacion)],
    ['Diferencia del máximo con el pedido', pct(rebaja(e.precio, v.precios.maximoNegociacion), 1)],
    ['Precio que da la rentabilidad neta objetivo', eur(v.precios.porRentabilidadObjetivo)],
    ['Precio que da la rentabilidad neta mínima', eur(v.precios.porRentabilidadMinima)],
  ]);
  grupo('Compra', [
    ...c.impuestos.conceptos.map((k) => [k.concepto, eur(k.importe)]),
    ['Notaría, registro, gestoría y tasación', eur(c.gastos.notaria + c.gastos.registro + c.gastos.gestoria + (c.gastos.tasacion ?? 0))],
    c.reforma ? ['Reforma', eur(c.reforma)] : null,
    ['Inversión total', eur(c.inversionTotal)],
    ['Inversión total sobre el precio', `+${pct(c.inversionTotal / c.precio - 1, 1)}`],
  ]);
  if (m) {
    grupo('Alquiler (primer año)', [
      ['Alquiler mensual', eur(r.alquiler.mensual)],
      ['Meses vacíos al año', nf1.format(r.alquiler.mesesVacios)],
      ['Ingresos anuales', eur(m.ingresosAnuales)],
      ['Gastos operativos anuales', eur(m.gastosOperativos)],
      ['Resultado operativo (NOI)', eur(m.noi)],
      ['IRPF estimado anual', eur(m.irpfAnual)],
      ['Reducción del IRPF aplicada', `${pct(m.reduccionIrpf.pct, 1)} (${m.reduccionIrpf.motivo})`],
    ]);
    grupo('Métricas', [
      ['Rentabilidad bruta', pct(m.rentabilidadBruta)],
      ['Rentabilidad neta', pct(m.rentabilidadNeta)],
      ['Rentabilidad neta tras IRPF', pct(m.rentabilidadNetaDespuesImpuestos)],
      ['Rentabilidad neta objetivo del usuario', pct(o.rentabilidadNetaObjetivo, 1)],
      ['Rentabilidad neta mínima del usuario', pct(o.rentabilidadNetaMinima, 1)],
      ['Años para recuperar la inversión (sin hipoteca)', m.aniosAmortizacion ? nf1.format(m.aniosAmortizacion) : null],
      ['Capital propio necesario', eur(m.capitalPropio)],
      m.prestamo > 0 ? ['Préstamo', eur(m.prestamo)] : null,
      m.prestamo > 0 ? ['Cuota mensual de la hipoteca', eur(m.cuotaMensual)] : null,
      ['Cash flow mensual', eur(m.cashflowMensual)],
      ['ROI sobre capital propio', pct(m.roiCapitalPropio)],
      ...Object.entries(m.tir).map(([n, t]) => [`TIR a ${n} años`, pct(t)]),
      ['Revalorización anual supuesta', pct(e.horizonte.revalorizacion, 1)],
    ]);
  }
  if (r.escenarios) {
    for (const n of ['pesimista', 'optimista']) {
      const s = r.escenarios[n];
      grupo(`Escenario ${n}`, [
        ['Supuestos', r.supuestosEscenarios[n]],
        ['Rentabilidad neta', pct(s.rentabilidadNeta)],
        ['Cash flow mensual', eur(s.cashflowMensual)],
        ...Object.entries(s.tir).map(([k, t]) => [`TIR a ${k} años`, pct(t)]),
      ]);
    }
  }
  // Supuestos de entrada: la IA los menciona con naturalidad («con un 20 % de entrada») y deben poder citarse.
  const h = e.hipoteca, gs = e.gastos;
  grupo('Supuestos usados', [
    h.usar ? ['Entrada de la hipoteca', pct(h.entradaPct, 1)] : ['Hipoteca', 'no se usa'],
    h.usar ? ['Interés de la hipoteca', pct(h.tipo)] : null,
    h.usar ? ['Plazo de la hipoteca', `${h.plazoAnios} años`] : null,
    m && gs.ibi != null ? ['IBI anual', eur(gs.ibi)] : null,
    m && gs.comunidadMes ? ['Comunidad al mes', eur(gs.comunidadMes)] : null,
    m && gs.seguroHogar ? ['Seguro de hogar anual', eur(gs.seguroHogar)] : null,
    m && gs.mantenimientoPct ? ['Mantenimiento sobre la renta', pct(gs.mantenimientoPct, 1)] : null,
    m && gs.gestionPct ? ['Gestión sobre la renta', pct(gs.gestionPct, 1)] : null,
    m && gs.seguroImpagoPct ? ['Seguro de impago sobre la renta', pct(gs.seguroImpagoPct, 1)] : null,
    m ? ['Subida anual del alquiler', pct(e.alquiler.crecimientoAnual, 1)] : null,
    m ? ['Tipo marginal de IRPF supuesto', pct(e.fiscalidad.tipoMarginal, 1)] : null,
    ['Costes de venta al final', pct(e.horizonte.costesVentaPct, 1)],
  ]);
  grupo('Riesgos', r.riesgos.map((x) => [`Riesgo ${x.nivel}`, x.texto]));
  grupo('Supuestos y estimaciones', r.avisos.map((a) => ['Aviso', a]));
  if (e.zona?.fuente) grupo('Fuente de los datos de zona', [['Fuente', sinCodigos(e.zona.fuente)]]);
  return g;
}

/** Quita códigos de sección censal (ubican la zona con precisión) de los textos que van al modelo. */
const sinCodigos = (s) => String(s).replace(/(secci[oó]n(?: censal)?)\s*\d{6,}/giu, '$1');

/** Hechos en texto plano, para el prompt. */
export const hechosTexto = (g) => g.map((x) => `## ${x.titulo}\n${x.filas.map(([k, v]) => `- ${k}: ${v}`).join('\n')}`).join('\n\n');

// ---------- Cifras ----------
/** Convierte una cifra escrita en español ("1.562", "9,58", "3.4", "1 000", "-143") a número. */
export function aNumero(s) {
  let t = s.replace(/[\s\u00a0\u202f]/g, '');
  const neg = /^[-\u2212]/.test(t);
  if (neg) t = t.slice(1);
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d+$/.test(t)) t = t.replace(',', '.'); // «1,562» es decimal en español
  else if (/^\d{1,3}(,\d{3}){2,}$/.test(t)) t = t.replace(/,/g, ''); // 1,562,000 a la inglesa
  const n = Number(t);
  return neg ? -n : n;
}

const NUM = '(?:\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)*)';
const RE_CIFRA = new RegExp(`(?:(?<![\\p{L}\\d.,])[-\\u2212])?(?<![\\p{L}\\d.,])${NUM}(?!\\d)`, 'gu');
/** Cantidades escritas con letra: no se pueden validar, así que se rechazan. */
const RE_LETRA = /(?<!\p{L})(mil|mill[oó]n(?:es)?)(?!\p{L})/giu;

/** Cifras de un texto, con signo. Ignora las que van tras una letra (T100, art.23); 2026T2 cuenta como 2026. */
export function cifras(texto) {
  const out = [];
  // Quita marcadores de lista numerada al principio de línea ("1. ", "2) ", "## 1. ").
  const limpio = String(texto).replace(/^(\s*(?:#{1,4}\s+)?)\d+[.)]\s+/gm, '$1');
  for (const mm of limpio.matchAll(RE_CIFRA)) {
    const n = aNumero(mm[0]);
    if (Number.isFinite(n)) out.push({ texto: mm[0], valor: n });
  }
  return out;
}

const clave = (n) => Math.round(n * 100) / 100;

/** Conjunto de cifras permitidas: las de los hechos y las que haya escrito el usuario en su pregunta. */
export function cifrasPermitidas(g, extra = '') {
  const s = new Set([12]); // meses del año: «12 meses» no es un dato inventado
  const todo = hechosTexto(g) + '\n' + extra;
  for (const { valor } of cifras(todo)) {
    s.add(clave(valor));
    if (valor < 0) s.add(clave(-valor)); // «pierdes 143 €» por «-143 €»; al revés no vale
  }
  return s;
}

/** {ok, nuevas: [texto]} — `nuevas` son cifras de la respuesta que no aparecen en los hechos. */
export function validarCifras(texto, permitidas) {
  const malas = cifras(texto).filter((c) => !permitidas.has(clave(c.valor))).map((c) => c.texto);
  for (const mm of String(texto).matchAll(RE_LETRA)) malas.push(mm[0]);
  const nuevas = [...new Set(malas)];
  return { ok: nuevas.length === 0, nuevas };
}

// ---------- Explicación sin IA ----------
/** Devuelve [{titulo, texto}] en lenguaje llano, solo con cifras del informe. */
export function explicacionBase(r) {
  const e = r.entrada, v = r.valoracion, m = r.metricas, o = e.objetivos;
  const s = [];
  const altos = r.riesgos.filter((x) => x.nivel === 'alto');

  // 1. Conclusión
  let conclusion;
  if (!m) {
    conclusion = 'Sin alquiler no hay rentabilidad que medir: el informe solo valora el precio y los costes de compra.';
  } else if (m.rentabilidadNeta >= o.rentabilidadNetaObjetivo && !altos.length) {
    conclusion = `Encaja con tus criterios: da un ${pct(m.rentabilidadNeta)} neto, por encima de tu objetivo del ${pct(o.rentabilidadNetaObjetivo, 1)}.`;
  } else if (m.rentabilidadNeta >= o.rentabilidadNetaMinima) {
    conclusion = `Es aceptable pero justo: da un ${pct(m.rentabilidadNeta)} neto, entre tu mínimo (${pct(o.rentabilidadNetaMinima, 1)}) y tu objetivo (${pct(o.rentabilidadNetaObjetivo, 1)}).`;
  } else if (v.precios.maximoNegociacion != null) {
    conclusion = `Al precio pedido no compensa: da un ${pct(m.rentabilidadNeta)} neto, por debajo de tu mínimo del ${pct(o.rentabilidadNetaMinima, 1)}. Solo tiene sentido si consigues bajar el precio.`;
  } else {
    conclusion = `Al precio pedido no compensa: da un ${pct(m.rentabilidadNeta)} neto, por debajo de tu mínimo del ${pct(o.rentabilidadNetaMinima, 1)}.`;
  }
  if (altos.length) conclusion += ` Hay ${altos.length === 1 ? 'un riesgo alto' : `${altos.length} riesgos altos`} que revisar antes de seguir.`;
  s.push({ titulo: 'Conclusión', texto: conclusion });

  // 2. Precio
  let precio;
  if (v.referenciaM2 == null) {
    precio = `Pagas ${eur(v.precioM2)}/m², pero no hay referencia de venta de la zona para saber si es caro. Añade al menos 3 comparables (anuncios o ventas de pisos parecidos cerca) o el precio de zona.`;
  } else {
    const d = v.ratio - 1;
    precio = `Pagas ${eur(v.precioM2)}/m² frente a ${eur(v.referenciaM2)}/m² de referencia: ${d >= 0 ? `un ${pct(d, 1)} más` : `un ${pct(-d, 1)} menos`}. El informe lo considera ${VEREDICTOS[v.veredicto]}.`;
  }
  s.push({ titulo: 'El precio', texto: precio });

  // 3. Negociación
  const po = v.precios.objetivo, pm = v.precios.maximoNegociacion;
  if (po != null && pm != null) {
    const r1 = rebaja(e.precio, po), r2 = rebaja(e.precio, pm);
    s.push({
      titulo: 'Qué ofrecer',
      texto: po >= e.precio
        ? `El precio pedido ya está dentro de tus criterios. Aun así, ${eur(po)} es el límite del objetivo: no hay motivo para pagar más.`
        : `Una oferta de partida razonable es ${eur(po)} (${pct(-r1, 1)} menos que lo pedido) y no deberías pasar de ${eur(pm)}${r2 < 0 ? ` (${pct(-r2, 1)} menos)` : ''}. Por encima de eso no se llega a tu rentabilidad mínima o se paga más que el valor alto de la zona.`,
    });
  }

  // 4. Dinero
  const c = r.compra;
  let dinero = `Además del precio, la compra cuesta ${eur(c.inversionTotal - c.precio)} en ${c.reforma ? 'impuestos, gastos y reforma' : 'impuestos y gastos'}: la inversión total es ${eur(c.inversionTotal)} (${pct(c.inversionTotal / c.precio - 1, 1)} sobre el precio).`;
  if (m) {
    dinero += ` Necesitas ${eur(m.capitalPropio)} de tu bolsillo.`;
    dinero += m.cashflowMensual >= 0
      ? ` Cada mes quedan ${eur(m.cashflowMensual)} después de gastos${m.prestamo > 0 ? ', hipoteca' : ''} e IRPF.`
      : ` Cada mes tendrás que poner ${eur(-m.cashflowMensual)}, porque${m.prestamo > 0 ? ' la hipoteca,' : ''} los gastos y el IRPF superan el alquiler.`;
  }
  s.push({ titulo: 'El dinero', texto: dinero });

  // 5. Si las cosas van peor
  if (r.escenarios) {
    const p = r.escenarios.pesimista;
    s.push({
      titulo: 'Si las cosas van peor',
      texto: `Con menos alquiler, más meses vacíos, una reforma más cara y más interés, la rentabilidad neta baja al ${pct(p.rentabilidadNeta)} y el cash flow queda en ${eur(p.cashflowMensual)} al mes.${p.rentabilidadNeta < o.rentabilidadNetaMinima ? ' En ese caso quedaría por debajo de tu mínimo.' : ' Incluso así seguiría por encima de tu mínimo.'}`,
    });
  }

  // 6. Qué comprobar
  const comprobar = [...altos.map((x) => x.texto), ...r.avisos.slice(0, 4)];
  if (comprobar.length) s.push({ titulo: 'Qué comprobar antes de decidir', texto: comprobar.map((t) => `- ${t}`).join('\n') });
  return s;
}

// ---------- Texto con formato mínimo ----------
/** Markdown mínimo: ## títulos, **negrita**, listas con "- " y párrafos. Todo se escapa antes. */
export function textoAHTML(texto) {
  const lineas = esc(texto).replace(/\r/g, '').split('\n');
  const out = [];
  let lista = false;
  const inline = (t) => t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  for (const l of lineas) {
    const li = l.match(/^\s*[-*•]\s+(.*)/);
    if (li) { if (!lista) { out.push('<ul>'); lista = true; } out.push(`<li>${inline(li[1])}</li>`); continue; }
    if (lista) { out.push('</ul>'); lista = false; }
    const h = l.match(/^\s*#{1,4}\s+(.*)/);
    if (h) out.push(`<h3>${inline(h[1])}</h3>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  if (lista) out.push('</ul>');
  return out.join('');
}

/** Explicación base como texto (para mostrarla y para la IA como punto de partida). */
export const baseComoTexto = (secs) => secs.map((x) => `## ${x.titulo}\n${x.texto}`).join('\n\n');
