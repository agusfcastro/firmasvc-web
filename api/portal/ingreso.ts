/**
 * Envío de la ficha de ingreso «Contanos tu negocio» (Vercel Function, migración 0084).
 * La llama el titular de la empresa desde el portal.
 *
 * POST /api/portal/ingreso  { accion: 'enviar' }
 *   1. Con el token del titular, ficha_ingreso_enviar() valida la ficha y la deja en
 *      revisión de FIRMA. Si algo falta, devuelve el mensaje de la base y no se envía.
 *   2. Con la clave de servicio, invita al portal a cada persona del equipo que cargó,
 *      con el mismo mail de bienvenida que las invitaciones de Administración:
 *        Account Manager → csm, closer → closer, setter → setter, otro → setter
 *        (lo mínimo, solo protocolos y Equipo) con su cargo escrito a mano.
 *      Quien ya tiene cuenta no se toca: si es de esta empresa queda como ya invitado y,
 *      si es de otra, FIRMA lo suma a mano. La empresa demo no manda invitaciones.
 *      Cómo le fue a cada uno queda en fichas_ingreso.equipo_invitado.
 *   3. Avisa a FIRMA por push y en la campana: al responsable de la empresa o, si no
 *      tiene, a todo el equipo de FIRMA.
 *   Responde { ok, invitados: [{ email, estado, detalle? }] }.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SIN_ACCESO, SIN_CLIENTE_USUARIO, accesoVigente, clienteDelUsuario } from '../_lib/acceso.js';
import { enlaceDeAcceso, mailDeAcceso, mailDisponible } from '../_lib/mail.js';
import { enviarPush } from '../_lib/push.js';

type RolEquipo = 'csm' | 'closer' | 'setter' | 'otro';

interface PersonaEquipo {
  nombre: string;
  email: string;
  rol: RolEquipo;
  cargo?: string;
  whatsapp?: string;
}

interface Invitacion {
  email: string;
  estado: 'invitado' | 'enlace' | 'ya_invitado' | 'ya_tiene_cuenta' | 'demo' | 'error';
  detalle?: string;
}

const ROL_PORTAL: Record<RolEquipo, 'csm' | 'closer' | 'setter'> = { csm: 'csm', closer: 'closer', setter: 'setter', otro: 'setter' };

function json(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function error(mensaje: string, status = 400): Response {
  return json({ error: mensaje }, status);
}

function clienteServicio(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) return null;
  return createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
}

function urlClave(): string {
  return `${(process.env.PORTAL_URL || 'https://www.firmasvc.com').replace(/\/$/, '')}/portal/clave`;
}

/** Lo que cargó el titular, ya validado por la base al enviar. Igual se limpia antes de usarlo. */
function equipoDe(respuestas: unknown): PersonaEquipo[] {
  const lista = (respuestas as { equipo?: unknown } | null)?.equipo;
  if (!Array.isArray(lista)) return [];
  return lista.flatMap((p) => {
    const x = p as Record<string, unknown>;
    const rol = String(x.rol || '') as RolEquipo;
    const email = String(x.email || '').trim().toLowerCase();
    const nombre = String(x.nombre || '').trim().slice(0, 120);
    if (!email || !nombre || !(rol in ROL_PORTAL)) return [];
    const cargo = typeof x.cargo === 'string' && x.cargo.trim().length >= 2 ? x.cargo.trim().slice(0, 60) : undefined;
    const wsp = typeof x.whatsapp === 'string' ? x.whatsapp.trim() : '';
    const whatsapp = /^\+?[0-9 ()-]{6,24}$/.test(wsp) ? wsp : undefined;
    return [{ nombre, email, rol, cargo, whatsapp }];
  });
}

/** Crea la cuenta de una persona del equipo y le manda la invitación. Nunca tira error: lo anota. */
async function invitar(sb: SupabaseClient, p: PersonaEquipo, org: { id: string; nombre: string; demo: boolean }, actor: string): Promise<Invitacion> {
  const { data: ya } = await sb.from('perfiles').select('id, organizacion_id').eq('email', p.email).maybeSingle();
  if (ya) {
    const { data: m } = await sb.from('membresias').select('usuario_id').eq('usuario_id', ya.id).eq('organizacion_id', org.id).maybeSingle();
    return m || ya.organizacion_id === org.id
      ? { email: p.email, estado: 'ya_invitado' }
      : { email: p.email, estado: 'ya_tiene_cuenta', detalle: 'Tiene cuenta en otra empresa. FIRMA la suma a mano.' };
  }
  if (org.demo) return { email: p.email, estado: 'demo', detalle: 'La empresa demo no manda invitaciones.' };

  const r = await sb.auth.admin.generateLink({ type: 'invite', email: p.email, options: { redirectTo: urlClave(), data: { nombre: p.nombre } } });
  if (r.error || !r.data?.user || !r.data.properties?.hashed_token) {
    const yaExiste = /already|registered|exists/i.test(r.error?.message || '');
    return { email: p.email, estado: yaExiste ? 'ya_tiene_cuenta' : 'error', detalle: yaExiste ? 'Ese mail ya tiene una cuenta. FIRMA la suma a mano.' : r.error?.message ?? 'sin detalle' };
  }
  const usuario = r.data.user.id;
  const rol = ROL_PORTAL[p.rol];
  // El perfil crea solo la membresía y el lugar en Equipo (0036 y 0058).
  const { error: errPerfil } = await sb.from('perfiles').upsert({
    id: usuario,
    email: p.email,
    nombre: p.nombre,
    rol,
    organizacion_id: org.id,
    areas: [],
    activo: true,
    invitado_por: actor,
    cargo: p.rol === 'otro' ? p.cargo ?? null : null,
  });
  if (errPerfil) {
    await sb.auth.admin.deleteUser(usuario);
    return { email: p.email, estado: 'error', detalle: errPerfil.message };
  }
  // Rol escrito a mano y WhatsApp van en su lugar del equipo.
  const extra: Record<string, string | null> = {};
  if (p.rol === 'otro') Object.assign(extra, { rol_comercial: 'otro', cargo: p.cargo ?? null });
  if (p.whatsapp) extra.telefono = p.whatsapp;
  if (Object.keys(extra).length > 0) {
    await sb.from('equipo_miembros').update(extra).eq('organizacion_id', org.id).eq('usuario_id', usuario);
  }

  const enlace = enlaceDeAcceso(urlClave(), r.data.properties.hashed_token, 'invite');
  const fallo = mailDisponible() ? await mailDeAcceso({ email: p.email, nombre: p.nombre, empresa: org.nombre, enlace, tipo: 'invite' }) : 'El servidor no tiene configurado el mail.';
  await sb.from('registro_accesos').insert({ actor_id: actor, usuario_id: usuario, accion: 'invitacion', detalle: { email: p.email, rol, organizacion_id: org.id, por_mail: !fallo, desde: 'ficha_ingreso' } });
  // Sin mail la cuenta queda creada: FIRMA le copia el enlace desde Administración › Usuarios.
  return fallo ? { email: p.email, estado: 'enlace', detalle: 'La cuenta quedó creada pero el mail no salió. FIRMA le manda el enlace.' } : { email: p.email, estado: 'invitado' };
}

export async function POST(request: Request): Promise<Response> {
  const sb = clienteServicio();
  if (!sb) return error('El servidor no tiene configuradas las variables de Supabase.', 500);

  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return error('Sesión requerida.', 401);
  const { data: quien, error: errUsuario } = await sb.auth.getUser(token);
  if (errUsuario || !quien?.user) return error('Sesión inválida o vencida.', 401);
  const actor = quien.user.id;
  const { data: perfil } = await sb.from('perfiles').select('rol, activo, organizacion_id').eq('id', actor).maybeSingle();
  if (!perfil || !perfil.activo) return error('Tu cuenta no está habilitada.', 403);
  if (perfil.rol !== 'titular' || !perfil.organizacion_id) return error('Solo el titular de la cuenta envía la ficha.', 403);
  if (!(await accesoVigente(sb, actor))) return error(SIN_ACCESO, 403);
  const db = clienteDelUsuario(request);
  if (!db) return error(SIN_CLIENTE_USUARIO, 500);

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = (await request.json()) as Record<string, unknown>;
  } catch {
    return error('Pedido mal formado.');
  }
  if (cuerpo.accion !== 'enviar') return error('Acción desconocida.');

  // 1. La base valida y la deja enviada, con los permisos del titular.
  const orgId = perfil.organizacion_id as string;
  const { data: ficha, error: errEnviar } = await db.rpc('ficha_ingreso_enviar', { org: orgId });
  if (errEnviar || !ficha) {
    if (/Could not find the function|does not exist/i.test(errEnviar?.message ?? '')) return error('Falta correr la migración 0084_ficha_ingreso.sql en Supabase.', 500);
    return error(errEnviar?.message ?? 'No se pudo enviar la ficha.', 409);
  }

  // 2. Invitaciones al equipo.
  const { data: org } = await sb.from('organizaciones').select('id, nombre, demo, responsable_id').eq('id', orgId).maybeSingle();
  const empresa = { id: orgId, nombre: (org?.nombre as string | undefined) ?? 'tu empresa', demo: org?.demo === true };
  const invitados: Invitacion[] = [];
  for (const p of equipoDe((ficha as { respuestas: unknown }).respuestas)) invitados.push(await invitar(sb, p, empresa, actor));
  await sb.from('fichas_ingreso').update({ equipo_invitado: invitados }).eq('organizacion_id', orgId);
  await sb.from('registro_accesos').insert({ actor_id: actor, usuario_id: actor, accion: 'ficha_ingreso_enviada', detalle: { organizacion_id: orgId, invitados: invitados.length } });

  // 3. Aviso a FIRMA.
  let paraFirma: string[] = org?.responsable_id ? [org.responsable_id as string] : [];
  if (!paraFirma.length) {
    const { data: admins } = await sb.from('perfiles').select('id').eq('rol', 'admin').eq('activo', true);
    paraFirma = (admins ?? []).map((a: { id: string }) => a.id);
  }
  if (!empresa.demo) {
    await enviarPush(sb, paraFirma, {
      titulo: 'Ficha de ingreso para revisar',
      cuerpo: `${empresa.nombre} completó «Contanos tu negocio».`,
      url: `/portal/admin/fichas?empresa=${orgId}`,
      etiqueta: `ficha-${orgId}`,
    }).catch(() => 0);
  }

  return json({ ok: true, invitados });
}

export function GET(): Response {
  return error('Método no permitido.', 405);
}
