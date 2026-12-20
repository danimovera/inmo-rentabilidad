// Fase 4: HTML del bloque 6 (explicación). Puro.
import { esc } from './informe.mjs';
import { explicacionBase, baseComoTexto, textoAHTML } from './explicacion.mjs';
import { PROVEEDORES } from './ia.mjs';

/** cfg = {proveedor, clave, modelo, modelos: []}. La clave nunca se escribe en el HTML. */
export function htmlExplicacion(r, cfg = {}) {
  const base = textoAHTML(baseComoTexto(explicacionBase(r)));
  const prov = PROVEEDORES[cfg.proveedor] ? cfg.proveedor : 'gemini';
  const lista = cfg.modelos?.length ? cfg.modelos : cfg.modelo ? [cfg.modelo] : [];
  const opcionesProv = Object.entries(PROVEEDORES).map(([k, p]) => `<option value="${k}"${k === prov ? ' selected' : ''}>${esc(p.nombre)}</option>`).join('');
  const opcionesMod = lista.length
    ? lista.map((m) => `<option${m === cfg.modelo ? ' selected' : ''}>${esc(m)}</option>`).join('')
    : '<option value="">(pulsa «Cargar modelos»)</option>';
  const lista_ = Boolean(cfg.clave && cfg.modelo);
  return `<section class="tarjeta bloque" id="explicacion"><h2><span class="num">6</span>Explicación</h2>
    <div class="exp-base">${base}</div>
    <p class="ayuda">Escrita automáticamente con las cifras del informe, sin IA.</p>
    <div class="ia-acciones"${lista_ ? '' : ' hidden'}>
      <button type="button" id="iaExplicar" class="bloque">Explicar con IA</button>
      <div class="ia-pregunta"><input id="iaPregunta" maxlength="300" placeholder="O pregunta algo del informe: ¿qué pasa si no alquilo dos meses?"><button type="button" id="iaPreguntar" class="secundario">Preguntar</button></div>
    </div>
    <div id="iaRespuesta" class="ia-respuesta" aria-live="polite"></div>
    <details class="ia-config"${lista_ ? '' : ' open'}><summary>${lista_ ? 'Configuración de la IA' : 'Activar la explicación con IA (opcional)'}</summary>
      <p class="ayuda">Necesitas una clave propia de un proveedor. Se guarda solo en este móvil. A la IA se envían las cifras del informe, sin la dirección ni la referencia catastral. Si la respuesta trae alguna cifra que no está en el informe, se descarta.</p>
      <label>Proveedor <select id="iaProveedor">${opcionesProv}</select></label>
      <p class="ayuda"><a id="iaEnlaceClave" href="${PROVEEDORES[prov].claveUrl}" target="_blank" rel="noopener">Conseguir una clave</a>. Pon un límite de gasto en la cuenta del proveedor.</p>
      <label>Clave <input id="iaClave" type="password" autocomplete="off" spellcheck="false" placeholder="${cfg.clave ? 'guardada (escribe otra para cambiarla)' : 'pega aquí la clave'}"></label>
      <button type="button" id="iaCargar" class="secundario">Cargar modelos</button>
      <label>Modelo <select id="iaModelo">${opcionesMod}</select></label>
      <div class="ia-botones"><button type="button" id="iaGuardar">Guardar</button>${cfg.clave ? '<button type="button" id="iaOlvidar" class="secundario">Olvidar clave</button>' : ''}</div>
      <p id="iaEstado" class="ayuda" aria-live="polite"></p>
    </details>
  </section>`;
}

/** Respuesta de la IA, con la marca de que se comprobaron las cifras. */
export const htmlRespuestaIA = (texto, modelo) => `<div class="ia-texto">${textoAHTML(texto)}</div><p class="ayuda">Generado por ${esc(modelo)}. Se ha comprobado que no trae cifras que no estén en el informe; cómo las interpreta y sus opiniones son del modelo, así que contrástalo con el informe.</p>`;
