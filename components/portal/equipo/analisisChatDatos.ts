/**
 * Datos del análisis de los chats con Claude (migración 0083), para
 * Equipo › Atención y el informe de cada chat (AnalisisChat.tsx).
 * Las bandas y los puntos los calcula la base; acá solo se nombran.
 */
import { supabase } from '../supabase';

export type BandaAtencion = 'buena' | 'a_mejorar' | 'mala';
export type BandaLegal = 'bajo' | 'medio' | 'alto';
export type EstadoLegal = 'sin_alertas' | 'en_revision' | 'aprobado' | 'descartado';
export type GrupoChat = 'atencion' | 'compromiso' | 'promesa' | 'conflicto';
type Tono = 'bosque' | 'piedra' | 'alerta' | 'tinta';

/** Una fila de chat_analisis_listado(). */
export interface AnalisisListado {
  interaccion_id: string;
  analisis_id: string;
  estado: 'pendiente' | 'listo' | 'error';
  banda_atencion: BandaAtencion | null;
  fallas: number;
  fortalezas: number;
  estado_legal: EstadoLegal | null;
  /** Solo aprobada, salvo para FIRMA. */
  banda_legal: BandaLegal | null;
  analizado_en: string | null;
}

/** Una fila de chat_analisis_pendientes(), solo para FIRMA. */
export interface PendienteLegal {
  organizacion_id: string;
  nombre: string;
  pendientes: number;
  primero: string;
}

export interface CodigoAnalisis {
  codigo: string;
  grupo: GrupoChat;
  tipo: 'falla' | 'fortaleza' | 'riesgo';
  intensidad: number;
  peso: number;
  puntos: number;
  descartado: boolean;
}

export interface HallazgoChat {
  codigo: string;
  grupo: GrupoChat;
  de: 'equipo' | 'cliente';
  intensidad: number;
  cita: string;
  justificacion: string;
  /** Día y hora del mensaje: «lun 02/11/26 10:30». */
  cuando: string;
}

export interface DescarteChat {
  fragmento: string;
  codigo_evaluado: string;
  motivo: string;
  origen: 'modelo' | 'verificacion';
}

export interface DetalleChat {
  lectura?: string;
  lectura_legal?: string;
  pautas?: string[];
  /** Solo FIRMA, o la empresa con lo legal aprobado. */
  pautas_legales?: string[];
  hallazgos?: HallazgoChat[];
  /** Solo FIRMA. */
  descartes?: DescarteChat[];
  verificacion?: { citas_verificadas: number; citas_rechazadas: number };
  mensajes?: { equipo: number; cliente: number };
  recortado?: boolean;
}

/** Lo que devuelve chat_analisis_leer(). */
export interface AnalisisChatCompleto {
  id: string;
  interaccion_id: string;
  equipo_miembro_id: string | null;
  es_staff: boolean;
  estado: 'pendiente' | 'listo' | 'error';
  version: string;
  estado_legal: EstadoLegal | null;
  ve_legal: boolean;
  codigos: CodigoAnalisis[];
  puntos_atencion: number | null;
  banda_atencion: BandaAtencion | null;
  puntos_legal: number | null;
  banda_legal: BandaLegal | null;
  reglas: string[];
  detalle: DetalleChat | null;
  detalle_vencido: boolean;
  correcciones: { codigo: string; accion: 'descartado' | 'restaurado'; motivo: string | null; en: string }[];
  modelo: string | null;
  error: string | null;
  motivo_legal: string | null;
  creado_en: string;
  analizado_en: string | null;
  revisado_en: string | null;
  titulo: string | null;
  ocurrida_en: string | null;
}

export interface CodigoCatalogoChat {
  codigo: string;
  grupo: GrupoChat;
  tipo: 'falla' | 'fortaleza' | 'riesgo';
  de: 'equipo' | 'cliente';
  nombre: string;
}

export const BANDA_ATENCION: Record<BandaAtencion, { texto: string; corto: string; tono: Tono }> = {
  buena: { texto: 'Buena atención', corto: 'Buena', tono: 'bosque' },
  a_mejorar: { texto: 'Atención a mejorar', corto: 'A mejorar', tono: 'tinta' },
  mala: { texto: 'Mala atención', corto: 'Mala', tono: 'alerta' },
};

export const BANDA_LEGAL: Record<BandaLegal, { texto: string; corto: string; tono: Tono }> = {
  bajo: { texto: 'Riesgo legal bajo', corto: 'Bajo', tono: 'piedra' },
  medio: { texto: 'Riesgo legal medio', corto: 'Medio', tono: 'tinta' },
  alto: { texto: 'Riesgo legal alto', corto: 'Alto', tono: 'alerta' },
};

/** Las reglas de chat_analisis_puntuar(), dichas para quien lee el informe. */
export const REGLAS_CHAT: Record<string, string> = {
  A1: 'Un trato muy descortés deja la atención en mala.',
  A2: 'Un compromiso sin cumplir no deja la atención en buena.',
  L1: 'Un contracargo, un abogado o una denuncia es riesgo legal alto.',
  L2: 'Prometer un resultado a un cliente que se queja es riesgo legal alto.',
};

/** Las secciones del informe, en el orden en que se leen. */
export const SECCIONES: { clave: string; titulo: string; legal: boolean; es: (h: { grupo: GrupoChat; tipo?: string }) => boolean }[] = [
  { clave: 'fortalezas', titulo: 'Lo que hizo bien', legal: false, es: (h) => h.grupo === 'atencion' && h.tipo === 'fortaleza' },
  { clave: 'fallas', titulo: 'Lo que hay que mejorar', legal: false, es: (h) => h.grupo === 'atencion' && h.tipo === 'falla' },
  { clave: 'compromisos', titulo: 'Compromisos sin cumplir', legal: false, es: (h) => h.grupo === 'compromiso' },
  { clave: 'promesas', titulo: 'Promesas del equipo', legal: true, es: (h) => h.grupo === 'promesa' },
  { clave: 'conflicto', titulo: 'Señales de conflicto del cliente', legal: true, es: (h) => h.grupo === 'conflicto' },
];

/** Las etiquetas de un chat en el listado. FIRMA ve lo legal antes de aprobarlo. */
export function etiquetasDe(a: AnalisisListado | undefined, esStaff: boolean): { texto: string; tono: Tono }[] {
  if (!a) return [];
  if (a.estado === 'pendiente') return [{ texto: 'Analizando', tono: 'piedra' }];
  if (a.estado === 'error') return [{ texto: 'No se pudo analizar', tono: 'alerta' }];
  const lista: { texto: string; tono: Tono }[] = [];
  if (a.banda_atencion) lista.push({ texto: BANDA_ATENCION[a.banda_atencion].texto, tono: BANDA_ATENCION[a.banda_atencion].tono });
  if (a.estado_legal === 'en_revision') {
    lista.push(
      esStaff && a.banda_legal
        ? { texto: `Para revisar · riesgo ${BANDA_LEGAL[a.banda_legal].corto.toLowerCase()}`, tono: 'alerta' }
        : { texto: 'Lo legal, en revisión de FIRMA', tono: 'piedra' },
    );
  } else if (a.estado_legal === 'aprobado' && a.banda_legal) {
    lista.push({ texto: BANDA_LEGAL[a.banda_legal].texto, tono: BANDA_LEGAL[a.banda_legal].tono });
  }
  return lista;
}

const catalogos = new Map<string, Map<string, CodigoCatalogoChat>>();

/** Los nombres de los códigos de una versión del libro. Se leen una vez. */
export async function catalogoChat(version: string): Promise<Map<string, CodigoCatalogoChat>> {
  const guardado = catalogos.get(version);
  if (guardado) return guardado;
  if (!supabase) return new Map();
  const { data } = await supabase.from('chat_analisis_codigos').select('codigo, grupo, tipo, de, nombre').eq('version', version).order('orden');
  const mapa = new Map(((data as CodigoCatalogoChat[] | null) ?? []).map((c) => [c.codigo, c]));
  if (mapa.size) catalogos.set(version, mapa);
  return mapa;
}

/** El análisis que pidió abrir un aviso (?analisis=<id>). */
export const analisisDeLaDireccion = (): string | null => {
  const id = new URLSearchParams(window.location.search).get('analisis');
  // En la base es un uuid; la maqueta usa ids cortos. Lo que no existe, la base lo rechaza.
  return id && /^[\w-]{1,64}$/.test(id) ? id : null;
};

/** Saca ?analisis= de la dirección al cerrar el informe, así no se vuelve a abrir al recargar. */
export function olvidarAnalisisDeLaDireccion(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('analisis')) return;
  url.searchParams.delete('analisis');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}
