// Genera el HTML del informe a partir del resultado de analizar(). Puro: devuelve cadenas.

const nf0 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const eur = (x) => (x == null || !Number.isFinite(x) ? '—' : `${nf0.format(Math.round(x))}\u00a0€`);
export const pct = (x, d = 2) => (x == null || !Number.isFinite(x) ? '—' : `${(d === 1 ? nf1 : nf2).format(x * 100)}\u00a0%`);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const VEREDICTO = {
  ganga: ['Ganga', 'bien'],
  justo: ['Precio justo', 'neutro'],
  caro: ['Caro', 'mal'],
  sin_referencia: ['Sin referencia de zona', 'neutro'],
};

const fila = (k, v, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><th>${k}</th><td>${v}</td></tr>`;
const tabla = (filas) => `<table class="datos">${filas.join('')}</table>`;
const bloque = (n, titulo, cuerpo) => `<section class="tarjeta bloque"><h2><span class="num">${n}</span>${titulo}</h2>${cuerpo}</section>`;

function bloqueValoracion(r) {
  const v = r.valoracion;
  const [txt, cls] = VEREDICTO[v.veredicto];
  const filas = [fila('Precio pedido', eur(r.entrada.precio)), fila('Precio por m²', eur(v.precioM2))];
  if (v.referenciaM2 != null) {
    filas.push(fila(`Referencia (${v.origen === 'comparables' ? `mediana de ${v.comparables.validos.length} comparables` : esc(v.origen)})`, `${eur(v.referenciaM2)}/m²`));
    filas.push(fila('Diferencia con la referencia', pct(v.ratio - 1, 1)));
    filas.push(fila('Rango de valor razonable', `${eur(v.rango.bajo)} – ${eur(v.rango.alto)}`));
  }
  filas.push(fila('Precio objetivo de compra', `<strong>${eur(v.precios.objetivo)}</strong>`, 'destacado'));
  filas.push(fila('Máximo de negociación', `<strong>${eur(v.precios.maximoNegociacion)}</strong>`, 'destacado'));
  const desc = v.comparables.descartados.length ? `<p class="ayuda">Descartados por alejarse de la mediana: ${v.comparables.descartados.map((x) => `${eur(x)}/m²`).join(', ')}.</p>` : '';
  const obj = r.entrada.objetivos;
  const nota = `<p class="ayuda">Objetivo: el menor entre el valor central de la zona y el precio que da un ${pct(obj.rentabilidadNetaObjetivo, 1)} neto. Máximo: el menor entre el valor alto del rango y el precio que da un ${pct(obj.rentabilidadNetaMinima, 1)} neto.</p>`;
  return bloque(1, 'Valoración', `<p class="veredicto ${cls}">${txt}</p>${tabla(filas)}${desc}${nota}`);
}

function bloqueCompra(r) {
  const c = r.compra;
  const filas = [fila('Precio', eur(c.precio))];
  for (const k of c.impuestos.conceptos) {
    const tipo = k.tipo != null ? ` (${pct(k.tipo, 1)})` : k.base ? ` (${pct(k.cuotaIntegra / k.base)} efectivo)` : '';
    filas.push(fila(`${k.concepto}${tipo}`, eur(k.importe)));
  }
  filas.push(fila('Notaría', eur(c.gastos.notaria)), fila('Registro', eur(c.gastos.registro)), fila('Gestoría', eur(c.gastos.gestoria)));
  if (c.gastos.tasacion) filas.push(fila('Tasación', eur(c.gastos.tasacion)));
  if (c.reforma) filas.push(fila('Reforma', eur(c.reforma)));
  filas.push(fila('Inversión total', `<strong>${eur(c.inversionTotal)}</strong>`, 'destacado'));
  filas.push(fila('Sobre el precio', `+${pct(c.inversionTotal / c.precio - 1, 1)}`));
  return bloque(2, 'Costes reales de compra', tabla(filas));
}

function bloqueAlquiler(r) {
  const a = r.alquiler;
  if (!a) return bloque(3, 'Escenario alquiler', '<p class="ayuda">Sin alquiler: indica el alquiler mensual o el €/m² de la zona.</p>');
  const m = r.metricas, f1 = m.filas[0];
  const filas = [
    fila('Alquiler mensual', eur(a.mensual)),
    fila(`Ingresos anuales (${nf1.format(12 - a.mesesVacios)} meses)`, eur(a.ingresosAnuales)),
    fila('Gastos operativos anuales', `−${eur(a.gastosOperativos)}`),
    fila('Resultado operativo (NOI)', eur(m.noi), 'destacado'),
    fila(`IRPF estimado (reducción ${pct(a.reduccionIrpf.pct, 1)})`, `−${eur(a.irpfAnual)}`),
  ];
  if (m.prestamo > 0) filas.push(fila(`Cuota hipoteca (${eur(m.cuotaMensual)}/mes)`, `−${eur(f1.cuotas)}`));
  filas.push(fila('Cash flow anual', eur(m.cashflowAnual), 'destacado'));
  return bloque(3, 'Escenario alquiler', `${tabla(filas)}<p class="ayuda">Reducción IRPF: ${esc(a.reduccionIrpf.motivo)}.</p>`);
}

function bloqueMetricas(r) {
  const m = r.metricas;
  if (!m) return bloque(4, 'Métricas', '<p class="ayuda">No hay métricas de alquiler.</p>');
  const cf = m.cashflowMensual;
  const kpi = (et, val, cls = '') => `<div class="kpi ${cls}"><span>${et}</span><strong>${val}</strong></div>`;
  const anios = Object.keys(m.tir);
  return bloque(4, 'Métricas', `<div class="kpis">
    ${kpi('Rentabilidad bruta', pct(m.rentabilidadBruta))}
    ${kpi('Rentabilidad neta', pct(m.rentabilidadNeta), m.rentabilidadNeta >= r.entrada.objetivos.rentabilidadNetaMinima ? 'bien' : 'mal')}
    ${kpi('Neta tras IRPF', pct(m.rentabilidadNetaDespuesImpuestos))}
    ${kpi('Cash flow mensual', eur(cf), cf >= 0 ? 'bien' : 'mal')}
    ${kpi('Años de amortización', m.aniosAmortizacion ? nf1.format(m.aniosAmortizacion) : '—')}
    ${kpi('ROI capital propio', pct(m.roiCapitalPropio))}
    ${anios.map((n) => kpi(`TIR ${n} años`, pct(m.tir[n]))).join('')}
  </div>
  ${tabla([fila('Capital propio necesario', eur(m.capitalPropio)), ...(m.prestamo > 0 ? [fila('Préstamo', eur(m.prestamo))] : [])])}
  <p class="ayuda">Neta y años de amortización sin hipoteca, para comparar inmuebles. Cash flow, ROI y TIR con la financiación indicada. La TIR incluye la venta al final, con revalorización del ${pct(r.entrada.horizonte.revalorizacion, 1)} anual.</p>
  ${tablaAnual(m)}`);
}

function tablaAnual(m) {
  const filas = m.filas.slice(0, 10).map((f) => `<tr><td>${f.anio}</td><td>${eur(f.noi)}</td><td>${eur(f.irpf)}</td><td>${eur(f.cuotas)}</td><td>${eur(f.cashflow)}</td><td>${eur(f.saldoFinal)}</td></tr>`).join('');
  return `<details><summary>Detalle por años (1 a 10)</summary><div class="scroll"><table class="anual"><thead><tr><th>Año</th><th>NOI</th><th>IRPF</th><th>Hipoteca</th><th>Cash flow</th><th>Deuda</th></tr></thead><tbody>${filas}</tbody></table></div></details>`;
}

/** Gráfico SVG de la curva precio -> rentabilidad neta. */
export function graficoSensibilidad(puntos, { precioActual, objetivo, minima, precioObjetivo }) {
  const W = 340, H = 200, m = { l: 44, r: 10, t: 12, b: 34 };
  const xs = puntos.map((p) => p.precio), ys = puntos.map((p) => p.rentabilidadNeta);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const y0 = Math.min(...ys, minima ?? Infinity) * 0.95, y1 = Math.max(...ys, objetivo ?? -Infinity) * 1.05;
  const X = (x) => m.l + ((x - x0) / (x1 - x0)) * (W - m.l - m.r);
  const Y = (y) => H - m.b - ((y - y0) / (y1 - y0)) * (H - m.t - m.b);
  const linea = puntos.map((p, k) => `${k ? 'L' : 'M'}${X(p.precio).toFixed(1)},${Y(p.rentabilidadNeta).toFixed(1)}`).join('');
  const hz = (y, cls, et) => (y == null ? '' : `<line class="${cls}" x1="${m.l}" x2="${W - m.r}" y1="${Y(y).toFixed(1)}" y2="${Y(y).toFixed(1)}"/><text class="et" x="${W - m.r - 2}" y="${(Y(y) - 4).toFixed(1)}" text-anchor="end">${et}</text>`);
  const vt = (x, cls, et) => (x == null || x < x0 || x > x1 ? '' : `<line class="${cls}" y1="${m.t}" y2="${H - m.b}" x1="${X(x).toFixed(1)}" x2="${X(x).toFixed(1)}"/><text class="et" x="${(X(x) + 3).toFixed(1)}" y="${m.t + 10}">${et}</text>`);
  const ticksX = [x0, (x0 + x1) / 2, x1].map((x) => `<text class="eje" x="${X(x).toFixed(1)}" y="${H - m.b + 14}" text-anchor="middle">${nf0.format(Math.round(x / 1000))}k</text>`).join('');
  const ticksY = [y0, (y0 + y1) / 2, y1].map((y) => `<text class="eje" x="${m.l - 4}" y="${(Y(y) + 3).toFixed(1)}" text-anchor="end">${nf1.format(y * 100)}%</text>`).join('');
  return `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rentabilidad neta según el precio de compra">
    <line class="ejeL" x1="${m.l}" x2="${m.l}" y1="${m.t}" y2="${H - m.b}"/><line class="ejeL" x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}"/>
    ${ticksX}${ticksY}
    ${hz(objetivo, 'ref-obj', `objetivo ${nf1.format(objetivo * 100)}%`)}${hz(minima, 'ref-min', `mínima ${nf1.format(minima * 100)}%`)}
    ${vt(precioActual, 'ref-act', 'pedido')}${vt(precioObjetivo, 'ref-obj', 'objetivo')}
    <path class="curva" d="${linea}"/>
    ${puntos.map((p) => `<circle class="pt" cx="${X(p.precio).toFixed(1)}" cy="${Y(p.rentabilidadNeta).toFixed(1)}" r="2.5"/>`).join('')}
    <text class="eje" x="${(W + m.l) / 2}" y="${H - 4}" text-anchor="middle">Precio de compra (€)</text>
  </svg>`;
}

function bloqueEscenarios(r) {
  const partes = [];
  if (r.escenarios) {
    const cab = ['pesimista', 'base', 'optimista'];
    const n = Object.keys(r.escenarios.base.tir)[0];
    const filaEsc = (et, f) => `<tr><th>${et}</th>${cab.map((c) => `<td>${f(r.escenarios[c])}</td>`).join('')}</tr>`;
    partes.push(`<div class="scroll"><table class="anual"><thead><tr><th></th><th>Pesim.</th><th>Base</th><th>Optim.</th></tr></thead><tbody>
      ${filaEsc('Rentab. neta', (e) => pct(e.rentabilidadNeta))}
      ${filaEsc('Neta tras IRPF', (e) => pct(e.rentabilidadNetaDespuesImpuestos))}
      ${filaEsc('Cash flow/mes', (e) => eur(e.cashflowMensual))}
      ${filaEsc(`TIR ${n} años`, (e) => pct(e.tir[n]))}
    </tbody></table></div>
    <p class="ayuda">Pesimista: ${esc(r.supuestosEscenarios.pesimista)}. Optimista: ${esc(r.supuestosEscenarios.optimista)}.</p>`);
    const o = r.entrada.objetivos;
    partes.push(`<h3>Qué precio da qué rentabilidad neta</h3>${graficoSensibilidad(r.sensibilidad, { precioActual: r.entrada.precio, objetivo: o.rentabilidadNetaObjetivo, minima: o.rentabilidadNetaMinima, precioObjetivo: r.valoracion.precios.porRentabilidadObjetivo })}
    <p class="ayuda">${pct(o.rentabilidadNetaObjetivo, 1)} neto comprando por ${eur(r.valoracion.precios.porRentabilidadObjetivo)}; ${pct(o.rentabilidadNetaMinima, 1)} por ${eur(r.valoracion.precios.porRentabilidadMinima)}.</p>`);
  }
  const riesgos = r.riesgos.length
    ? `<ul class="riesgos">${r.riesgos.map((x) => `<li class="${x.nivel}"><b>${x.nivel === 'alto' ? 'Alto' : 'Medio'}</b> ${esc(x.texto)}</li>`).join('')}</ul>`
    : '<p class="ayuda">No hay riesgos marcados. Comprueba inundabilidad (SNCZI), zona tensionada y cargas en el Registro.</p>';
  partes.push(`<h3>Alertas de riesgo</h3>${riesgos}`);
  return bloque(5, 'Escenarios y riesgos', partes.join(''));
}

/** HTML completo del informe. */
export function informeHTML(r) {
  const avisos = r.avisos.length ? `<details class="avisos" open><summary>Supuestos y estimaciones (${r.avisos.length})</summary><ul>${r.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></details>` : '';
  const rc = r.entrada.refCatastral ? `<small class="rc">Ref. catastral ${esc(r.entrada.refCatastral)}</small>` : '';
  const ubic = r.entrada.ubicacion || rc ? `<p class="ubic">${esc(r.entrada.ubicacion ?? '')}${rc}</p>` : '';
  return `<div class="cabecera-informe">${ubic}<button type="button" id="editar" class="secundario">← Editar datos</button></div>
    ${bloqueValoracion(r)}${bloqueCompra(r)}${bloqueAlquiler(r)}${bloqueMetricas(r)}${bloqueEscenarios(r)}${avisos}`;
}
