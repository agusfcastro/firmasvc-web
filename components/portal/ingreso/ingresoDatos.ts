/** Lectura, guardado, archivos y envío de la ficha de ingreso (migración 0084, api/portal/ingreso.ts). */
import { supabase } from '../supabase';
import { mensajeAmable } from '../errores';
import { BUCKET_INGRESO, MAX_ARCHIVO, type ArchivoFicha, type Ficha, type TipoArchivo } from './tipos';

export const FICHA_VACIA = (orgId: string): Ficha => ({
  organizacion_id: orgId,
  respuestas: {},
  tiene_sociedad: null,
  prioridades: [],
  estado: 'borrador',
  enviada_en: null,
  equipo_invitado: [],
  nota_firma: null,
  plan_30_dias: null,
  revisada_en: null,
  actualizado_en: new Date().toISOString(),
});

/** La ficha de la empresa, o null si todavía no se empezó. */
export async function cargarFicha(orgId: string): Promise<{ ficha: Ficha | null; archivos: ArchivoFicha[] }> {
  const sb = supabase!;
  const [f, a] = await Promise.all([
    sb.from('fichas_ingreso').select('*').eq('organizacion_id', orgId).maybeSingle(),
    sb.from('ficha_ingreso_archivos').select('*').eq('organizacion_id', orgId).order('creado_en'),
  ]);
  if (f.error) throw new Error(f.error.message);
  return { ficha: (f.data as Ficha | null) ?? null, archivos: (a.data ?? []) as ArchivoFicha[] };
}

/** Solo el estado, para el aviso de Inicio. */
export type ResumenFicha = Pick<Ficha, 'estado' | 'nota_firma' | 'prioridades' | 'revisada_en'>;

export async function estadoFicha(orgId: string): Promise<ResumenFicha | null | 'error'> {
  const { data, error } = await supabase!.from('fichas_ingreso').select('estado, nota_firma, prioridades, revisada_en').eq('organizacion_id', orgId).maybeSingle();
  if (error) return 'error';
  return (data as ResumenFicha | null) ?? null;
}

/**
 * Guarda el borrador: primero la cambia y, si todavía no existe, la crea. No usa upsert: al
 * actualizar, PostgREST reescribe también organizacion_id, que el titular no puede cambiar
 * (0084), y la base rechaza el guardado entero.
 */
export async function guardarFicha(f: Pick<Ficha, 'organizacion_id' | 'respuestas' | 'tiene_sociedad' | 'prioridades'>): Promise<string | null> {
  const sb = supabase!;
  const cambios = { respuestas: f.respuestas, tiene_sociedad: f.tiene_sociedad, prioridades: f.prioridades };
  const { data, error } = await sb.from('fichas_ingreso').update(cambios).eq('organizacion_id', f.organizacion_id).select('organizacion_id');
  if (error) return mensajeAmable(error, 'No se pudo guardar.');
  if (data?.length) return null;
  const alta = await sb.from('fichas_ingreso').insert({ organizacion_id: f.organizacion_id, ...cambios });
  // Si otra pestaña la creó recién, se vuelve a cambiar.
  if (alta.error?.code === '23505') {
    const otra = await sb.from('fichas_ingreso').update(cambios).eq('organizacion_id', f.organizacion_id);
    return otra.error ? mensajeAmable(otra.error, 'No se pudo guardar.') : null;
  }
  return alta.error ? mensajeAmable(alta.error, 'No se pudo guardar.') : null;
}

function nombreLimpio(nombre: string): string {
  return (
    nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w.-]+/g, '_')
      .slice(-80) || 'documento'
  );
}

/** Sube un archivo a la carpeta de la empresa y lo anota en la ficha. */
export async function subirArchivo(orgId: string, tipo: TipoArchivo, archivo: File): Promise<{ archivo?: ArchivoFicha; error?: string }> {
  if (archivo.size > MAX_ARCHIVO) return { error: `«${archivo.name}» pesa más de 20 MB.` };
  const sb = supabase!;
  const ruta = `${orgId}/${crypto.randomUUID()}-${nombreLimpio(archivo.name)}`;
  const { error: es } = await sb.storage.from(BUCKET_INGRESO).upload(ruta, archivo, { contentType: archivo.type || undefined, upsert: false });
  if (es) {
    return { error: /mime|not supported|type/i.test(es.message) ? `«${archivo.name}» no se puede subir. Usá PDF, Word, PowerPoint, Excel, una foto, un audio o un video.` : mensajeAmable(es, 'No se pudo subir el archivo.') };
  }
  const { data, error } = await sb
    .from('ficha_ingreso_archivos')
    .insert({ organizacion_id: orgId, tipo, ruta, nombre: archivo.name.slice(0, 200), bytes: archivo.size })
    .select('*')
    .single();
  if (error || !data) {
    await sb.storage.from(BUCKET_INGRESO).remove([ruta]);
    return { error: mensajeAmable(error, 'No se pudo guardar el archivo.') };
  }
  return { archivo: data as ArchivoFicha };
}

export async function borrarArchivo(a: ArchivoFicha): Promise<string | null> {
  const sb = supabase!;
  const { error } = await sb.from('ficha_ingreso_archivos').delete().eq('id', a.id);
  if (error) return mensajeAmable(error, 'No se pudo quitar el archivo.');
  await sb.storage.from(BUCKET_INGRESO).remove([a.ruta]);
  return null;
}

/** Enlace de descarga por un minuto. */
export async function enlaceArchivo(a: ArchivoFicha): Promise<string | null> {
  const { data } = await supabase!.storage.from(BUCKET_INGRESO).createSignedUrl(a.ruta, 60, { download: a.nombre });
  return data?.signedUrl ?? null;
}

/** Envía la ficha: la base la valida y el servidor invita al equipo. */
export async function enviarFicha(): Promise<{ ok: boolean; error?: string; invitados?: Ficha['equipo_invitado'] }> {
  const { data } = await supabase!.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: 'Tu sesión venció. Volvé a ingresar.' };
  try {
    const r = await fetch('/api/portal/ingreso', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ accion: 'enviar' }),
    });
    const j = (await r.json().catch(() => ({}))) as { error?: string; invitados?: Ficha['equipo_invitado'] };
    if (!r.ok) return { ok: false, error: j.error || `Error ${r.status}` };
    return { ok: true, invitados: j.invitados ?? [] };
  } catch {
    return { ok: false, error: 'No hay conexión con el servidor.' };
  }
}

/** Revisión de FIRMA. */
export async function revisarFicha(orgId: string, accion: 'aprobar' | 'devolver', texto: string): Promise<string | null> {
  const { error } = await supabase!.rpc('ficha_ingreso_revisar', { org: orgId, accion, texto });
  return error ? mensajeAmable(error, 'No se pudo guardar la revisión.') : null;
}

export const pesoLegible = (b: number | null): string => (b === null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);
