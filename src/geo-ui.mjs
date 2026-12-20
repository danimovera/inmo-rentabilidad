// HTML del asistente "Buscar datos oficiales". Funciones puras: reciben datos y devuelven texto HTML.
import { esc } from './informe.mjs';

const fmt = (n) => (n == null ? '' : n.toLocaleString('es-ES'));

export function htmlDirecciones(lista) {
  if (!lista.length) return '<p class="ayuda">No se encontró la dirección en Aragón. Prueba con calle, número y municipio, por ejemplo «Delicias 20, Zaragoza», o solo calle y municipio. Comprueba el municipio de cada resultado: si la calle no está en OpenStreetMap puede salir otra del mismo nombre en la comarca.</p>';
  return `<p class="paso">1. Elige la dirección</p><div class="opciones">${lista.map((d, i) =>
    `<button type="button" class="opcion" data-dir="${i}">${esc(d.etiqueta)}${d.exacta ? '' : ' <small>(sin número exacto)</small>'}</button>`).join('')}</div>`;
}

export function htmlParcelas(lista) {
  if (!lista.length) return '<p class="ayuda">El Catastro no tiene parcelas a menos de 50 m de ese punto.</p>';
  return `<p class="paso">2. Elige la finca del Catastro</p><div class="opciones">${lista.map((p, i) =>
    `<button type="button" class="opcion" data-parcela="${i}">${esc(p.direccion ?? p.rc)} <small>a ${fmt(Math.round(p.distancia))} m · ${esc(p.rc)}</small></button>`).join('')}</div>`;
}

// El Catastro escribe «Almacen-Estacionamiento» sin tilde; se compara sin acentos por si cambia.
const sinAcentos = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ORDEN_USO = (u) => (u === 'Residencial' ? 0 : sinAcentos(u).startsWith('Almacen') ? 2 : 1);
export function ordenarInmuebles(lista) {
  return lista.map((x, i) => ({ ...x, i })).sort((a, b) => ORDEN_USO(a.uso) - ORDEN_USO(b.uso)
    || String(a.escalera ?? '').localeCompare(String(b.escalera ?? ''))
    || String(a.planta ?? '').localeCompare(String(b.planta ?? ''), 'es', { numeric: true })
    || String(a.puerta ?? '').localeCompare(String(b.puerta ?? ''), 'es', { numeric: true }));
}

export function htmlInmuebles(lista) {
  return `<p class="paso">3. Elige la vivienda o local (${lista.length} en la finca)</p><div class="opciones lista-larga">${ordenarInmuebles(lista).map((x) => {
    const pos = [x.escalera && `Esc. ${x.escalera}`, x.planta && `Pl. ${x.planta}`, x.puerta && `Pt. ${x.puerta}`].filter(Boolean).join(' ');
    return `<button type="button" class="opcion" data-inmueble="${x.i}"><b>${esc(pos || x.rc)}</b> · ${esc(x.uso ?? 'uso sin indicar')} · ${fmt(x.m2)} m²${x.anio ? ` · ${x.anio}` : ''}</button>`;
  }).join('')}</div>`;
}

/** actuales: {campo: valor actual del formulario (texto o booleano)} para mostrar qué se sobrescribe. */
export function htmlPropuestas(lista, actuales = {}) {
  if (!lista.length) return '';
  const filas = lista.map((p, i) => {
    const act = actuales[p.campo];
    const distinto = typeof p.valor === 'boolean' ? act !== p.valor : act && String(act) !== String(p.valor);
    const aviso = distinto && act !== false && act !== '' ? ` <small class="sobrescribe">(ahora: ${esc(typeof act === 'boolean' ? (act ? 'sí' : 'no') : act)})</small>` : '';
    return `<label class="propuesta"><input type="checkbox" data-propuesta="${i}"${p.marcar ? ' checked' : ''}>
      <span>${esc(p.texto)}${aviso}<small class="fuente">${esc(p.fuente)}</small></span></label>`;
  }).join('');
  return `<p class="paso">Datos encontrados</p>${filas}
    <div class="acciones-geo"><button type="button" class="primario" id="aplicarGeo">Aplicar marcados</button>
    <button type="button" class="secundario" id="cerrarGeo">Cerrar</button></div>`;
}
