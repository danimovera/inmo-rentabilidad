// Fase 5: HTML del historial, del comparador y de la barra del informe. Puro.
import { eur, pct, esc } from './informe.mjs';

const VEREDICTO = { ganga: 'Ganga', justo: 'Precio justo', caro: 'Caro', sin_referencia: 'Sin referencia' };
export const fechaCorta = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
};
const pctSigno = (x) => (x == null ? '—' : `${x > 0 ? '+' : ''}${pct(x, 1)}`);

function formato(f, x) {
  if (x == null) return '—';
  switch (f) {
    case 'eur': return eur(x);
    case 'eurm2': return `${eur(x)}/m²`;
    case 'pct': return pct(x);
    case 'pct1': return pct(x, 1);
    case 'pctSigno': return pctSigno(x);
    case 'veredicto': return esc(VEREDICTO[x] ?? x);
    case 'entero': return Number.isFinite(x) ? String(x) : '—';
    default: return esc(x);
  }
}

/** Línea de cabecera que solo sale al imprimir (o guardar en PDF). */
export const htmlCabeceraImpresion = (titulo, ahora = new Date()) =>
  `<div class="solo-imprimir cab-imp"><strong>${esc(titulo)}</strong><span>Generado el ${esc(fechaCorta(ahora.toISOString()))}. Estimación orientativa, no es una tasación ni asesoramiento fiscal.</span></div>`;

/** Barra bajo la cabecera del informe. origen = entrada del historial de la que viene el análisis, si la hay. */
export function htmlBarraInforme(origen = null) {
  const guardar = origen
    ? `<button type="button" id="histGuardar">Actualizar «${esc(origen.nombre)}»</button><button type="button" id="histGuardarNuevo" class="secundario">Guardar como nuevo</button>`
    : '<button type="button" id="histGuardar">Guardar en el historial</button>';
  return `<div class="barra-informe no-imprimir">${guardar}<button type="button" id="imprimirInforme" class="secundario">PDF / Imprimir</button></div>
    <p id="histEstado" class="ayuda no-imprimir" aria-live="polite"></p>`;
}

/** Resumen de una línea para la lista. */
function lineaResumen(s) {
  const partes = [eur(s.precio), VEREDICTO[s.veredicto] ?? ''];
  if (s.neta != null) partes.push(`neta ${pct(s.neta)}`);
  if (s.cashflow != null) partes.push(`${eur(s.cashflow)}/mes`);
  if (s.riesgosAltos) partes.push(`${s.riesgosAltos} riesgo${s.riesgosAltos > 1 ? 's' : ''} alto${s.riesgosAltos > 1 ? 's' : ''}`);
  return partes.filter(Boolean).map(esc).join(' · ');
}

/** Vista del historial. seleccion = Set de ids marcados para comparar. */
export function htmlHistorial(lista, seleccion = new Set()) {
  const n = [...seleccion].filter((id) => lista.some((x) => x.id === id)).length;
  const cab = `<div class="cabecera-informe"><h2 class="titulo-vista">Historial</h2><button type="button" id="histCerrar" class="secundario">← Volver</button></div>`;
  const copia = `<details class="hist-copia"><summary>Copia de seguridad</summary>
      <p class="ayuda">El nombre de cada análisis sale en el PDF y en el nombre del archivo: si vas a compartirlo y no quieres que aparezca la dirección, renómbralo antes.</p>
      <p class="ayuda">El historial vive solo en este navegador: si borras los datos de Chrome o desinstalas la app, se pierde. Exporta una copia de vez en cuando (incluye las direcciones).</p>
      <div class="ia-botones"><button type="button" id="histExportar" class="secundario">Exportar copia</button>
      <label class="boton-archivo secundario">Importar copia<input type="file" id="histImportar" accept="application/json,.json" hidden></label></div>
    </details>`;
  if (!lista.length) {
    return `${cab}<section class="tarjeta"><p>Aún no has guardado ningún análisis.</p><p class="ayuda">Analiza un inmueble y pulsa «Guardar en el historial» arriba del informe.</p>${copia}</section>`;
  }
  const items = lista.map((x) => `<li class="hist-item" data-id="${esc(x.id)}">
      <label class="check hist-sel"><input type="checkbox" class="hist-check" value="${esc(x.id)}"${seleccion.has(x.id) ? ' checked' : ''} aria-label="Comparar ${esc(x.nombre)}"></label>
      <div class="hist-info"><strong>${esc(x.nombre)}</strong><small>${esc(fechaCorta(x.fecha))}</small><span>${lineaResumen(x.resumen)}</span></div>
      <div class="hist-botones">
        <button type="button" data-abrir="${esc(x.id)}">Abrir</button>
        <button type="button" data-renombrar="${esc(x.id)}" class="secundario">Renombrar</button>
        <button type="button" data-borrar="${esc(x.id)}" class="secundario peligro">Borrar</button>
      </div>
    </li>`).join('');
  return `${cab}<section class="tarjeta">
    <p class="ayuda">${lista.length} análisis guardado${lista.length > 1 ? 's' : ''}. Marca de 2 a 4 para compararlos. «Abrir» los recalcula con las tablas fiscales actuales.</p>
    <button type="button" id="histComparar" class="bloque"${n >= 2 && n <= 4 ? '' : ' disabled'}>Comparar seleccionados (${n})</button>
    <ul class="hist-lista">${items}</ul>
    ${copia}
  </section>`;
}

/** Vista del comparador, a partir de comparar(). */
export function htmlComparador(c, ahora = new Date()) {
  const cab = c.columnas.map((x) => `<th scope="col">${esc(x.nombre)}<small>${esc(fechaCorta(x.fecha))}</small></th>`).join('');
  const filas = c.filas.map((f) => `<tr><th scope="row">${esc(f.etiqueta)}</th>${f.valores.map((x, k) => `<td${f.mejores.includes(k) ? ' class="mejor"' : ''}>${formato(f.formato, x)}</td>`).join('')}</tr>`).join('');
  const avisos = c.avisos.map((a) => `<p class="aviso">${esc(a)}</p>`).join('');
  return `${htmlCabeceraImpresion('Comparación de inmuebles', ahora)}
    <div class="cabecera-informe no-imprimir"><h2 class="titulo-vista">Comparar</h2><button type="button" id="compVolver" class="secundario">← Historial</button></div>
    <section class="tarjeta">
      <div class="scroll"><table class="anual comparador"><thead><tr><th></th>${cab}</tr></thead><tbody>${filas}</tbody></table></div>
      <p class="ayuda">En verde, el mejor de cada fila cuando tiene sentido compararla. Cifras de cuando se guardó cada análisis.${c.filas.some((f) => f.clave === 'ratioRef') ? ' «Frente a su referencia»: precio por m² respecto a la referencia de su zona o de sus comparables.' : ''}</p>
      ${avisos}
      <div class="ia-botones no-imprimir"><button type="button" id="imprimirComparacion" class="secundario">PDF / Imprimir</button></div>
    </section>`;
}
