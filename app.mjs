import { analizar } from './src/engine.mjs';
import { formularioAEntrada, numero } from './src/form.mjs';
import { informeHTML, esc } from './src/informe.mjs';
import { buscarDirecciones, parcelasCercanas, consultarRC, consultarInundacion, buscarSeccion, datosZona, propuestas } from './src/geo.mjs';
import { htmlDirecciones, htmlParcelas, htmlInmuebles, htmlPropuestas } from './src/geo-ui.mjs';
import { htmlExplicacion, htmlRespuestaIA } from './src/explicacion-ui.mjs';
import { PROVEEDORES, listarModelos, explicarConIA } from './src/ia.mjs';
import { CLAVE_HISTORIAL, leerHistorial, crearEntrada, actualizarEntrada, guardarEn, borrarDe, renombrarEn, exportar, importar, comparar } from './src/historial.mjs';
import { htmlHistorial, htmlComparador, htmlBarraInforme, htmlCabeceraImpresion } from './src/historial-ui.mjs';

const CLAVE = 'inmo-rentabilidad:formulario:v1';
const $ = (s) => document.querySelector(s);
const form = $('#form'), informe = $('#informe'), error = $('#error'), lista = $('#comparables');
let fiscal = null;

async function cargarFiscal() {
  const res = await fetch('data/fiscal-es.json');
  if (!res.ok) throw new Error('No se pudieron cargar las tablas fiscales.');
  fiscal = await res.json();
  $('#versionFiscal').textContent = fiscal.version;
}

// ---- Comparables ----
function añadirComparable(c = {}) {
  const fila = document.createElement('div');
  fila.className = 'comparable';
  fila.innerHTML = `<input aria-label="Precio del comparable" class="c-precio" inputmode="decimal" placeholder="Precio €">
    <input aria-label="m² del comparable" class="c-m2" inputmode="decimal" placeholder="m²">
    <span class="c-eurm2"></span>
    <button type="button" class="quitar" aria-label="Quitar comparable">×</button>`;
  fila.querySelector('.c-precio').value = c.precio ?? '';
  fila.querySelector('.c-m2').value = c.m2 ?? '';
  fila.querySelector('.quitar').onclick = () => { fila.remove(); guardar(); };
  lista.append(fila);
  actualizarEurM2(fila);
}
function leerComparables() {
  return [...lista.querySelectorAll('.comparable')].map((f) => ({ precio: f.querySelector('.c-precio').value, m2: f.querySelector('.c-m2').value }));
}
function actualizarEurM2(fila) {
  const p = numero(fila.querySelector('.c-precio').value);
  const m = numero(fila.querySelector('.c-m2').value);
  fila.querySelector('.c-eurm2').textContent = p > 0 && m > 0 ? `${Math.round(p / m).toLocaleString('es-ES')} €/m²` : '';
}
lista.addEventListener('input', (e) => { const f = e.target.closest('.comparable'); if (f) actualizarEurM2(f); });
$('#addComparable').onclick = () => añadirComparable();

// ---- Estado del formulario (guardado solo en este móvil) ----
function leerFormulario({ soloVisibles = false } = {}) {
  const datos = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    // Para el análisis se ignoran los campos ocultos (p. ej. el alquiler en un terreno), pero se guardan igualmente.
    if (soloVisibles && el.closest('[hidden]')) continue;
    datos[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return datos;
}
function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify({ datos: leerFormulario(), comparables: leerComparables() })); } catch { /* almacenamiento lleno o bloqueado */ }
}
function estadoFormulario() { return { datos: leerFormulario(), comparables: leerComparables() }; }
function restaurar() {
  let estado = null;
  try { estado = JSON.parse(localStorage.getItem(CLAVE)); } catch { /* ignorar */ }
  aplicarEstado(estado);
}
/** Pone en el formulario un estado guardado ({datos, comparables}). */
function aplicarEstado(estado) {
  if (estado?.datos && typeof estado.datos === 'object') {
    for (const el of form.elements) {
      if (!el.name || !(el.name in estado.datos)) continue;
      if (el.type === 'checkbox') el.checked = !!estado.datos[el.name]; else el.value = estado.datos[el.name];
    }
  }
  const validos = Array.isArray(estado?.comparables) ? estado.comparables.filter((c) => c && typeof c === 'object') : [];
  const comps = validos.length ? validos : [{}, {}, {}];
  lista.innerHTML = '';
  comps.forEach(añadirComparable);
}

// ---- Visibilidad según el tipo ----
function ajustarVisibilidad() {
  const terreno = form.tipo.value === 'terreno';
  document.querySelectorAll('.solo-terreno').forEach((el) => { el.hidden = !terreno; });
  document.querySelectorAll('.no-terreno').forEach((el) => { el.hidden = terreno; });
  $('#bloqueHipoteca').hidden = !form.usarHipoteca.checked;
}
form.addEventListener('change', () => { ajustarVisibilidad(); guardar(); });
form.addEventListener('input', guardar);

// ---- Datos oficiales a partir de la dirección (fase 3) ----
const geo = $('#geo');
let g = { turno: 0 };
let zonaDatos = null, seccionesDatos = null;

async function cargarZona() {
  if (zonaDatos) return;
  const leer = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error('No se pudieron cargar los datos de zona.'); return r.json(); });
  [zonaDatos, seccionesDatos] = await Promise.all([leer('data/zona-aragon.json'), leer('data/secciones-aragon.json')]);
}

function valoresActuales() {
  const d = leerFormulario();
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
}

function pintarGeo() {
  const partes = [];
  const elegido = (txt, paso) => `<p class="elegido">${esc(txt)} <button type="button" class="enlace" data-volver="${paso}">cambiar</button></p>`;
  if (g.error) partes.push(`<p class="error">${esc(g.error)}</p>`);
  if (g.direcciones) partes.push(g.dir == null ? htmlDirecciones(g.direcciones) : elegido(g.direcciones[g.dir].etiqueta, 'dir'));
  if (g.parcelas) partes.push(g.parcela == null ? htmlParcelas(g.parcelas) : elegido(`Finca ${g.parcelas[g.parcela].rc}`, 'parcela'));
  if (g.inmuebles) partes.push(g.inmueble == null ? htmlInmuebles(g.inmuebles) : elegido(`Inmueble ${g.inmuebles[g.inmueble].rc}`, 'inmueble'));
  if (g.cargando) partes.push(`<p class="ayuda cargando">${esc(g.cargando)}…</p>`);
  const tipo = form.tipo.value;
  if (g.detalle && ['vivienda', 'casa'].includes(tipo) && g.detalle.uso && g.detalle.uso !== 'Residencial') {
    partes.push(`<p class="aviso">El Catastro indica uso «${esc(g.detalle.uso)}», no residencial.</p>`);
  }
  if (g.dir != null && !g.cargando && g.inundacion === null) partes.push('<p class="aviso">El servicio de inundaciones no respondió; revisa el visor del SNCZI.</p>');
  const zona = g.ine && zonaDatos ? datosZona(zonaDatos, { ine: g.ine, cusec: g.cusec, tipo }) : null;
  if (zona?.fueraAragon) partes.push('<p class="aviso">La finca está fuera de Aragón: no hay datos locales de alquiler, valor tasado ni zona tensionada.</p>');
  else if (zona && !zona.municipio && !zona.alquiler && ['vivienda', 'casa'].includes(tipo)) partes.push('<p class="ayuda">SERPAVI no publica datos de alquiler de este municipio (muy pocos contratos).</p>');
  g.props = g.cargando ? [] : propuestas({ inmueble: g.detalle, zona, inundacion: g.inundacion ?? undefined, tipo });
  if (g.aplicado) partes.push(`<p class="ok">${esc(g.aplicado)}</p>`);
  else partes.push(htmlPropuestas(g.props, valoresActuales()));
  geo.innerHTML = partes.join('');
  geo.hidden = false;
}

/** Ejecuta un paso asíncrono; descarta el resultado si el usuario ya empezó otra búsqueda. */
async function paso(mensaje, fn) {
  const turno = ++g.turno;
  Object.assign(g, { cargando: mensaje, error: null, aplicado: null });
  pintarGeo();
  try {
    const aplicar = await fn();
    if (turno !== g.turno) return;
    g.cargando = null;
    aplicar?.();
  } catch (e) {
    if (turno !== g.turno) return;
    Object.assign(g, { cargando: null, error: e.message });
  }
  pintarGeo();
}

function elegirDireccion(i) {
  const d = g.direcciones[i];
  Object.assign(g, { dir: i, parcelas: null, parcela: null, inmuebles: null, inmueble: null, detalle: null, ine: null, inundacion: undefined });
  return paso('Consultando Catastro, zona e inundación', async () => {
    // Cada fuente por separado: si el Catastro falla, la inundación obtenida se conserva.
    const [rp, ri] = await Promise.allSettled([parcelasCercanas(d.lat, d.lon), consultarInundacion(d.lat, d.lon), cargarZona()]);
    const cusec = seccionesDatos ? buscarSeccion(d.lon, d.lat, seccionesDatos) : null;
    return () => {
      Object.assign(g, { parcelas: rp.status === 'fulfilled' ? rp.value : null, inundacion: ri.status === 'fulfilled' ? ri.value : null, cusec });
      if (rp.status === 'rejected') g.error = rp.reason?.message ?? 'El Catastro no respondió.';
      else if (rp.value.length === 1) setTimeout(() => elegirParcela(0));
    };
  });
}

function elegirParcela(i) {
  const p = g.parcelas[i];
  Object.assign(g, { parcela: i, ine: p.ine, inmuebles: null, inmueble: null, detalle: null });
  return paso('Leyendo la finca en el Catastro', async () => {
    const r = await consultarRC(p.rc);
    return () => {
      if (r.tipo === 'lista') g.inmuebles = r.inmuebles;
      else g.detalle = r.inmueble;
    };
  });
}

function elegirInmueble(i) {
  const x = g.inmuebles[i];
  Object.assign(g, { inmueble: i, detalle: null });
  return paso('Leyendo el inmueble en el Catastro', async () => {
    const r = await consultarRC(x.rc);
    if (r.tipo !== 'inmueble') throw new Error('El Catastro no devolvió un único inmueble para esa referencia.');
    return () => { g.detalle = r.inmueble; };
  });
}

function volver(pasoAnterior) {
  if (pasoAnterior === 'dir') Object.assign(g, { dir: null, parcelas: null, parcela: null, inmuebles: null, inmueble: null, detalle: null, ine: null, inundacion: undefined });
  if (pasoAnterior === 'parcela') Object.assign(g, { parcela: null, inmuebles: null, inmueble: null, detalle: null, ine: null });
  if (pasoAnterior === 'inmueble') Object.assign(g, { inmueble: null, detalle: null });
  Object.assign(g, { error: null, aplicado: null, cargando: null });
  g.turno++;
  pintarGeo();
}

function aplicarPropuestas() {
  const marcadas = [...geo.querySelectorAll('[data-propuesta]:checked')].map((c) => g.props[Number(c.dataset.propuesta)]);
  const fuentesZona = new Set();
  for (const p of marcadas) {
    const el = form.elements[p.campo];
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = p.valor; else el.value = p.valor;
    const etiqueta = el.closest('label');
    if (etiqueta) { etiqueta.classList.add('oficial'); etiqueta.title = p.fuente; }
    if (p.campo === 'zonaAlquilerM2' || p.campo === 'zonaVentaM2') fuentesZona.add(p.fuente);
  }
  if (fuentesZona.size) {
    // Se añade a la fuente que hubiera escrito el usuario en lugar de borrarla.
    const previas = form.zonaFuente.value.split(';').map((t) => t.trim()).filter(Boolean);
    form.zonaFuente.value = [...new Set([...previas, ...fuentesZona])].join('; ');
  }
  ajustarVisibilidad();
  guardar();
  g.aplicado = marcadas.length ? `Aplicados ${marcadas.length} datos. Están marcados en verde; revísalos antes de analizar.` : 'No había nada marcado.';
  pintarGeo();
}

$('#buscarGeo').onclick = () => {
  if (g.cargando) return; // una búsqueda a la vez (Nominatim: máximo 1 petición por segundo)
  const texto = form.ubicacion.value.trim();
  g = { turno: g.turno + 1 };
  if (!texto) { g.error = 'Escribe primero la dirección en «Ubicación» (calle, número y municipio).'; pintarGeo(); return; }
  if (!navigator.onLine) { g.error = 'Sin conexión: la búsqueda de datos oficiales necesita internet.'; pintarGeo(); return; }
  paso('Buscando la dirección', async () => {
    const direcciones = await buscarDirecciones(texto);
    return () => {
      g.direcciones = direcciones;
      if (direcciones.length === 1) setTimeout(() => elegirDireccion(0));
    };
  });
};

geo.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || g.cargando) return;
  if (b.dataset.dir != null) elegirDireccion(Number(b.dataset.dir));
  else if (b.dataset.parcela != null) elegirParcela(Number(b.dataset.parcela));
  else if (b.dataset.inmueble != null) elegirInmueble(Number(b.dataset.inmueble));
  else if (b.dataset.volver) volver(b.dataset.volver);
  else if (b.id === 'aplicarGeo') aplicarPropuestas();
  else if (b.id === 'cerrarGeo') geo.hidden = true;
});
// Las casillas del panel no son campos del formulario: que no disparen el guardado.
geo.addEventListener('change', (e) => e.stopPropagation());
geo.addEventListener('input', (e) => e.stopPropagation());
form.tipo.addEventListener('change', () => { if (!geo.hidden && !g.cargando) { g.aplicado = null; pintarGeo(); } });

// ---- Análisis ----
function mostrarError(msg) { error.textContent = msg; error.hidden = !msg; }

form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  mostrarError('');
  try {
    if (!fiscal) throw new Error('Las tablas fiscales aún no se han cargado.');
    const entrada = formularioAEntrada(leerFormulario({ soloVisibles: true }), leerComparables());
    const r = analizar(entrada, fiscal);
    ultimo = r;
    informe.innerHTML = htmlCabeceraImpresion('Informe de rentabilidad') + informeHTML(r) + htmlExplicacion(r, leerIA());
    pintarBarraInforme();
    vista('informe');
    $('#editar').onclick = () => vista('form');
  } catch (e) {
    mostrarError(e.message);
  }
});

// ---- Explicación con IA (fase 4) ----
// La configuración va aparte del formulario: «Borrar datos» no la toca y nunca se mezcla con los datos del inmueble.
const CLAVE_IA = 'inmo-rentabilidad:ia:v1';
let ultimo = null, iaTurno = 0;
function leerIA() { try { return JSON.parse(localStorage.getItem(CLAVE_IA)) ?? {}; } catch { return {}; } }
function guardarIA(cfg) { try { localStorage.setItem(CLAVE_IA, JSON.stringify(cfg)); } catch { /* bloqueado */ } }
const estadoIA = (t, cls = '') => { const e = $('#iaEstado'); if (e) { e.textContent = t; e.className = `ayuda ${cls}`; } };
function repintarExplicacion(mensaje) {
  const sec = $('#explicacion');
  if (!sec || !ultimo) return;
  iaTurno++; // una respuesta en curso ya no tiene dónde pintarse
  sec.outerHTML = htmlExplicacion(ultimo, leerIA());
  if (mensaje) { $('#explicacion .ia-config').open = true; estadoIA(mensaje, 'ok'); }
}
/** Clave escrita ahora o, si el campo está vacío, la guardada. */
const claveActual = () => $('#iaClave').value.trim() || (leerIA().proveedor === $('#iaProveedor').value ? leerIA().clave : '');

async function preguntarIA(pregunta) {
  const cfg = leerIA(), turno = ++iaTurno;
  const caja = () => $('#iaRespuesta');
  if (!navigator.onLine) { caja().innerHTML = '<p class="error">Sin conexión: la IA necesita internet. La explicación automática sí funciona.</p>'; return; }
  caja().innerHTML = `<p class="ayuda cargando">Preguntando a ${esc(cfg.modelo)}…</p>`;
  informe.querySelectorAll('#iaExplicar, #iaPreguntar').forEach((b) => { b.disabled = true; });
  try {
    const { texto } = await explicarConIA(ultimo, cfg, pregunta);
    if (turno === iaTurno) caja().innerHTML = htmlRespuestaIA(texto, cfg.modelo);
  } catch (e) {
    if (turno === iaTurno) caja().innerHTML = `<p class="error">${esc(e.message)}</p>`;
  } finally {
    if (turno === iaTurno) informe.querySelectorAll('#iaExplicar, #iaPreguntar').forEach((b) => { b.disabled = false; });
  }
}

informe.addEventListener('change', (e) => {
  if (e.target.id !== 'iaProveedor') return;
  $('#iaEnlaceClave').href = PROVEEDORES[e.target.value].claveUrl;
  $('#iaModelo').innerHTML = '<option value="">(pulsa «Cargar modelos»)</option>';
});
informe.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'iaCargar') {
    const proveedor = $('#iaProveedor').value, clave = claveActual();
    if (!clave) { estadoIA('Pega primero la clave.', 'error'); return; }
    estadoIA('Cargando modelos…');
    try {
      const modelos = await listarModelos(proveedor, clave);
      $('#iaModelo').innerHTML = modelos.map((m) => `<option>${esc(m)}</option>`).join('');
      estadoIA(`${modelos.length} modelos disponibles. Elige uno y pulsa Guardar.`, 'ok');
    } catch (err) { estadoIA(err.message, 'error'); }
  } else if (b.id === 'iaGuardar') {
    const proveedor = $('#iaProveedor').value, clave = claveActual(), modelo = $('#iaModelo').value;
    if (!clave || !modelo) { estadoIA('Falta la clave o el modelo (pulsa «Cargar modelos»).', 'error'); return; }
    const modelos = [...$('#iaModelo').options].map((o) => o.value).filter(Boolean);
    guardarIA({ proveedor, clave, modelo, modelos });
    repintarExplicacion('Guardado en este móvil.');
  } else if (b.id === 'iaOlvidar') {
    localStorage.removeItem(CLAVE_IA);
    repintarExplicacion('Clave borrada de este móvil.');
  } else if (b.id === 'iaExplicar') {
    preguntarIA('');
  } else if (b.id === 'iaPreguntar') {
    const q = $('#iaPregunta').value.trim();
    if (q) preguntarIA(q);
  }
});
informe.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'iaPregunta') { e.preventDefault(); $('#iaPreguntar').click(); } });

$('#limpiar').onclick = () => {
  if (!confirm('¿Borrar todos los datos del formulario? El historial no se borra.')) return;
  origenId = null;
  form.reset();
  form.querySelectorAll('label.oficial').forEach((l) => { l.classList.remove('oficial'); l.removeAttribute('title'); });
  geo.hidden = true;
  lista.innerHTML = '';
  [{}, {}, {}].forEach(añadirComparable);
  localStorage.removeItem(CLAVE);
  ajustarVisibilidad();
};

// ---- Vistas, historial, comparador y PDF (fase 5) ----
const historial = $('#historial');
let origenId = null, seleccion = new Set(), vistaPrevia = 'form';

function vista(v) {
  const actual = !form.hidden ? 'form' : !informe.hidden ? 'informe' : 'historial';
  if (v === 'historial' && actual !== 'historial') vistaPrevia = actual;
  form.hidden = v !== 'form';
  informe.hidden = v !== 'informe';
  historial.hidden = v !== 'historial';
  $('#verHistorial').hidden = v === 'historial';
  window.scrollTo(0, 0);
}

function leerLista() {
  try { return leerHistorial(localStorage.getItem(CLAVE_HISTORIAL) ?? '[]'); } catch { return []; }
}
function guardarLista(l) {
  try { localStorage.setItem(CLAVE_HISTORIAL, JSON.stringify(l)); return true; } catch { return false; }
}
const versionFiscal = () => fiscal?.version ?? null;

function pintarBarraInforme(mensaje = '', cls = 'ok') {
  const origen = origenId ? leerLista().find((x) => x.id === origenId) ?? null : null;
  if (!origen) origenId = null;
  informe.querySelector('.barra-informe')?.remove();
  informe.querySelector('#histEstado')?.remove();
  informe.querySelector('.cabecera-informe').insertAdjacentHTML('afterend', htmlBarraInforme(origen));
  if (mensaje) { const p = $('#histEstado'); p.textContent = mensaje; p.className = `${cls} no-imprimir`; }
}

function guardarAnalisis(comoNuevo) {
  if (!ultimo) return;
  const l = leerLista();
  const previa = !comoNuevo && origenId ? l.find((x) => x.id === origenId) : null;
  const opts = { versionFiscal: versionFiscal() };
  const original = comoNuevo && origenId ? l.find((x) => x.id === origenId) : null;
  if (original) opts.nombre = `${original.nombre} (copia)`.slice(0, 80);
  const e = previa ? actualizarEntrada(previa, estadoFormulario(), ultimo, opts) : crearEntrada(estadoFormulario(), ultimo, opts);
  if (!guardarLista(guardarEn(l, e))) { pintarBarraInforme('No se pudo guardar: el almacenamiento del navegador está lleno o bloqueado. Borra análisis antiguos.', 'error'); return; }
  origenId = e.id;
  pintarBarraInforme(previa ? `Actualizado «${e.nombre}».` : `Guardado como «${e.nombre}». Puedes cambiarle el nombre en el historial.`);
}

function pintarHistorial(mensaje = '', cls = 'ok') {
  const l = leerLista();
  seleccion = new Set([...seleccion].filter((id) => l.some((x) => x.id === id)));
  historial.innerHTML = htmlHistorial(l, seleccion);
  if (mensaje) historial.querySelector('.tarjeta').insertAdjacentHTML('afterbegin', `<p class="${cls}">${esc(mensaje)}</p>`);
}

$('#verHistorial').onclick = () => { pintarHistorial(); vista('historial'); };

historial.addEventListener('change', async (e) => {
  if (e.target.classList.contains('hist-check')) {
    if (e.target.checked) seleccion.add(e.target.value); else seleccion.delete(e.target.value);
    const n = seleccion.size, b = $('#histComparar');
    b.textContent = `Comparar seleccionados (${n})`;
    b.disabled = n < 2 || n > 4;
  } else if (e.target.id === 'histImportar') {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    if (archivo.size > 5 * 1024 * 1024) { pintarHistorial('El archivo pesa más de 5 MB: no parece una copia del historial.', 'error'); return; }
    try {
      const r = importar(await archivo.text(), leerLista());
      if (!guardarLista(r.lista)) throw new Error('No se pudo guardar: el almacenamiento del navegador está lleno o bloqueado.');
      const extra = [r.actualizadas && `${r.actualizadas} actualizados`, r.ignoradas && `${r.ignoradas} ignorados por estar dañados`, r.recortadas && `${r.recortadas} más antiguos descartados por el límite`].filter(Boolean);
      pintarHistorial(`${r.añadidas === 1 ? 'Importado 1 análisis nuevo' : `Importados ${r.añadidas} análisis nuevos`}${extra.length ? ` (${extra.join(', ')})` : ''}.`);
    } catch (err) { pintarHistorial(err.message, 'error'); }
  }
});

historial.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const l = leerLista();
  if (b.id === 'histCerrar') {
    const aInforme = vistaPrevia === 'informe' && ultimo;
    if (aInforme) pintarBarraInforme(); // el análisis de origen pudo borrarse o renombrarse
    vista(aInforme ? 'informe' : 'form');
  }
  else if (b.id === 'compVolver') pintarHistorial();
  else if (b.id === 'histComparar') {
    try {
      historial.innerHTML = htmlComparador(comparar(l.filter((x) => seleccion.has(x.id))));
      window.scrollTo(0, 0);
    } catch (err) { pintarHistorial(err.message, 'error'); }
  } else if (b.id === 'histExportar') {
    const url = URL.createObjectURL(new Blob([exportar(l)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `inmo-historial-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } else if (b.id === 'imprimirComparacion') {
    window.print();
  } else if (b.dataset.abrir) {
    const x = l.find((y) => y.id === b.dataset.abrir);
    if (!x) { pintarHistorial('Ese análisis ya no existe.', 'error'); return; }
    const copia = estadoFormulario();
    try {
      form.reset();
      form.querySelectorAll('label.oficial').forEach((lb) => { lb.classList.remove('oficial'); lb.removeAttribute('title'); });
      geo.hidden = true;
      aplicarEstado(x.estado);
    } catch {
      form.reset();
      aplicarEstado(copia); // deja el formulario como estaba
      ajustarVisibilidad();
      pintarHistorial('No se pudo abrir ese análisis: sus datos están dañados.', 'error');
      return;
    }
    ajustarVisibilidad();
    guardar();
    origenId = x.id;
    vista('form');
    form.requestSubmit();
  } else if (b.dataset.renombrar) {
    const x = l.find((y) => y.id === b.dataset.renombrar);
    const nombre = x && prompt('Nuevo nombre:', x.nombre);
    if (nombre?.trim()) {
      if (guardarLista(renombrarEn(l, x.id, nombre))) pintarHistorial();
      else pintarHistorial('No se pudo guardar el cambio: el almacenamiento del navegador está lleno o bloqueado.', 'error');
    }
  } else if (b.dataset.borrar) {
    const x = l.find((y) => y.id === b.dataset.borrar);
    if (x && confirm(`¿Borrar «${x.nombre}» del historial?`)) {
      if (!guardarLista(borrarDe(l, x.id))) { pintarHistorial('No se pudo borrar: el almacenamiento del navegador está bloqueado.', 'error'); return; }
      seleccion.delete(x.id);
      if (origenId === x.id) origenId = null;
      pintarHistorial('Borrado.');
    }
  }
});

informe.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'histGuardar') guardarAnalisis(false);
  else if (b.id === 'histGuardarNuevo') guardarAnalisis(true);
  else if (b.id === 'imprimirInforme') window.print();
});

// Al imprimir: abre los desplegables (si no, no salen en el PDF) y pone un título que sirve de nombre de archivo.
let cerrados = [], tituloPrevio = document.title;
window.addEventListener('beforeprint', () => {
  const visible = !informe.hidden ? informe : !historial.hidden ? historial : null;
  cerrados = visible ? [...visible.querySelectorAll('details:not([open]):not(.ia-config):not(.hist-copia)')] : [];
  cerrados.forEach((d) => { d.open = true; });
  tituloPrevio = document.title;
  const nombre = origenId ? leerLista().find((x) => x.id === origenId)?.nombre : ultimo?.entrada.ubicacion;
  if (!informe.hidden) document.title = `Informe ${nombre || 'inmueble'}`.slice(0, 90);
  else if (historial.querySelector('.comparador')) document.title = 'Comparación de inmuebles';
});
window.addEventListener('afterprint', () => { cerrados.forEach((d) => { d.open = false; }); cerrados = []; document.title = tituloPrevio; });

restaurar();
ajustarVisibilidad();
cargarFiscal().catch((e) => mostrarError(e.message));

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo offline */ });
}
