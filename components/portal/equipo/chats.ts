/**
 * Atención por WhatsApp (migración 0082). Lee el chat que da WhatsApp con
 * «Exportar chat» (el .txt, o el .zip con el _chat.txt adentro), en el
 * navegador, y arma lo que recibe chat_registrar(). Las métricas las
 * calcula la base (chat_medir): acá solo se leen los mensajes.
 *
 * Formatos que entiende, en español o en inglés:
 *   Android  02/11/26, 10:05 - Ana: Hola
 *   iPhone   [02/11/26, 10:05:33] Ana: Hola      (también con «a. m.» y «p. m.»)
 * Un renglón sin fecha sigue al mensaje anterior. Los avisos del sistema
 * (cifrado, cambios de número) no tienen autor y se descartan.
 */
import { unzipSync, strFromU8 } from 'fflate';

export type TipoMensaje = 'texto' | 'audio' | 'imagen' | 'video' | 'documento' | 'otro';

export interface MensajeLeido {
  /** Fecha y hora tal como la escribe el archivo, sin zona. */
  local: { a: number; m: number; d: number; h: number; mi: number; s: number };
  autor: string;
  tipo: TipoMensaje;
  texto: string;
}

export interface ChatLeido {
  mensajes: MensajeLeido[];
  /** Autores por cantidad de mensajes, de más a menos. */
  autores: { nombre: string; mensajes: number }[];
  formatoFecha: 'dmy' | 'mdy';
  /** Con quién es el chat según el nombre del archivo, si lo dice. */
  contactoDelArchivo: string | null;
  renglonesSinLeer: number;
}

/** Qué es cada autor: la persona del equipo (con su id), el cliente o nadie (se descarta). */
export type Rol = { tipo: 'equipo'; miembro: string } | { tipo: 'cliente' } | { tipo: 'ignorar' };

export const ZONAS: { valor: string; texto: string }[] = [
  { valor: 'America/Argentina/Buenos_Aires', texto: 'Argentina' },
  { valor: 'America/Lima', texto: 'Perú' },
  { valor: 'America/Bogota', texto: 'Colombia' },
  { valor: 'America/Mexico_City', texto: 'México (centro)' },
  { valor: 'America/New_York', texto: 'Estados Unidos (este)' },
  { valor: 'America/Chicago', texto: 'Estados Unidos (centro)' },
  { valor: 'America/Los_Angeles', texto: 'Estados Unidos (oeste)' },
  { valor: 'Europe/Madrid', texto: 'España' },
];

const LARGO_MAXIMO = 6000;
/** Tope del archivo: un chat exportado «Sin archivos» pesa unos pocos MB. Más es que vino con fotos y audios. */
export const MAX_ARCHIVO_CHAT = 50 * 1024 * 1024;
/** Tope de mensajes por subida. Es el mismo que pone la base en chat_registrar(). */
export const MAX_MENSAJES_CHAT = 20000;
const INVISIBLES = /[‎‏‪-‮⁦-⁩﻿]/g;
const ESPACIOS = /[   ]/g;
// [fecha, hora] o fecha, hora -
const RENGLON = /^\[?(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?\s?(?:m\.?)?\s*(?:\]\s*|-\s+)(.*)$/i;

function limpiar(renglon: string): string {
  return renglon.replace(INVISIBLES, '').replace(ESPACIOS, ' ').replace(/\r$/, '');
}

export function tipoDe(texto: string): TipoMensaje {
  const t = texto.toLowerCase();
  if (/audio omitido|audio omitted|\.opus\b|ptt-|-audio-|\.m4a\b/.test(t)) return 'audio';
  if (/imagen omitida|image omitted|-photo-|\.(jpe?g|png|webp)\b|sticker omitido|sticker omitted/.test(t)) return 'imagen';
  if (/video omitido|video omitted|-video-|\.mp4\b/.test(t)) return 'video';
  if (/documento omitido|document omitted|\.(pdf|docx?|xlsx?)\b/.test(t)) return 'documento';
  if (/multimedia omitido|media omitted|<adjunto:|<attached:/.test(t)) return 'otro';
  return 'texto';
}

function contactoDe(nombreArchivo: string | undefined): string | null {
  if (!nombreArchivo) return null;
  const base = nombreArchivo.replace(/\.(txt|zip)$/i, '').trim();
  const m = base.match(/^(?:Chat de WhatsApp con|WhatsApp Chat with|WhatsApp Chat -|Chat de WhatsApp -)\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/** Lee el texto de una exportación. */
export function leerChat(texto: string, nombreArchivo?: string): ChatLeido {
  const crudos: { p: number[]; ampm: string | undefined; resto: string }[] = [];
  let sinLeer = 0;
  for (const linea of texto.split('\n').map(limpiar)) {
    const m = linea.match(RENGLON);
    if (m) {
      crudos.push({ p: m.slice(1, 7).map((x) => (x === undefined ? 0 : Number(x))), ampm: m[7]?.toLowerCase(), resto: m[8] });
    } else if (crudos.length) {
      crudos[crudos.length - 1].resto += `\n${linea}`;
    } else if (linea.trim()) {
      sinLeer++;
    }
  }

  // Día y mes: si algún primer número pasa de 12 es día/mes; si lo pasa el segundo, mes/día. Si no, día/mes.
  const formatoFecha: 'dmy' | 'mdy' = crudos.some((c) => c.p[0] > 12) ? 'dmy' : crudos.some((c) => c.p[1] > 12) ? 'mdy' : 'dmy';

  const mensajes: MensajeLeido[] = [];
  for (const c of crudos) {
    const sep = c.resto.indexOf(': ');
    if (sep <= 0 || sep > 80) continue; // aviso del sistema, sin autor
    const autor = c.resto.slice(0, sep).trim();
    let cuerpo = c.resto.slice(sep + 2).trim();
    if (/^(se eliminó este mensaje|eliminaste este mensaje|this message was deleted|you deleted this message)\.?$/i.test(cuerpo)) continue;
    const [x, y, anio, hora, mi, s] = c.p;
    const [d, mes] = formatoFecha === 'dmy' ? [x, y] : [y, x];
    let h = hora;
    if (c.ampm === 'p' && h < 12) h += 12;
    if (c.ampm === 'a' && h === 12) h = 0;
    const tipo = tipoDe(cuerpo);
    if (tipo !== 'texto') cuerpo = '';
    mensajes.push({
      local: { a: anio < 100 ? 2000 + anio : anio, m: mes, d, h, mi, s },
      autor,
      tipo,
      texto: cuerpo.slice(0, LARGO_MAXIMO),
    });
  }

  const cuenta = new Map<string, number>();
  for (const m of mensajes) cuenta.set(m.autor, (cuenta.get(m.autor) ?? 0) + 1);
  const autores = [...cuenta.entries()].map(([nombre, n]) => ({ nombre, mensajes: n })).sort((a, b) => b.mensajes - a.mensajes);
  return { mensajes, autores, formatoFecha, contactoDelArchivo: contactoDe(nombreArchivo), renglonesSinLeer: sinLeer };
}

/** Lee el archivo que se subió: el .txt o el .zip con el chat adentro. */
export async function leerArchivo(archivo: File): Promise<ChatLeido> {
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  let texto: string;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const zip = unzipSync(bytes, { filter: (f) => /\.txt$/i.test(f.name) });
    const nombres = Object.keys(zip);
    const elegido = nombres.find((n) => /_chat\.txt$/i.test(n)) ?? nombres.find((n) => /whatsapp/i.test(n)) ?? nombres[0];
    if (!elegido) throw new Error('El .zip no trae el chat. Exportalo de nuevo desde WhatsApp.');
    texto = strFromU8(zip[elegido]);
  } else {
    texto = new TextDecoder('utf-8').decode(bytes);
  }
  const chat = leerChat(texto, archivo.name);
  if (!chat.mensajes.length) throw new Error('No encontramos mensajes en el archivo. Tiene que ser el que da WhatsApp con «Exportar chat».');
  return chat;
}

/** Diferencia en minutos entre la zona y UTC en ese instante. */
function desfase(utc: number, zona: string): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utc));
  const v = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? 0);
  return (Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second')) - utc) / 60000;
}

/** La hora del archivo, leída en esa zona, como fecha ISO en UTC. */
export function aIso(l: MensajeLeido['local'], zona: string): string {
  const pared = Date.UTC(l.a, l.m - 1, l.d, l.h, l.mi, l.s);
  let utc = pared - desfase(pared, zona) * 60000;
  utc = pared - desfase(utc, zona) * 60000; // por si el cambio de horario cae justo en el medio
  return new Date(utc).toISOString();
}

/** Lo que recibe chat_registrar(). Los autores marcados «ignorar» no se mandan. */
export function armarContenido(chat: ChatLeido, roles: Record<string, Rol>, zona: string, contacto: string) {
  const mensajes = chat.mensajes
    .filter((m) => roles[m.autor] && roles[m.autor].tipo !== 'ignorar')
    .map((m) => {
      const r = roles[m.autor];
      return {
        en: aIso(m.local, zona),
        de: r.tipo === 'equipo' ? 'equipo' : 'cliente',
        ...(r.tipo === 'equipo' ? { miembro: r.miembro } : {}),
        tipo: m.tipo,
        texto: m.texto,
      };
    });
  return { contacto: contacto.trim(), zona, mensajes };
}

/** «Hace 2 h 15 min», «45 min», «3 días». */
export function duracionCorta(seg: number | null | undefined): string {
  if (seg === null || seg === undefined) return '—';
  if (seg < 60) return `${Math.max(0, Math.round(seg))} s`;
  const min = Math.round(seg / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return min % 60 && h < 10 ? `${h} h ${min % 60} min` : `${h} h`;
  return `${Math.round(h / 24)} días`;
}

/** Porcentaje entero, o «—» sin base. */
export function porcentaje(parte: number, total: number): string {
  return total > 0 ? `${Math.round((parte / total) * 100)}%` : '—';
}

export interface ResumenChats {
  equipo_miembro_id: string | null;
  chats: number;
  clientes: number;
  mensajes_equipo: number;
  mensajes_cliente: number;
  audios_equipo: number;
  turnos_cliente: number;
  turnos_en_horario: number;
  respondidos: number;
  en_meta: number;
  sin_respuesta: number;
  respondidos_tarde: number;
  seguimientos: number;
  iniciados_por_equipo: number;
  mediana_seg: number | null;
  p90_seg: number | null;
}

export interface AjustesChats {
  zona: string;
  hora_desde: number;
  hora_hasta: number;
  dias: number[];
  meta_respuesta_min: number;
  sin_respuesta_horas: number;
  seguimiento_horas: number;
}

export interface MetricaChat {
  interaccion_id: string;
  equipo_miembro_id: string | null;
  desde: string;
  hasta: string;
  mensajes_equipo: number;
  mensajes_cliente: number;
  turnos_cliente_en_horario: number;
  en_meta: number;
  esperas_seg: number[];
  primera_respuesta_seg: number | null;
  sin_respuesta: number;
  seguimientos: number;
  termina_en: 'equipo' | 'cliente' | null;
}

/** Mediana de una lista de segundos (como percentile_cont de la base). */
export function mediana(xs: number[]): number | null {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const i = (o.length - 1) / 2;
  return Math.round((o[Math.floor(i)] + o[Math.ceil(i)]) / 2);
}
