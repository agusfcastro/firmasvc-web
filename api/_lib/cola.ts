/**
 * Procesamiento de la cola de trabajos (migración 0048). Lo usan el webhook
 * de Fathom, para procesar en caliente el trabajo que acaba de encolar, y
 * /api/cola/procesar, que barre lo que quedó (pg_cron lo llama cada minuto).
 * Corre con la clave de servicio: la cola no es de ningún usuario.
 * Cada tipo de trabajo es una función que recibe el payload (solo ids). Si
 * lanza un error, el trabajo vuelve a la cola con una espera creciente.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { analizarLlamada, type DatosAnalisis } from './analisis/analizar.js';
import { analizarChat, type DatosChat } from './analisis/chat.js';
import { registrarCorrida } from './ia/registro.js';
import { versionAnalizador, versionAnalizadorChat } from './ia/versiones.js';
import { enviarPush } from './push.js';
import { costoEstimado } from './tina/precios.js';

export interface Trabajo {
  id: number;
  organizacion_id: string | null;
  tipo: string;
  payload: Record<string, unknown>;
  intentos: number;
  max_intentos: number;
}

type Procesador = (sb: SupabaseClient, payload: Record<string, unknown>, trabajo: Trabajo) => Promise<void>;

const PROCESADORES: Record<string, Procesador> = {
  // Cruza los mails de la llamada con el equipo y los clientes del CRM.
  async interaccion_vincular(sb, payload) {
    const { error } = await sb.rpc('interaccion_vincular', { p_interaccion: payload.interaccion_id });
    if (error) throw new Error(error.message);
  },

  // Analiza una llamada con Claude (migración 0067, api/_lib/analisis). Si el
  // análisis ya no está pendiente, no hace nada. En el último intento, un
  // error queda anotado en el análisis para que se vea en el portal.
  async interaccion_analizar(sb, payload, trabajo) {
    const id = String(payload.analisis_id ?? '');
    const { data, error } = await sb.rpc('analisis_contenido', { p_analisis: id });
    if (error) throw new Error(error.message);
    const datos = data as (DatosAnalisis & { sin_contenido?: boolean }) | null;
    if (!datos) return;
    if (datos.sin_contenido) {
      await sb.rpc('analisis_error', { p_analisis: id, p_error: 'La llamada ya no tiene la transcripción guardada.' });
      return;
    }
    // Auditoría de la IA (0074): la corrida queda anotada, salga bien o mal. El análisis ya lo revisa FIRMA antes de mostrarlo.
    const inicio = Date.now();
    const corrida = {
      agente: 'analisis_venta' as const,
      versionPrompt: versionAnalizador(datos.version),
      organizacionId: trabajo.organizacion_id,
      referencia: { tabla: 'interaccion_analisis' as const, id },
      revision: 'sin_revision' as const,
    };
    try {
      const resultado = await analizarLlamada(datos);
      const { error: e } = await sb.rpc('analisis_guardar', { p_analisis: id, p_resultado: resultado });
      if (e) throw new Error(e.message);
      await registrarCorrida(sb, {
        ...corrida,
        agente: resultado.etapa === 'venta' ? 'analisis_venta' : 'analisis_clasificacion',
        modelo: resultado.modelo,
        tokensEntrada: resultado.tokens_entrada,
        tokensSalida: resultado.tokens_salida,
        costoUsd: costoEstimado(resultado.modelo, resultado.tokens_entrada, resultado.tokens_salida),
        duracionMs: Date.now() - inicio,
      });
    } catch (e) {
      await registrarCorrida(sb, { ...corrida, duracionMs: Date.now() - inicio, error: e instanceof Error ? e.message : String(e) });
      if (trabajo.intentos >= trabajo.max_intentos) {
        await sb.rpc('analisis_error', { p_analisis: id, p_error: e instanceof Error ? e.message : String(e) });
      }
      throw e;
    }
  },

  // Análisis de un chat de WhatsApp (0083). La atención la ve quien lidera
  // apenas termina; si hay algo legal, le avisa a FIRMA para que lo revise.
  async chat_analizar(sb, payload, trabajo) {
    const id = String(payload.analisis_id ?? '');
    const { data, error } = await sb.rpc('chat_analisis_contenido', { p_analisis: id });
    if (error) throw new Error(error.message);
    const datos = data as (DatosChat & { sin_contenido?: boolean }) | null;
    if (!datos) return;
    if (datos.sin_contenido) {
      await sb.rpc('chat_analisis_error', { p_analisis: id, p_error: 'El chat ya no tiene los mensajes guardados.' });
      return;
    }
    // Auditoría de la IA (0074). La atención llega a la empresa sin pasar por FIRMA, así que la corrida queda para revisar.
    const inicio = Date.now();
    const corrida = {
      agente: 'chat_analisis' as const,
      versionPrompt: versionAnalizadorChat(datos.version),
      organizacionId: trabajo.organizacion_id,
      referencia: { tabla: 'chat_analisis' as const, id },
      revision: 'pendiente' as const,
    };
    let guardado: { estado_legal: string; banda_legal: string | null; organizacion_id: string };
    try {
      const resultado = await analizarChat(datos);
      const { data: g, error: e } = await sb.rpc('chat_analisis_guardar', { p_analisis: id, p_resultado: resultado });
      if (e) throw new Error(e.message);
      guardado = g as typeof guardado;
      if (resultado.modelo) {
        await registrarCorrida(sb, {
          ...corrida,
          modelo: resultado.modelo,
          tokensEntrada: resultado.tokens_entrada,
          tokensSalida: resultado.tokens_salida,
          costoUsd: costoEstimado(resultado.modelo, resultado.tokens_entrada, resultado.tokens_salida),
          duracionMs: Date.now() - inicio,
        });
      }
    } catch (e) {
      await registrarCorrida(sb, { ...corrida, duracionMs: Date.now() - inicio, error: e instanceof Error ? e.message : String(e) });
      if (trabajo.intentos >= trabajo.max_intentos) {
        await sb.rpc('chat_analisis_error', { p_analisis: id, p_error: e instanceof Error ? e.message : String(e) });
      }
      throw e;
    }

    if (guardado?.estado_legal !== 'en_revision') return;
    // Al responsable de FIRMA de la empresa o, si no tiene, a todo el equipo de FIRMA.
    const { data: org } = await sb.from('organizaciones').select('nombre, responsable_id').eq('id', guardado.organizacion_id).maybeSingle();
    let paraFirma: string[] = org?.responsable_id ? [org.responsable_id as string] : [];
    if (!paraFirma.length) {
      const { data: admins } = await sb.from('perfiles').select('id').eq('rol', 'admin').eq('activo', true);
      paraFirma = (admins ?? []).map((a: { id: string }) => a.id);
    }
    await enviarPush(sb, paraFirma, {
      titulo: guardado.banda_legal === 'alto' ? 'Chat con riesgo legal alto' : 'Chat para revisar',
      cuerpo: `${org?.nombre ?? 'Una empresa'} · un chat del equipo tiene promesas o señales de conflicto para revisar.`,
      url: `/portal/equipo/atencion?empresa=${guardado.organizacion_id}&analisis=${id}`,
      etiqueta: `chat-analisis-${id}`,
    }).catch(() => 0);
  },

};

export function clienteServicio(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return null;
  return createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Procesa un trabajo ya tomado y lo cierra. true si terminó bien. */
export async function procesarTrabajo(sb: SupabaseClient, t: Trabajo): Promise<boolean> {
  try {
    const procesador = PROCESADORES[t.tipo];
    if (!procesador) throw new Error(`No hay procesador para el tipo ${t.tipo}.`);
    await procesador(sb, t.payload ?? {}, t);
    await sb.rpc('cola_terminar', { p_id: t.id });
    return true;
  } catch (e) {
    await sb.rpc('cola_fallar', { p_id: t.id, p_error: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

/**
 * Toma y procesa trabajos hasta vaciar la cola o pasar el tiempo. Con id,
 * solo ese trabajo (si otro procesador ya lo tomó, no hace nada).
 * De a uno y con 5 minutos de reserva: un análisis de llamada puede tardar
 * un par de minutos y no tiene que quedar otro trabajo reservado esperando.
 * Pasado el tiempo no toma más, pero termina el que tiene entre manos.
 */
export async function procesarCola(sb: SupabaseClient, opciones: { id?: number; hastaMs?: number } = {}): Promise<{ hechos: number; fallidos: number }> {
  const limite = Date.now() + (opciones.hastaMs ?? 40_000);
  let hechos = 0;
  let fallidos = 0;
  do {
    const { data, error } = await sb.rpc('cola_tomar', { p_cantidad: 1, p_segundos: 300, p_id: opciones.id ?? null });
    if (error) throw new Error(error.message);
    const trabajos = (data as Trabajo[] | null) ?? [];
    if (!trabajos.length) break;
    for (const t of trabajos) {
      if (await procesarTrabajo(sb, t)) hechos++;
      else fallidos++;
    }
  } while (!opciones.id && Date.now() < limite);
  return { hechos, fallidos };
}
