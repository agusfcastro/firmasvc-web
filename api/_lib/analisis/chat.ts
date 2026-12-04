/**
 * Análisis de un chat de WhatsApp con Claude (migración 0083). Lo llama el
 * procesador chat_analizar de la cola (api/_lib/cola.ts).
 *   1. Arma el chat que ve el modelo (regla 8 de CLAUDE.md): cada mensaje
 *      con su día y hora y un rol en lugar del nombre (Equipo o Cliente).
 *      Los nombres del equipo, del cliente y de la empresa que aparecen en
 *      los mensajes se reemplazan, y se sacan mails y teléfonos. Si el chat
 *      es muy largo, se queda lo más reciente.
 *   2. Lo codifica con el libro de códigos (docs/ANALIZADOR_CHATS.md) y
 *      salida estructurada.
 *   3. Verifica cada cita: tiene que estar textual en un mensaje de quien
 *      corresponde (un código del equipo, en lo que escribió el equipo). La
 *      que no aparece pasa a descartes y no cuenta.
 *   4. Devuelve lo que guarda chat_analisis_guardar(): los códigos sin texto,
 *      que la base puntúa, y el informe, que la base cifra.
 * El puntaje no se calcula acá: lo hace la base (chat_analisis_puntuar).
 */
import { cliente, pedirJson } from './analizar.js';
import { promptDelAnalizadorDeChats } from './prompt.js';
import { contarPalabras, sinContacto, ubicarCita, type Linea, type Transcripcion } from './transcripcion.js';

export const MODELO_CHATS = 'claude-opus-5-5';
const MAXIMO_CARACTERES = 120_000;
const ZONA_POR_DEFECTO = 'America/Argentina/Buenos_Aires';

type Grupo = 'atencion' | 'compromiso' | 'promesa' | 'conflicto';
type De = 'equipo' | 'cliente';

/** El libro chat-1.0 (tabla chat_analisis_codigos). Los pesos no: los aplica la base. */
export const CODIGOS_CHAT: Record<string, { grupo: Grupo; de: De }> = {
  AT1: { grupo: 'atencion', de: 'equipo' },
  AT2: { grupo: 'atencion', de: 'equipo' },
  AT3: { grupo: 'atencion', de: 'equipo' },
  AT4: { grupo: 'atencion', de: 'equipo' },
  AF1: { grupo: 'atencion', de: 'equipo' },
  AF2: { grupo: 'atencion', de: 'equipo' },
  AF3: { grupo: 'atencion', de: 'equipo' },
  CO1: { grupo: 'compromiso', de: 'equipo' },
  CO2: { grupo: 'compromiso', de: 'cliente' },
  PR1: { grupo: 'promesa', de: 'equipo' },
  PR2: { grupo: 'promesa', de: 'equipo' },
  PR3: { grupo: 'promesa', de: 'equipo' },
  PR4: { grupo: 'promesa', de: 'equipo' },
  PR5: { grupo: 'promesa', de: 'equipo' },
  PR6: { grupo: 'promesa', de: 'equipo' },
  CF1: { grupo: 'conflicto', de: 'cliente' },
  CF2: { grupo: 'conflicto', de: 'cliente' },
  CF3: { grupo: 'conflicto', de: 'cliente' },
  CF4: { grupo: 'conflicto', de: 'cliente' },
  CF5: { grupo: 'conflicto', de: 'cliente' },
  CF6: { grupo: 'conflicto', de: 'cliente' },
};
const LEGAL: Grupo[] = ['promesa', 'conflicto'];

export interface MensajeChat {
  en: string;
  de: De;
  miembro?: string | null;
  tipo?: string | null;
  texto?: string | null;
}

export interface ContenidoChat {
  formato?: string;
  contacto?: string | null;
  zona?: string | null;
  mensajes?: MensajeChat[];
}

/** Lo que devuelve chat_analisis_contenido(). */
export interface DatosChat {
  analisis_id: string;
  version: string;
  organizacion_id: string;
  ocurrida_en: string;
  contenido: ContenidoChat;
  equipo: { id: string; nombre: string | null }[];
  cliente: string | null;
  empresa: string | null;
}

/** Lo que recibe chat_analisis_guardar(). */
export interface ResultadoChat {
  codigos: { codigo: string; intensidad: number }[];
  detalle: Record<string, unknown>;
  modelo: string;
  tokens_entrada: number;
  tokens_salida: number;
}

export interface LineaChat extends Linea {
  de: De;
  /** Día y hora en la zona del chat, como la ve el modelo: «lun 02/11/26 10:30». */
  cuando: string;
}

export interface ChatArmado {
  lineas: LineaChat[];
  /** Lo que se le manda al modelo. */
  texto: string;
  mensajesEquipo: number;
  mensajesCliente: number;
  /** Mensajes con texto de cada lado (un audio sin texto no cuenta). */
  conTextoEquipo: number;
  conTextoCliente: number;
  personasEquipo: number;
  recortado: boolean;
  desde: string | null;
  hasta: string | null;
  zona: string;
  /** Aplica los mismos reemplazos a otro texto. */
  seudonimizar: (s: string) => string;
}

const bajo = (s: string) => s.normalize('NFC').trim().toLowerCase();
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function formatoFecha(zona: string): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: zona,
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return formatoFecha(ZONA_POR_DEFECTO);
  }
}

/** «lun 02/11/26 10:30», sin depender del formato que arme cada versión de Intl. */
function cuando(f: Intl.DateTimeFormat, en: string): string {
  const fecha = new Date(en);
  if (Number.isNaN(fecha.getTime())) return '';
  const p = Object.fromEntries(f.formatToParts(fecha).map((x) => [x.type, x.value]));
  const dia = String(p.weekday ?? '').replace('.', '').slice(0, 3);
  return `${dia} ${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`.trim();
}

const MEDIOS: Record<string, string> = { audio: '[audio]', imagen: '[imagen]', video: '[video]', documento: '[documento]', otro: '[adjunto]' };

/** Los mensajes que cuentan, en orden. */
const ordenados = (contenido: ContenidoChat): MensajeChat[] =>
  (Array.isArray(contenido.mensajes) ? contenido.mensajes : [])
    .filter((m) => m && (m.de === 'equipo' || m.de === 'cliente') && typeof m.en === 'string')
    .sort((a, b) => a.en.localeCompare(b.en));

export function armarChat(contenido: ContenidoChat, equipo: { id: string; nombre: string | null }[], nombres: { cliente?: string | null; empresa?: string | null }): ChatArmado {
  const zona = contenido.zona || ZONA_POR_DEFECTO;
  const f = formatoFecha(zona);
  const mensajes = ordenados(contenido);

  // Cada persona del equipo, en el orden en que escribe por primera vez.
  const orden: string[] = [];
  for (const m of mensajes) if (m.de === 'equipo' && !orden.includes(m.miembro ?? '')) orden.push(m.miembro ?? '');
  const etiquetaEquipo = (miembro: string | null | undefined) => (orden.length > 1 ? `Equipo ${orden.indexOf(miembro ?? '') + 1}` : 'Equipo');

  // Nombres a reemplazar dentro de los mensajes: los más largos primero.
  const reemplazos = new Map<string, string>();
  const agregar = (n: string | null | undefined, marca: string) => {
    const t = (n ?? '').trim();
    if (t.length < 3) return;
    if (!reemplazos.has(bajo(t))) reemplazos.set(bajo(t), marca);
    const primero = t.split(/\s+/)[0];
    if (primero.length >= 3 && primero !== t && !reemplazos.has(bajo(primero))) reemplazos.set(bajo(primero), marca);
  };
  agregar(contenido.contacto, '[cliente]');
  agregar(nombres.cliente, '[cliente]');
  for (const e of equipo) agregar(e.nombre, '[equipo]');
  agregar(nombres.empresa, '[empresa]');
  const patrones = [...reemplazos.entries()]
    .sort((a, b) => b[0].length - a[0].length)
    .map(([n, marca]) => [new RegExp(`(?<![\\p{L}\\p{N}])${escapar(n)}(?![\\p{L}\\p{N}])`, 'giu'), marca] as const);
  const seudonimizar = (s: string) => patrones.reduce((t, [re, marca]) => t.replace(re, marca), sinContacto(s));

  const lineas: LineaChat[] = mensajes.map((m) => {
    const limpio = seudonimizar(String(m.texto ?? '').trim().replace(/\s+/g, ' '));
    const medio = MEDIOS[m.tipo ?? 'texto'];
    return {
      de: m.de,
      rol: m.de === 'equipo' ? 'vendedor' : 'prospecto',
      etiqueta: m.de === 'equipo' ? etiquetaEquipo(m.miembro) : 'Cliente',
      segundo: null,
      cuando: cuando(f, m.en),
      texto: medio ? `${medio}${limpio ? ` ${limpio}` : ''}` : limpio,
    };
  });

  // Si no entra todo, se queda lo más reciente.
  const filas: string[] = [];
  let largo = 0;
  let recortado = false;
  for (let i = lineas.length - 1; i >= 0; i--) {
    const l = lineas[i];
    if (!l.texto) continue;
    const fila = `[${l.cuando || '--'}] ${l.etiqueta}: ${l.texto}`;
    if (largo + fila.length + 1 > MAXIMO_CARACTERES) {
      recortado = true;
      break;
    }
    filas.push(fila);
    largo += fila.length + 1;
  }
  filas.reverse();

  const conTexto = (de: De) => lineas.filter((l) => l.de === de && contarPalabras(l.texto.replace(/^\[[^\]]*\]/, '')) > 0).length;
  return {
    lineas,
    texto: filas.join('\n'),
    mensajesEquipo: lineas.filter((l) => l.de === 'equipo').length,
    mensajesCliente: lineas.filter((l) => l.de === 'cliente').length,
    conTextoEquipo: conTexto('equipo'),
    conTextoCliente: conTexto('cliente'),
    personasEquipo: orden.length,
    recortado,
    desde: lineas[0]?.cuando ?? null,
    hasta: lineas[lineas.length - 1]?.cuando ?? null,
    zona,
    seudonimizar,
  };
}

/**
 * El chat para un caso de prueba de Calidad de la IA (api/admin/ia.ts): los
 * mismos mensajes que vio el modelo, con los nombres reemplazados y cada
 * persona del equipo como m1, m2…, así el evaluador arma el mismo chat.
 */
export function chatParaCaso(
  contenido: ContenidoChat,
  equipo: { id: string; nombre: string | null }[],
  nombres: { cliente?: string | null; empresa?: string | null },
): { contenido: ContenidoChat; recortado: boolean } {
  const chat = armarChat(contenido, equipo, nombres);
  const ids = new Map<string, string>();
  const idDe = (miembro: string | null | undefined) => {
    const k = miembro ?? '';
    if (!ids.has(k)) ids.set(k, `m${ids.size + 1}`);
    return ids.get(k)!;
  };
  return {
    contenido: {
      zona: chat.zona,
      mensajes: ordenados(contenido).map((m) => ({
        en: m.en,
        de: m.de,
        ...(m.de === 'equipo' ? { miembro: idDe(m.miembro) } : {}),
        tipo: m.tipo ?? 'texto',
        texto: chat.seudonimizar(String(m.texto ?? '').trim().replace(/\s+/g, ' ')),
      })),
    },
    recortado: chat.recortado,
  };
}

/** Saca la marca de tiempo y la etiqueta que a veces copia el modelo al principio de la cita. */
const sinEtiqueta = (cita: string) =>
  String(cita ?? '')
    .replace(/^\s*\[[^\]]*\]\s*/, '')
    .replace(/^\s*(equipo|cliente)(\s*\d+)?\s*:\s*/i, '');

/** El mensaje donde está la cita, entre los de ese lado del chat, o null. */
export function ubicarCitaChat(chat: ChatArmado, cita: string, de: De): LineaChat | null {
  const t: Transcripcion = {
    lineas: chat.lineas,
    texto: chat.texto,
    hablantes: [],
    palabrasProspecto: 0,
    rolesClaros: true,
    recortada: chat.recortado,
    seudonimizar: (s) => s,
  };
  return ubicarCita(t, sinEtiqueta(cita), [de === 'equipo' ? 'vendedor' : 'prospecto']) as LineaChat | null;
}

interface Hallazgo {
  codigo: string;
  intensidad: 1 | 2;
  cita: string;
  justificacion: string;
}
interface Descarte {
  fragmento: string;
  codigo_evaluado: string;
  motivo: string;
}
interface SalidaChat {
  lectura: string;
  lectura_legal: string;
  pautas: string[];
  pautas_legales: string[];
  hallazgos: Hallazgo[];
  descartes: Descarte[];
}

const texto = { type: 'string' };
const objeto = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const lista = (items: unknown) => ({ type: 'array', items });

const ESQUEMA_CHAT = objeto({
  lectura: texto,
  lectura_legal: texto,
  pautas: lista(texto),
  pautas_legales: lista(texto),
  hallazgos: lista(
    objeto({
      codigo: { type: 'string', enum: Object.keys(CODIGOS_CHAT) },
      intensidad: { type: 'integer', enum: [1, 2] },
      cita: texto,
      justificacion: texto,
    }),
  ),
  descartes: lista(objeto({ fragmento: texto, codigo_evaluado: texto, motivo: texto })),
});

function encabezado(d: DatosChat, chat: ChatArmado): string {
  const filas = [
    `Período del chat: ${chat.desde ?? 'sin fecha'} a ${chat.hasta ?? 'sin fecha'} (hora de ${chat.zona})`,
    `Mensajes: ${chat.mensajesEquipo} del equipo${chat.personasEquipo > 1 ? ` (${chat.personasEquipo} personas)` : ''} y ${chat.mensajesCliente} del cliente`,
    chat.recortado ? 'Atención: el chat es muy largo y se dejaron solo los mensajes más recientes. Analizá lo que hay.' : null,
  ].filter(Boolean);
  return `${filas.join('\n')}\n\nChat:\n\n${chat.texto}`;
}

export async function analizarChat(d: DatosChat): Promise<ResultadoChat> {
  const chat = armarChat(d.contenido ?? {}, d.equipo ?? [], { cliente: d.cliente, empresa: d.empresa });
  const base = {
    version: d.version,
    mensajes: { equipo: chat.mensajesEquipo, cliente: chat.mensajesCliente },
    recortado: chat.recortado,
  };

  if (!chat.conTextoEquipo || !chat.conTextoCliente) {
    return {
      codigos: [],
      detalle: {
        ...base,
        lectura: 'El chat no tiene mensajes escritos de los dos lados, así que no hay nada para analizar.',
        lectura_legal: '',
        pautas: [],
        pautas_legales: [],
        hallazgos: [],
        descartes: [],
      },
      modelo: '',
      tokens_entrada: 0,
      tokens_salida: 0,
    };
  }

  const r = await pedirJson<SalidaChat>(cliente(), {
    modelo: MODELO_CHATS,
    sistema: promptDelAnalizadorDeChats(),
    usuario: encabezado(d, chat),
    esquema: ESQUEMA_CHAT,
    maxTokens: 8000,
    esfuerzo: 'medium',
  });
  const s = r.datos;

  // Verificación de las citas: textual, y del lado del chat que pide el código.
  const descartes: (Descarte & { origen: 'modelo' | 'verificacion' })[] = (s.descartes ?? []).map((x) => ({ ...x, origen: 'modelo' }));
  const hallazgos: (Hallazgo & { grupo: Grupo; de: De; cuando: string })[] = [];
  let rechazadas = 0;
  for (const h of s.hallazgos ?? []) {
    const def = CODIGOS_CHAT[h.codigo];
    if (!def) continue;
    const linea = ubicarCitaChat(chat, h.cita, def.de);
    if (!linea) {
      rechazadas++;
      descartes.push({
        fragmento: h.cita,
        codigo_evaluado: h.codigo,
        motivo: `La cita no aparece textual en lo que escribió ${def.de === 'equipo' ? 'el equipo' : 'el cliente'}. El sistema no la tomó.`,
        origen: 'verificacion',
      });
      continue;
    }
    hallazgos.push({
      codigo: h.codigo,
      intensidad: h.intensidad === 2 ? 2 : 1,
      cita: sinEtiqueta(h.cita).trim(),
      justificacion: h.justificacion,
      grupo: def.grupo,
      de: def.de,
      cuando: linea.cuando,
    });
  }
  const hayLegal = hallazgos.some((h) => LEGAL.includes(h.grupo));

  return {
    codigos: hallazgos.map((h) => ({ codigo: h.codigo, intensidad: h.intensidad })),
    detalle: {
      ...base,
      lectura: s.lectura,
      // Sin un hallazgo legal verificado, lo legal no tiene en qué apoyarse.
      lectura_legal: hayLegal ? s.lectura_legal : '',
      pautas: (s.pautas ?? []).slice(0, 3),
      pautas_legales: hayLegal ? (s.pautas_legales ?? []).slice(0, 2) : [],
      hallazgos,
      descartes,
      verificacion: { citas_verificadas: hallazgos.length, citas_rechazadas: rechazadas },
      modelos: [r.modelo],
    },
    modelo: r.modelo,
    tokens_entrada: r.uso.entrada,
    tokens_salida: r.uso.salida,
  };
}
