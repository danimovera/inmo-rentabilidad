// Fase 4: llamadas a la IA con la clave del propio usuario. Sin servidor intermedio: el móvil llama
// directamente al proveedor (los tres admiten CORS, comprobado el 2026-12-20). `fetch` es inyectable.
import { hechos, hechosTexto, explicacionBase, baseComoTexto, cifrasPermitidas, validarCifras } from './explicacion.mjs';

export const PROVEEDORES = {
  gemini: {
    nombre: 'Google Gemini (tiene nivel gratuito)',
    claveUrl: 'https://aistudio.google.com/apikey',
    modelos: (k) => ({ url: `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(k)}`, init: {} }),
    leerModelos: (j) => (j.models ?? [])
      .filter((x) => x.supportedGenerationMethods?.includes('generateContent') && /gemini/i.test(x.name) && !/embedding|image|tts|audio|live|vision/i.test(x.name))
      .map((x) => x.name.replace(/^models\//, '')),
    peticion: (k, modelo, sistema, mensajes) => ({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(k)}`,
      init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: sistema }] }, contents: mensajes.map((m) => ({ role: m.rol === 'assistant' ? 'model' : 'user', parts: [{ text: m.texto }] })), generationConfig: { temperature: 0.2 } }) },
    }),
    leerTexto: (j) => (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join(''),
  },
  anthropic: {
    nombre: 'Anthropic Claude',
    claveUrl: 'https://console.anthropic.com/settings/keys',
    modelos: (k) => ({ url: 'https://api.anthropic.com/v1/models?limit=100', init: { headers: cabAnthropic(k) } }),
    leerModelos: (j) => (j.data ?? []).map((x) => x.id),
    peticion: (k, modelo, sistema, mensajes) => ({
      url: 'https://api.anthropic.com/v1/messages',
      init: { method: 'POST', headers: { ...cabAnthropic(k), 'content-type': 'application/json' }, body: JSON.stringify({ model: modelo, max_tokens: 1500, system: sistema, messages: mensajes.map((m) => ({ role: m.rol, content: m.texto })) }) },
    }),
    leerTexto: (j) => (j.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join(''),
  },
  openai: {
    nombre: 'OpenAI',
    claveUrl: 'https://platform.openai.com/api-keys',
    modelos: (k) => ({ url: 'https://api.openai.com/v1/models', init: { headers: { authorization: `Bearer ${k}` } } }),
    leerModelos: (j) => (j.data ?? []).map((x) => x.id)
      .filter((id) => /^(gpt|o\d|chatgpt)/.test(id) && !/audio|realtime|tts|transcribe|image|search|embedding|instruct|codex|(^|-)pro($|-)/.test(id)), // los -pro y codex solo van por la Responses API
    peticion: (k, modelo, sistema, mensajes) => ({
      url: 'https://api.openai.com/v1/chat/completions',
      init: { method: 'POST', headers: { authorization: `Bearer ${k}`, 'content-type': 'application/json' }, body: JSON.stringify({ model: modelo, messages: [{ role: 'system', content: sistema }, ...mensajes.map((m) => ({ role: m.rol, content: m.texto }))] }) },
    }),
    leerTexto: (j) => j.choices?.[0]?.message?.content ?? '',
  },
};

function cabAnthropic(k) {
  // Cabecera obligatoria para llamar desde el navegador: la clave queda en el dispositivo del usuario.
  return { 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
}

export const SISTEMA = `Eres un asesor que explica a un particular el informe de rentabilidad de un inmueble en España.
Reglas estrictas:
1. Usa solo los DATOS DEL INFORME. No calcules nada: ni sumas, ni restas, ni porcentajes, ni redondeos.
2. Toda cifra que escribas debe aparecer tal cual en los datos (o en la pregunta del usuario). Copia las cifras exactamente, con su formato y su signo. Importes, porcentajes y años, siempre en cifras: nunca con letra («dos mil euros» no). Solo los recuentos menores de diez pueden ir con letra («tres comparables»).
3. Si algo no está en los datos, di que con estos datos no se puede saber y qué tendría que añadir el usuario en el formulario.
4. No inventes normas, precios de mercado, tipos de interés ni noticias. No recomiendes productos financieros.
5. Escribe en español de España, claro y directo, sin jerga; si usas un término (NOI, TIR, cash flow), explícalo en media frase.
6. Formato: títulos con "## ", listas con "- ", negrita con **. Sin tablas.
7. Es una orientación, no asesoramiento profesional: dilo una vez al final, en una frase.`;

/** Construye el mensaje de usuario. Sin pregunta, pide la explicación general. */
export function mensajeUsuario(r, pregunta = '') {
  const datos = hechosTexto(hechos(r));
  const base = baseComoTexto(explicacionBase(r));
  const tarea = pregunta.trim()
    ? `PREGUNTA DEL USUARIO:\n${pregunta.trim()}\n\nResponde a la pregunta en menos de 200 palabras.`
    : 'TAREA: explica el informe en 200 a 300 palabras con estos apartados: "## En resumen", "## Por qué", "## Qué negociar", "## Qué comprobar". Prioriza lo que más cambia la decisión.';
  return `DATOS DEL INFORME (única fuente válida):\n\n${datos}\n\nRESUMEN AUTOMÁTICO (puedes apoyarte en él):\n\n${base}\n\n${tarea}`;
}

/** Cifras que se aceptan en la respuesta: las de los datos, las del resumen automático y las de la pregunta. */
export function permitidasPara(r, pregunta = '') {
  return cifrasPermitidas(hechos(r), `${baseComoTexto(explicacionBase(r))}\n${pregunta}`);
}

/** Tiempo máximo por petición y espera antes del único reintento por error pasajero (los tests ponen 0). */
export const AJUSTES = { timeoutMs: 60000, esperaMs: 2000 };
const PASAJEROS = new Set([500, 502, 503, 504, 529]); // 503 y 529: modelo sobrecargado
const esperar = () => new Promise((ok) => setTimeout(ok, AJUSTES.esperaMs));
const señal = () => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(AJUSTES.timeoutMs) : undefined);

async function pedirJSON(f, { url, init }, nombre) {
  for (let intento = 1; ; intento++) {
    const ultimo = intento >= 2;
    let res;
    try { res = await f(url, { ...init, signal: señal() }); } catch (e) {
      if (!ultimo) { await esperar(); continue; }
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error(`${nombre} no respondió en ${AJUSTES.timeoutMs / 1000} s. Prueba otra vez o elige otro modelo.`);
      throw new Error(`No se pudo conectar con ${nombre}. Comprueba la conexión.`);
    }
    let j = null;
    try { j = await res.json(); } catch { /* cuerpo no JSON */ }
    if (res.ok) {
      if (!j) throw new Error(`${nombre} respondió con un formato no válido.`);
      return j;
    }
    if (PASAJEROS.has(res.status) && !ultimo) { await esperar(); continue; }
    const msg = String(j?.error?.message ?? (typeof j?.error === 'string' ? j.error : '')).slice(0, 200);
    const detalle = msg ? `: ${msg}` : '';
    if (res.status === 401 || res.status === 403 || /api key/i.test(msg)) throw new Error(`${nombre} rechazó la clave o el permiso (${res.status})${detalle}. Revisa que la clave esté bien copiada y activa, y que el modelo esté disponible para tu cuenta.`);
    if (res.status === 429) throw new Error(`${nombre}: límite de uso alcanzado (429). Espera un poco o revisa tu saldo o cuota.`);
    if (res.status === 503 || res.status === 529) throw new Error(`${nombre} está sobrecargado (${res.status}). Espera un minuto o elige otro modelo.`);
    if (res.status === 404) throw new Error(`${nombre} no encuentra el modelo (404)${detalle}. Pulsa «Cargar modelos» y elige otro.`);
    throw new Error(`${nombre} respondió con error ${res.status}${detalle}.`);
  }
}

/** Lista de modelos disponibles con esa clave (así no hay que adivinar nombres que cambian). */
export async function listarModelos(proveedor, clave, f = fetch) {
  const p = PROVEEDORES[proveedor];
  if (!p) throw new Error('Proveedor de IA desconocido.');
  if (!clave) throw new Error('Falta la clave de la IA.');
  const lista = p.leerModelos(await pedirJSON(f, p.modelos(clave), p.nombre));
  if (!lista.length) throw new Error(`${p.nombre} no devolvió modelos de texto para esa clave.`);
  return [...new Set(lista)].sort();
}

/**
 * Pide la explicación (o la respuesta a `pregunta`) y la valida.
 * Si trae cifras que no están en el informe, repite una vez avisando de cuáles; si vuelve a fallar, lanza error.
 * Devuelve {texto, intentos}.
 */
export async function explicarConIA(r, { proveedor, clave, modelo }, pregunta = '', f = fetch) {
  const p = PROVEEDORES[proveedor];
  if (!p) throw new Error('Elige un proveedor de IA.');
  if (!clave) throw new Error('Falta la clave de la IA.');
  if (!modelo) throw new Error('Elige un modelo (pulsa «Cargar modelos»).');
  const permitidas = permitidasPara(r, pregunta);
  const mensajes = [{ rol: 'user', texto: mensajeUsuario(r, pregunta) }];
  let ultimas = [];
  for (let intento = 1; intento <= 2; intento++) {
    const texto = p.leerTexto(await pedirJSON(f, p.peticion(clave, modelo, SISTEMA, mensajes), p.nombre)).trim();
    if (!texto) throw new Error(`${p.nombre} devolvió una respuesta vacía.`);
    const v = validarCifras(texto, permitidas);
    if (v.ok) return { texto, intentos: intento };
    ultimas = v.nuevas;
    mensajes.push({ rol: 'assistant', texto }, { rol: 'user', texto: `Tu respuesta incluía cifras que NO están en los datos: ${v.nuevas.join(', ')}. Reescríbela sin ellas, usando solo cifras copiadas de los datos y sin cantidades con letra.` });
  }
  const err = new Error(`La IA escribió cifras que no están en el informe (${ultimas.join(', ')}), así que se ha descartado su respuesta. Usa la explicación automática o prueba otro modelo.`);
  err.cifras = ultimas;
  throw err;
}
