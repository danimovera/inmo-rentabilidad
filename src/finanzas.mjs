// Utilidades financieras puras. Sin dependencias ni efectos secundarios.

/** Cuota mensual de un préstamo con sistema francés. */
export function cuotaFrancesa(principal, tipoAnual, plazoAnios) {
  if (!(principal > 0) || !(plazoAnios > 0)) return 0;
  const n = Math.round(plazoAnios * 12);
  const i = tipoAnual / 12;
  if (i === 0) return principal / n;
  return (principal * i) / (1 - (1 + i) ** -n);
}

/**
 * Cuadro de amortización agregado por años.
 * Devuelve [{anio, cuotas, intereses, amortizado, saldoFinal}] hasta `aniosMostrar`.
 */
export function cuadroAnual(principal, tipoAnual, plazoAnios, aniosMostrar = plazoAnios) {
  const filas = [];
  if (!(principal > 0)) {
    for (let a = 1; a <= aniosMostrar; a++) filas.push({ anio: a, cuotas: 0, intereses: 0, amortizado: 0, saldoFinal: 0 });
    return filas;
  }
  const cuota = cuotaFrancesa(principal, tipoAnual, plazoAnios);
  const n = Math.round(plazoAnios * 12);
  const i = tipoAnual / 12;
  let saldo = principal;
  let mes = 0;
  for (let a = 1; a <= aniosMostrar; a++) {
    let cuotas = 0, intereses = 0, amortizado = 0;
    for (let m = 0; m < 12; m++) {
      if (mes >= n || saldo <= 1e-9) break;
      const int = saldo * i;
      const amort = Math.min(cuota - int, saldo);
      saldo -= amort;
      cuotas += int + amort;
      intereses += int;
      amortizado += amort;
      mes++;
    }
    filas.push({ anio: a, cuotas, intereses, amortizado, saldoFinal: Math.max(saldo, 0) });
  }
  return filas;
}

/** Valor actual neto; flujos[0] es el instante 0. */
export function van(tasa, flujos) {
  return flujos.reduce((acc, f, t) => acc + f / (1 + tasa) ** t, 0);
}

/** Busca una raíz de f en [lo, hi] por bisección. Devuelve null si no hay cambio de signo. */
export function biseccion(f, lo, hi, { tol = 1e-9, maxIter = 300 } = {}) {
  let flo = f(lo), fhi = f(hi);
  if (Number.isNaN(flo) || Number.isNaN(fhi)) return null;
  if (flo === 0) return lo;
  if (fhi === 0) return hi;
  if (flo * fhi > 0) return null;
  for (let k = 0; k < maxIter; k++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (fm === 0 || (hi - lo) / 2 < tol) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

/** Tasa interna de retorno anual. null si no existe en (-99 %, 1000 %). */
export function tir(flujos) {
  return biseccion((r) => van(r, flujos), -0.99, 10, { tol: 1e-10 });
}

/** Mediana de un array de números (copia, no muta). */
export function mediana(valores) {
  const v = valores.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Redondea a múltiplos de `paso` hacia abajo (útil para precios de oferta). */
export function redondearAbajo(x, paso = 500) {
  return Math.floor(x / paso) * paso;
}
