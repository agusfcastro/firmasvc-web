import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageCircle, RotateCcw, Settings2, Sparkles, Trash2, Upload } from 'lucide-react';
import { Button, claseBotonHero } from '../../Button';
import { supabase } from '../supabase';
import { mensajeAmable } from '../errores';
import { Aviso, Bloque, Campo, Cifras, Enlace, Etiqueta, Interruptor, claseInput } from '../ui';
import { Selector } from '../campos';
import { rolDe, type IntegranteEquipo } from '../crm/tipos';
import { whatsapp } from '../planes';
import type { BaseEquipo } from './EquipoApp';
import { fechaLarga, isoLocal } from './tipos';
import { AnalisisChat } from './AnalisisChat';
import { analisisDeLaDireccion, etiquetasDe, olvidarAnalisisDeLaDireccion, type AnalisisListado, type PendienteLegal } from './analisisChatDatos';
import {
  ZONAS,
  armarContenido,
  duracionCorta,
  MAX_ARCHIVO_CHAT,
  MAX_MENSAJES_CHAT,
  leerArchivo,
  mediana,
  porcentaje,
  type AjustesChats,
  type ChatLeido,
  type MetricaChat,
  type ResumenChats,
  type Rol,
} from './chats';
import { confirmar } from '../confirmar';

/**
 * Atención por WhatsApp (migración 0082). Cómo le contesta el equipo a los
 * clientes: tiempos de respuesta, mensajes sin contestar y seguimiento.
 * Hoy los chats entran con la exportación de WhatsApp; cuando se conecte el
 * número o Go High Level, llegan solos y se miden igual. Las cifras las
 * calcula la base. No se mide a qué hora trabaja cada uno.
 * En Eminent, Claude analiza cada chat (0083): quien lidera ve la banda de
 * atención de cada uno y abre el informe (AnalisisChat). FIRMA revisa lo
 * legal antes de que lo vea la empresa.
 * /portal/equipo/atencion            ?analisis=<id> abre un informe
 */

const PERIODOS = [
  { dias: 7, texto: 'Últimos 7 días' },
  { dias: 30, texto: 'Últimos 30 días' },
  { dias: 90, texto: 'Últimos 90 días' },
];
const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const AJUSTES_BASE: AjustesChats = {
  zona: 'America/Argentina/Buenos_Aires',
  hora_desde: 9,
  hora_hasta: 19,
  dias: [1, 2, 3, 4, 5],
  meta_respuesta_min: 60,
  sin_respuesta_horas: 24,
  seguimiento_horas: 48,
};

/** El chat que se acaba de subir, para poder deshacerlo. */
interface ChatHecho {
  interaccion_id: string;
  nombre: string;
}

interface ChatListado extends MetricaChat {
  titulo: string | null;
  cliente_id: string | null;
}

/** Fecha de un instante como el resto de Equipo: «2 de noviembre». */
const fecha = (iso: string) => fechaLarga(isoLocal(new Date(iso)));
const normal = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const Atencion: React.FC<{ base: BaseEquipo }> = ({ base }) => {
  const { orgId, equipo, lidera, yo, soloLectura, esAdmin, cambiarOrg, recargar: recargarEquipo } = base;
  const [dias, setDias] = useState(30);
  const [resumen, setResumen] = useState<ResumenChats[]>([]);
  const [chats, setChats] = useState<ChatListado[]>([]);
  const [ajustes, setAjustes] = useState<AjustesChats>(AJUSTES_BASE);
  const [clientes, setClientes] = useState<{ id: string; nombre: string }[]>([]);
  const [cargado, setCargado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Lo que acaba de pasar. Con deshacer, el chat recién subido se puede sacar. */
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: ChatHecho } | null>(null);
  const [subir, setSubir] = useState(false);
  const [verAjustes, setVerAjustes] = useState(false);
  /** Análisis de Claude por chat (0083), solo para quien lidera. */
  const [analisis, setAnalisis] = useState<Map<string, AnalisisListado>>(new Map());
  const [analiza, setAnaliza] = useState(false);
  const [pendientesFirma, setPendientesFirma] = useState<PendienteLegal[]>([]);
  const [abierto, setAbierto] = useState<string | null>(analisisDeLaDireccion);
  const [pidiendo, setPidiendo] = useState<string | null>(null);

  // El informe que pidió la dirección (un aviso, o el pase a otra empresa) se abre una vez:
  // al cambiar de empresa la pantalla se vuelve a armar y no tiene que reabrirlo.
  useEffect(() => {
    olvidarAnalisisDeLaDireccion();
  }, []);

  const cargar = useCallback(async () => {
    if (!supabase) return;
    setCargando(true);
    const hasta = new Date(Date.now() + 86_400_000);
    const desde = new Date(Date.now() - dias * 86_400_000);
    const [r, m, a, c, an, f, p] = await Promise.all([
      supabase.rpc('chat_resumen', { p_org: orgId, p_desde: desde.toISOString(), p_hasta: hasta.toISOString() }),
      supabase
        .from('interaccion_chat_metricas')
        .select('interaccion_id, equipo_miembro_id, desde, hasta, mensajes_equipo, mensajes_cliente, turnos_cliente_en_horario, en_meta, esperas_seg, primera_respuesta_seg, sin_respuesta, seguimientos, termina_en')
        .eq('organizacion_id', orgId)
        .gte('desde', desde.toISOString())
        .order('desde', { ascending: false })
        .limit(2000),
      supabase.rpc('chat_ajustes_de', { org: orgId }),
      supabase.from('crm_clientes').select('id, nombre').eq('organizacion_id', orgId).order('nombre').limit(5000),
      lidera ? supabase.rpc('chat_analisis_listado', { p_org: orgId, p_desde: desde.toISOString(), p_hasta: hasta.toISOString() }) : Promise.resolve({ data: [], error: null }),
      lidera ? supabase.rpc('tiene_funcionalidad', { org: orgId, clave: 'analisis_chats' }) : Promise.resolve({ data: false, error: null }),
      esAdmin ? supabase.rpc('chat_analisis_pendientes') : Promise.resolve({ data: [], error: null }),
    ]);
    const fallo = r.error ?? m.error ?? a.error ?? an.error;
    setError(fallo ? mensajeAmable(fallo) : null);
    setResumen((r.data as ResumenChats[]) ?? []);
    const metricas = (m.data as MetricaChat[]) ?? [];
    const ids = metricas.slice(0, 50).map((x) => x.interaccion_id);
    const { data: titulos } = ids.length ? await supabase.from('interacciones').select('id, titulo, cliente_id').in('id', ids) : { data: [] };
    const porId = new Map(((titulos as { id: string; titulo: string | null; cliente_id: string | null }[]) ?? []).map((t) => [t.id, t]));
    setChats(metricas.map((x) => ({ ...x, titulo: porId.get(x.interaccion_id)?.titulo ?? null, cliente_id: porId.get(x.interaccion_id)?.cliente_id ?? null })));
    if (a.data) setAjustes({ ...AJUSTES_BASE, ...(a.data as AjustesChats) });
    setClientes((c.data as { id: string; nombre: string }[]) ?? []);
    setAnalisis(new Map(((an.data as AnalisisListado[]) ?? []).map((x) => [x.interaccion_id, x])));
    setAnaliza(Boolean(f.data));
    setPendientesFirma((p.data as PendienteLegal[]) ?? []);
    setCargado(true);
    setCargando(false);
  }, [orgId, dias, lidera, esAdmin]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  /** Pide el análisis de un chat que no lo tiene (subido antes de que existiera, o que falló). */
  async function analizar(interaccion: string) {
    if (!supabase) return;
    setPidiendo(interaccion);
    const { error: e } = await supabase.rpc('chat_analisis_solicitar', { p_interaccion: interaccion });
    setPidiendo(null);
    if (e) return setError(mensajeAmable(e));
    setAviso({ texto: 'Pedimos el análisis del chat. Suele tardar unos minutos.' });
    await cargar();
  }

  function cerrarInforme(mensaje?: string) {
    olvidarAnalisisDeLaDireccion();
    setAbierto(null);
    if (mensaje) setAviso({ texto: mensaje });
  }

  // Lo que acaba de pasar se ve siempre, aunque se haya actuado más abajo en la pantalla.
  useEffect(() => {
    if (aviso) document.getElementById('aviso-atencion')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [aviso]);

  async function marcarAviso(m: IntegranteEquipo, avisado: boolean) {
    if (!supabase) return;
    if (!avisado && !(await confirmar({ titulo: `¿Quitamos el aviso de ${m.nombre}?`, detalle: 'No se van a poder subir chats nuevos suyos hasta marcarlo otra vez.', accion: 'Quitar el aviso' }))) return;
    const { error: e } = await supabase.rpc('equipo_chats_aviso', { p_miembro: m.id, p_avisado: avisado });
    if (e) return setError(mensajeAmable(e));
    await recargarEquipo();
  }

  /** Saca un chat subido por error. Con «Deshacer» no pregunta: el chat se acaba de subir. */
  async function borrar(c: ChatHecho, preguntar: boolean) {
    if (!supabase) return;
    if (preguntar && !(await confirmar({ titulo: `¿Borramos el chat con ${c.nombre}?`, detalle: 'Se van sus mensajes y sus cifras. Si fue un error, después lo podés volver a subir.', accion: 'Borrar el chat' }))) return;
    const { error: e } = await supabase.rpc('chat_borrar', { p_interaccion: c.interaccion_id });
    if (e) return setError(mensajeAmable(e));
    setAviso({ texto: `Se borró el chat con ${c.nombre} y sus cifras.` });
    await cargar();
  }

  const activos = equipo.filter((m) => m.activo);
  const porPersona = new Map(resumen.map((r) => [r.equipo_miembro_id, r]));
  // Quien lidera ve a todos. El resto, su fila y las que la base le deja leer (el Account Manager ve las de todos).
  const visibles = lidera ? activos : activos.filter((m) => m.id === yo?.id || porPersona.has(m.id));
  const puedeBorrar = (miembro: string | null) => !soloLectura && (lidera || (Boolean(yo) && miembro === yo?.id));
  const puedeSubir = (lidera || Boolean(yo)) && !soloLectura;
  const todas = chats.flatMap((c) => c.esperas_seg ?? []);
  const enHorario = chats.reduce((s, c) => s + c.turnos_cliente_en_horario, 0);
  const enMeta = chats.reduce((s, c) => s + c.en_meta, 0);
  const sinResp = chats.reduce((s, c) => s + c.sin_respuesta, 0);
  const nombreDe = (id: string | null) => equipo.find((m) => m.id === id)?.nombre ?? 'Sin persona';
  const clienteDe = (id: string | null) => (id ? clientes.find((c) => c.id === id)?.nombre ?? null : null);
  const nombreChat = (c: ChatListado) => clienteDe(c.cliente_id) ?? c.titulo?.replace(/^WhatsApp con /, '') ?? 'Chat';
  const otrasEmpresas = pendientesFirma.filter((x) => x.organizacion_id !== orgId);
  const deEstaEmpresa = pendientesFirma.find((x) => x.organizacion_id === orgId);

  if (!cargado)
    return (
      <p className="text-piedra text-sm" role="status">
        Cargando…
      </p>
    );

  if (abierto && lidera) {
    const chat = chats.find((c) => analisis.get(c.interaccion_id)?.analisis_id === abierto);
    return (
      <AnalisisChat
        analisisId={abierto}
        esStaff={esAdmin}
        puedePedir={lidera && !soloLectura}
        personaDe={(id) => (id ? nombreDe(id) : null)}
        cliente={chat ? nombreChat(chat) : null}
        alVolver={cerrarInforme}
        alCambiar={() => void cargar()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="text-[14.5px] leading-[1.55] text-piedra max-w-[640px]">
          Cómo le contesta el equipo a los clientes por WhatsApp. Se mide desde que el cliente escribe hasta que alguien del equipo le responde, dentro del horario de atención de la empresa ({ajustes.hora_desde} a {ajustes.hora_hasta} h, {ajustes.dias.map((d) => DIAS_SEMANA[d - 1]).join(', ')}). La meta es contestar en menos de {duracionCorta(ajustes.meta_respuesta_min * 60)}.
        </p>
        <div className="flex flex-wrap gap-2 items-center">
          <Selector value={String(dias)} onChange={(e) => setDias(Number(e.target.value))} aria-label="Período" className="w-[190px]" disabled={cargando}>
            {PERIODOS.map((p) => (
              <option key={p.dias} value={p.dias}>
                {p.texto}
              </option>
            ))}
          </Selector>
          {lidera && !soloLectura && (
            <Button variant="ghost" onClick={() => setVerAjustes(!verAjustes)}>
              <Settings2 size={17} aria-hidden="true" /> Ajustes
            </Button>
          )}
          {puedeSubir && (
            <Button onClick={() => setSubir(!subir)}>
              <Upload size={17} aria-hidden="true" /> Subir un chat
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Aviso tipo="error">
          {error}{' '}
          <button type="button" className="underline font-semibold" onClick={() => void cargar()}>
            Reintentar
          </button>
        </Aviso>
      )}
      {esAdmin && !soloLectura && pendientesFirma.length > 0 && (
        <Aviso tipo="info">
          Hay chats con promesas o señales de conflicto que esperan tu revisión.{' '}
          {deEstaEmpresa && (
            <button type="button" className="underline font-semibold" onClick={() => setAbierto(deEstaEmpresa.primero)}>
              {deEstaEmpresa.pendientes === 1 ? 'Revisar el de esta empresa' : `Revisar los ${deEstaEmpresa.pendientes} de esta empresa`}
            </button>
          )}
          {otrasEmpresas.length > 0 && (
            <>
              {deEstaEmpresa ? ' · Otras empresas: ' : 'Empresas: '}
              {otrasEmpresas.map((x, i) => (
                <React.Fragment key={x.organizacion_id}>
                  {i > 0 && ', '}
                  <button
                    type="button"
                    className="underline font-semibold"
                    onClick={() => {
                      // Al cambiar de empresa la pantalla se vuelve a armar y abre el informe desde la dirección.
                      const url = new URL(window.location.href);
                      url.searchParams.set('analisis', x.primero);
                      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
                      cambiarOrg?.(x.organizacion_id);
                    }}
                  >
                    {x.nombre} ({x.pendientes})
                  </button>
                </React.Fragment>
              ))}
            </>
          )}
        </Aviso>
      )}
      {aviso && (
        <div id="aviso-atencion" className="scroll-mt-24">
          <Aviso tipo="ok">
            {aviso.texto}
            {aviso.deshacer && (
              <span className="inline-flex flex-wrap gap-x-4 ml-2">
                <button type="button" className="underline font-semibold inline-flex items-center gap-1" onClick={() => void borrar(aviso.deshacer!, false)}>
                  <RotateCcw size={13} aria-hidden="true" /> Deshacer
                </button>
                <button type="button" className="underline font-semibold" onClick={() => setSubir(true)}>
                  Subir otro chat
                </button>
              </span>
            )}
          </Aviso>
        </div>
      )}

      {verAjustes && (
        <FormAjustes
          orgId={orgId}
          inicial={ajustes}
          alGuardar={async (n) => {
            setVerAjustes(false);
            setAviso({ texto: `Ajustes guardados. Se volvieron a medir ${n} chats con el contenido todavía guardado.` });
            await cargar();
          }}
          alCancelar={() => setVerAjustes(false)}
        />
      )}

      {subir && (
        <SubirChat
          orgId={orgId}
          equipo={activos}
          lidera={lidera}
          yo={yo}
          clientes={clientes}
          zona={ajustes.zona}
          alMarcarAviso={marcarAviso}
          alTerminar={async (texto, deshacer) => {
            setSubir(false);
            setAviso({ texto, deshacer });
            await cargar();
          }}
          alCancelar={() => setSubir(false)}
        />
      )}

      <Cifras
        cargando={cargando}
        items={[
          { titulo: 'Chats medidos', valor: chats.length },
          { titulo: 'Respuesta típica', valor: duracionCorta(mediana(todas)), nota: 'La mediana, en horario de atención.' },
          { titulo: 'Dentro de la meta', valor: porcentaje(enMeta, enHorario), alerta: enHorario > 0 && enMeta / enHorario < 0.6 },
          { titulo: 'Sin respuesta', valor: sinResp, alerta: sinResp > 0, nota: `Más de ${ajustes.sin_respuesta_horas} h sin que nadie conteste.` },
        ]}
      />

      <Bloque titulo="Por persona" sinRelleno>
        {visibles.length === 0 ? (
          <p className="px-5 py-4 text-piedra text-sm">
            {lidera ? 'Todavía no hay nadie en el equipo. Sumalo desde Personas para medir sus chats.' : 'No estás en el equipo de la empresa, así que no hay chats tuyos para ver. Pedile al titular que te sume.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13.5px]">
              <thead>
                <tr className="text-left text-[12px] uppercase tracking-[0.05em] text-piedra border-b border-separador">
                  <th className="px-5 py-2.5 font-semibold">Persona</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Chats</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Respuesta típica</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Las más lentas</th>
                  <th className="px-3 py-2.5 font-semibold text-right">En meta</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Sin respuesta</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Seguimientos</th>
                  {lidera && <th className="px-5 py-2.5 font-semibold">Aviso</th>}
                </tr>
              </thead>
              <tbody>
                {visibles.map((m) => {
                  const r = porPersona.get(m.id);
                  return (
                    <tr key={m.id} className="border-b border-separador last:border-0">
                      <td className="px-5 py-3">
                        <span className="font-semibold">{m.nombre}</span>
                        <span className="block text-[12px] text-piedra">{rolDe(m)}</span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{r?.chats ?? 0}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{duracionCorta(r?.mediana_seg)}</td>
                      <td className="px-3 py-3 text-right tabular-nums" title="El 10% más lento tardó esto o más">
                        {duracionCorta(r?.p90_seg)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{r ? porcentaje(r.en_meta, r.turnos_en_horario) : '—'}</td>
                      <td className={`px-3 py-3 text-right tabular-nums ${r && r.sin_respuesta > 0 ? 'text-peligro font-semibold' : ''}`}>{r?.sin_respuesta ?? 0}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{r?.seguimientos ?? 0}</td>
                      {lidera && (
                        <td className="px-5 py-3">
                          <Interruptor
                            activo={Boolean(m.chats_aviso_en)}
                            alCambiar={soloLectura ? undefined : (v) => void marcarAviso(m, v)}
                            etiqueta={m.chats_aviso_en ? `Avisado el ${fecha(m.chats_aviso_en)}` : 'Sin avisar'}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Bloque>

      <Bloque titulo="Chats del período" sinRelleno>
        {chats.length === 0 ? (
          <div className="px-5 py-6 flex flex-col gap-2 items-start">
            <MessageCircle size={22} className="text-piedra" aria-hidden="true" />
            <p className="text-[14px]">{dias < 90 ? `No hay chats de los últimos ${dias} días.` : 'Todavía no hay chats medidos.'}</p>
            <p className="text-[13px] text-piedra max-w-[560px]">
              Acá van a aparecer los chats del equipo con sus clientes, con cuánto tardó cada respuesta. En WhatsApp, abrí el chat con el cliente, tocá los tres puntos (o el nombre, en iPhone) › Más › Exportar chat › Sin archivos, y subilo acá.
            </p>
            <div className="flex flex-wrap gap-2 mt-1">
              {puedeSubir && (
                <Button onClick={() => setSubir(true)}>
                  <Upload size={17} aria-hidden="true" /> Subir un chat
                </Button>
              )}
              {dias < 90 && (
                <Button variant="ghost" onClick={() => setDias(90)}>
                  Ver los últimos 90 días
                </Button>
              )}
            </div>
          </div>
        ) : (
          <ul>
            {chats.slice(0, 50).map((c) => {
              const an = analisis.get(c.interaccion_id);
              const puedeAnalizar = lidera && !an && analiza && !soloLectura && c.mensajes_equipo > 0 && c.mensajes_cliente > 0;
              return (
                <li key={c.interaccion_id} className="px-5 py-3 border-b border-separador last:border-0 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
                    <div className="min-w-[220px] flex-1">
                      <p className="font-semibold text-[14px]">{nombreChat(c)}</p>
                      <p className="text-[12.5px] text-piedra">
                        {nombreDe(c.equipo_miembro_id)} · {fecha(c.desde)}
                        {fecha(c.hasta) !== fecha(c.desde) ? ` al ${fecha(c.hasta)}` : ''} · {c.mensajes_equipo + c.mensajes_cliente} mensajes
                      </p>
                    </div>
                    <span className="text-[13px] tabular-nums">Primera respuesta: {duracionCorta(c.primera_respuesta_seg)}</span>
                    <span className="text-[13px] tabular-nums">Típica: {duracionCorta(mediana(c.esperas_seg ?? []))}</span>
                    {c.sin_respuesta > 0 && <Etiqueta tono="alerta">{c.sin_respuesta === 1 ? 'Un mensaje sin respuesta' : `${c.sin_respuesta} sin respuesta`}</Etiqueta>}
                    {c.seguimientos > 0 && <Etiqueta tono="bosque">{c.seguimientos === 1 ? 'Hizo seguimiento' : `${c.seguimientos} seguimientos`}</Etiqueta>}
                    {c.termina_en === 'cliente' && c.sin_respuesta === 0 && <Etiqueta>Le toca al equipo</Etiqueta>}
                    {puedeBorrar(c.equipo_miembro_id) && (
                      <button
                        type="button"
                        className={claseBotonHero('ghost', 'sm', false, true)}
                        aria-label={`Borrar el chat con ${nombreChat(c)}`}
                        title="Borrar este chat"
                        onClick={() => void borrar({ interaccion_id: c.interaccion_id, nombre: nombreChat(c) }, true)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  {lidera && an && (
                    <button
                      type="button"
                      className="self-start inline-flex flex-wrap items-center gap-1.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
                      onClick={() => setAbierto(an.analisis_id)}
                      aria-label={`Ver el análisis del chat con ${nombreChat(c)}`}
                    >
                      <Sparkles size={14} className="text-piedra" aria-hidden="true" />
                      {etiquetasDe(an, esAdmin && !soloLectura).map((e) => (
                        <Etiqueta key={e.texto} tono={e.tono}>
                          {e.texto}
                        </Etiqueta>
                      ))}
                      <span className="text-[12.5px] underline underline-offset-4">Ver análisis</span>
                    </button>
                  )}
                  {puedeAnalizar && (
                    <button
                      type="button"
                      className={`${claseBotonHero('ghost', 'sm')} self-start`}
                      disabled={pidiendo === c.interaccion_id}
                      onClick={() => void analizar(c.interaccion_id)}
                    >
                      <Sparkles size={14} aria-hidden="true" /> {pidiendo === c.interaccion_id ? 'Pidiendo…' : 'Analizar con Claude'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Bloque>

      <p className="text-[12.5px] leading-[1.5] text-piedra max-w-[720px]">
        El chat se lee en tu navegador y se guarda cifrado por 90 días. Nadie lo lee desde el portal: quedan solo las cifras.
        {analiza
          ? ' Claude lo lee para el análisis de la atención, sin nombres ni teléfonos, y ese análisis lo ve solo quien lidera el equipo: la persona del chat no. Las promesas y las señales de conflicto las revisa FIRMA antes.'
          : ''}{' '}
        No se mide a qué hora trabaja cada persona ni cuándo está conectada, solo cuánto espera el cliente.
      </p>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Subir un chat exportado                                              */
/* ------------------------------------------------------------------ */

const SubirChat: React.FC<{
  orgId: string;
  equipo: IntegranteEquipo[];
  lidera: boolean;
  yo: IntegranteEquipo | null;
  clientes: { id: string; nombre: string }[];
  zona: string;
  alMarcarAviso: (m: IntegranteEquipo, avisado: boolean) => Promise<void>;
  alTerminar: (texto: string, deshacer?: ChatHecho) => Promise<void>;
  alCancelar: () => void;
}> = ({ orgId, equipo, lidera, yo, clientes, zona: zonaInicial, alMarcarAviso, alTerminar, alCancelar }) => {
  const elegibles = lidera ? equipo : equipo.filter((m) => m.id === yo?.id);
  const [chat, setChat] = useState<ChatLeido | null>(null);
  const [miembro, setMiembro] = useState(elegibles.length === 1 ? elegibles[0].id : '');
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [contacto, setContacto] = useState('');
  const [cliente, setCliente] = useState('');
  const [zona, setZona] = useState(zonaInicial);
  const [leyendo, setLeyendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persona = equipo.find((m) => m.id === miembro) ?? null;

  // Al elegir persona o archivo: el autor con su nombre es ella; el resto, cliente.
  useEffect(() => {
    if (!chat) return;
    const suyo = persona ? chat.autores.find((a) => normal(a.nombre).includes(normal(persona.nombre).split(' ')[0])) ?? null : null;
    const nuevos: Record<string, string> = {};
    for (const a of chat.autores) {
      const delEquipo = equipo.find((m) => normal(m.nombre) === normal(a.nombre));
      nuevos[a.nombre] = a === suyo && persona ? `equipo:${persona.id}` : delEquipo ? `equipo:${delEquipo.id}` : 'cliente';
    }
    setRoles(nuevos);
    if (!contacto) setContacto(chat.contactoDelArchivo ?? chat.autores.find((a) => nuevos[a.nombre] === 'cliente')?.nombre ?? '');
  }, [chat, miembro]); // eslint-disable-line react-hooks/exhaustive-deps

  async function elegirArchivo(f: File | undefined) {
    if (!f) return;
    setError(null);
    if (f.size > MAX_ARCHIVO_CHAT) {
      setChat(null);
      return setError(`El archivo pesa ${Math.round(f.size / 1024 / 1024)} MB y el límite es ${MAX_ARCHIVO_CHAT / 1024 / 1024} MB. Seguro se exportó con los archivos: exportalo de nuevo eligiendo «Sin archivos».`);
    }
    setLeyendo(true);
    try {
      const leido = await leerArchivo(f);
      if (leido.mensajes.length > MAX_MENSAJES_CHAT) throw new Error(`El chat tiene ${leido.mensajes.length.toLocaleString('es-AR')} mensajes y el límite es ${MAX_MENSAJES_CHAT.toLocaleString('es-AR')} por subida. Exportá un chat más corto o pedile a FIRMA que lo suba por partes.`);
      setContacto('');
      setChat(leido);
    } catch (e) {
      setChat(null);
      setError(e instanceof Error ? e.message : 'No pudimos leer el archivo.');
    }
    setLeyendo(false);
  }

  const rolesListos: Record<string, Rol> = useMemo(() => {
    const r: Record<string, Rol> = {};
    for (const [autor, v] of Object.entries(roles)) r[autor] = v.startsWith('equipo:') ? { tipo: 'equipo', miembro: v.slice(7) } : v === 'cliente' ? { tipo: 'cliente' } : { tipo: 'ignorar' };
    return r;
  }, [roles]);
  const hayEquipo = Object.values(rolesListos).some((r) => r.tipo === 'equipo');
  const hayCliente = Object.values(rolesListos).some((r) => r.tipo === 'cliente');
  const sinAviso = persona && !persona.chats_aviso_en;
  const listo = chat && persona && hayEquipo && hayCliente && contacto.trim() && !sinAviso;

  async function enviar() {
    if (!supabase || !chat || !persona) return;
    setEnviando(true);
    setError(null);
    const contenido = armarContenido(chat, rolesListos, zona, contacto);
    const { data, error: e } = await supabase.rpc('chat_registrar', {
      p_org: orgId,
      p_miembro: persona.id,
      p_cliente: cliente || null,
      p_fuente: 'whatsapp_export',
      p_contenido: contenido,
    });
    setEnviando(false);
    // Si se cortó la conexión, volver a subirlo es seguro: lo que ya entró no se duplica.
    if (e) return setError(`${mensajeAmable(e)} El chat que elegiste sigue acá: podés volver a subirlo, lo que ya haya entrado no se repite.`);
    const r = data as { duplicado?: boolean; interaccion_id?: string; mensajes?: number; omitidos?: number; cliente_id?: string | null };
    if (r.duplicado) return alTerminar('Ese chat ya estaba subido completo. No había mensajes nuevos.');
    const delCrm = r.cliente_id ? clientes.find((c) => c.id === r.cliente_id)?.nombre ?? null : null;
    const conCliente = r.cliente_id ? (delCrm && normal(delCrm) !== normal(contacto) ? ` y quedó en la ficha de ${delCrm}` : ' y quedó en su ficha del CRM') : '';
    const omitidos = r.omitidos ? ` Los ${r.omitidos} anteriores ya estaban.` : '';
    await alTerminar(`Entraron ${r.mensajes} mensajes del chat con ${contacto.trim()}${conCliente}.${omitidos}`, r.interaccion_id ? { interaccion_id: r.interaccion_id, nombre: contacto.trim() } : undefined);
  }

  const primero = chat?.mensajes[0]?.local;
  const ultimo = chat?.mensajes[chat.mensajes.length - 1]?.local;
  const dmy = (l: typeof primero) => (l ? `${String(l.d).padStart(2, '0')}/${String(l.m).padStart(2, '0')}/${l.a}` : '');

  return (
    <Bloque titulo="Subir un chat de WhatsApp">
      <div className="flex flex-col gap-5 max-w-[720px]">
        <p className="text-[13.5px] leading-[1.5] text-piedra">
          En WhatsApp, abrí el chat con el cliente › Más › <strong>Exportar chat</strong> › <strong>Sin archivos</strong>, y subí el .txt o el .zip que te da (hasta {MAX_ARCHIVO_CHAT / 1024 / 1024} MB). Si ya lo subiste antes, entran solo los mensajes nuevos.
        </p>
        <div className="grid gap-4 desk:grid-cols-2">
          <Campo etiqueta="Persona del equipo">
            <Selector value={miembro} onChange={(e) => setMiembro(e.target.value)} disabled={elegibles.length === 1} aria-label="Persona del equipo">
              <option value="">Elegí quién chateó</option>
              {elegibles.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre} · {rolDe(m)}
                </option>
              ))}
            </Selector>
          </Campo>
          <Campo etiqueta="Archivo exportado">
            <input type="file" accept=".txt,.zip,text/plain,application/zip" className={claseInput} onChange={(e) => void elegirArchivo(e.target.files?.[0])} />
          </Campo>
        </div>

        {sinAviso && persona && (
          <Aviso tipo="error">
            Antes de medir los chats de {persona.nombre}, avisale por escrito que sus chats con clientes se revisan para medir la atención.{' '}
            {lidera ? (
              <button type="button" className="underline font-semibold" onClick={() => void alMarcarAviso(persona, true)}>
                Ya le avisé
              </button>
            ) : (
              'Pedíselo a quien lidera el equipo.'
            )}
          </Aviso>
        )}
        {leyendo && <p className="text-piedra text-sm" role="status">Leyendo el chat…</p>}
        {error && (
          <Aviso tipo="error">
            {error}{' '}
            <a className="underline font-semibold" href={whatsapp('Hola, no puedo subir un chat de WhatsApp en Equipo › Atención del portal.')} target="_blank" rel="noreferrer">
              Escribir a FIRMA por WhatsApp
            </a>
          </Aviso>
        )}

        {chat && (
          <>
            <p className="text-[13.5px]">
              <strong>{chat.mensajes.length} mensajes</strong> del {dmy(primero)} al {dmy(ultimo)}
              {chat.renglonesSinLeer ? ` · ${chat.renglonesSinLeer} renglones sin fecha al principio no se cuentan` : ''}.
            </p>
            <div className="flex flex-col gap-3">
              <span className="label">¿Quién es cada uno?</span>
              {chat.autores.slice(0, 12).map((a) => (
                <div key={a.nombre} className="grid gap-2 desk:grid-cols-[1fr_280px] items-center">
                  <span className="text-[14px]">
                    {a.nombre} <span className="text-piedra text-[12.5px]">· {a.mensajes} mensajes</span>
                  </span>
                  <Selector value={roles[a.nombre] ?? 'cliente'} onChange={(e) => setRoles({ ...roles, [a.nombre]: e.target.value })} aria-label={`Quién es ${a.nombre}`}>
                    <optgroup label="Del equipo">
                      {equipo.map((m) => (
                        <option key={m.id} value={`equipo:${m.id}`}>
                          {m.nombre}
                        </option>
                      ))}
                    </optgroup>
                    <option value="cliente">Cliente</option>
                    <option value="ignorar">No contar</option>
                  </Selector>
                </div>
              ))}
              {!hayEquipo && <p className="text-[12.5px] text-peligro">Marcá quién del equipo escribe en el chat.</p>}
              {!hayCliente && <p className="text-[12.5px] text-peligro">Marcá quién es el cliente.</p>}
            </div>
            <div className="grid gap-4 desk:grid-cols-3">
              <Campo etiqueta="Con quién es el chat" ayuda="Así se reconoce cuando lo subas de nuevo.">
                <input className={claseInput} value={contacto} maxLength={120} onChange={(e) => setContacto(e.target.value)} />
              </Campo>
              <Campo etiqueta="Cliente del CRM" ayuda="Si no lo elegís, se busca por el nombre.">
                <Selector value={cliente} onChange={(e) => setCliente(e.target.value)} aria-label="Cliente del CRM">
                  <option value="">Buscarlo por el nombre</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </Selector>
              </Campo>
              <Campo etiqueta="Hora del teléfono" ayuda="La zona del celular que exportó el chat.">
                <Selector value={zona} onChange={(e) => setZona(e.target.value)} aria-label="Zona horaria">
                  {ZONAS.map((z) => (
                    <option key={z.valor} value={z.valor}>
                      {z.texto}
                    </option>
                  ))}
                </Selector>
              </Campo>
            </div>
          </>
        )}

        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void enviar()} disabled={!listo || enviando}>
            {enviando ? 'Subiendo…' : 'Subir y medir'}
          </Button>
          <Button variant="ghost" onClick={alCancelar}>
            Cancelar
          </Button>
        </div>
      </div>
    </Bloque>
  );
};

/* ------------------------------------------------------------------ */
/* Ajustes de la medición                                               */
/* ------------------------------------------------------------------ */

const FormAjustes: React.FC<{ orgId: string; inicial: AjustesChats; alGuardar: (medidos: number) => Promise<void>; alCancelar: () => void }> = ({ orgId, inicial, alGuardar, alCancelar }) => {
  const [a, setA] = useState<AjustesChats>(inicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const num = (k: keyof AjustesChats) => (e: React.ChangeEvent<HTMLInputElement>) => setA({ ...a, [k]: Number(e.target.value) });

  async function guardar() {
    if (!supabase) return;
    const fuera = (v: number, min: number, max: number) => !Number.isInteger(v) || v < min || v > max;
    if (fuera(a.hora_desde, 0, 23) || fuera(a.hora_hasta, 1, 24)) return setError('Las horas van de 0 a 24, en números enteros.');
    if (a.hora_hasta <= a.hora_desde) return setError('La hora de cierre tiene que ser después de la de apertura.');
    if (fuera(a.meta_respuesta_min, 1, 1440)) return setError('La meta de respuesta va de 1 a 1440 minutos (un día).');
    if (fuera(a.sin_respuesta_horas, 1, 336)) return setError('«Sin respuesta» va de 1 a 336 horas (dos semanas).');
    if (fuera(a.seguimiento_horas, 1, 720)) return setError('«Seguimiento» va de 1 a 720 horas (un mes).');
    if (!a.dias.length) return setError('Elegí al menos un día de atención.');
    setGuardando(true);
    setError(null);
    const { data, error: e } = await supabase.rpc('chat_ajustes_guardar', { p_org: orgId, p_ajustes: a });
    setGuardando(false);
    if (e) return setError(mensajeAmable(e));
    await alGuardar((data as { medidos: number }).medidos);
  }

  return (
    <Bloque titulo="Ajustes de la medición">
      <div className="flex flex-col gap-5 max-w-[720px]">
        <div className="grid gap-4 desk:grid-cols-3">
          <Campo etiqueta="Zona de la empresa">
            <Selector value={a.zona} onChange={(e) => setA({ ...a, zona: e.target.value })} aria-label="Zona de la empresa">
              {ZONAS.map((z) => (
                <option key={z.valor} value={z.valor}>
                  {z.texto}
                </option>
              ))}
            </Selector>
          </Campo>
          <Campo etiqueta="Atiende desde las">
            <input type="number" min={0} max={23} className={claseInput} value={a.hora_desde} onChange={num('hora_desde')} />
          </Campo>
          <Campo etiqueta="Hasta las">
            <input type="number" min={1} max={24} className={claseInput} value={a.hora_hasta} onChange={num('hora_hasta')} />
          </Campo>
        </div>
        <fieldset className="flex flex-wrap gap-4">
          <legend className="label mb-2">Días de atención</legend>
          {DIAS_SEMANA.map((d, i) => (
            <label key={d} className="inline-flex items-center gap-2 text-[14px]">
              <input
                type="checkbox"
                checked={a.dias.includes(i + 1)}
                onChange={(e) => setA({ ...a, dias: e.target.checked ? [...a.dias, i + 1].sort() : a.dias.filter((x) => x !== i + 1) })}
              />
              {d}
            </label>
          ))}
        </fieldset>
        <div className="grid gap-4 desk:grid-cols-3">
          <Campo etiqueta="Meta de respuesta (minutos)">
            <input type="number" min={1} max={1440} className={claseInput} value={a.meta_respuesta_min} onChange={num('meta_respuesta_min')} />
          </Campo>
          <Campo etiqueta="Sin respuesta después de (horas)">
            <input type="number" min={1} max={336} className={claseInput} value={a.sin_respuesta_horas} onChange={num('sin_respuesta_horas')} />
          </Campo>
          <Campo etiqueta="Seguimiento después de (horas)" ayuda="Silencio del cliente tras el que volver a escribir cuenta como seguimiento.">
            <input type="number" min={1} max={720} className={claseInput} value={a.seguimiento_horas} onChange={num('seguimiento_horas')} />
          </Campo>
        </div>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void guardar()} disabled={guardando}>
            {guardando ? 'Guardando y midiendo…' : 'Guardar'}
          </Button>
          <Button variant="ghost" onClick={alCancelar}>
            Cancelar
          </Button>
        </div>
      </div>
    </Bloque>
  );
};

/* ------------------------------------------------------------------ */
/* En la ficha de una persona                                           */
/* ------------------------------------------------------------------ */

/** Lo de los últimos 30 días de una persona, para su ficha. */
export const AtencionPersona: React.FC<{ orgId: string; miembro: IntegranteEquipo }> = ({ orgId, miembro }) => {
  const [r, setR] = useState<ResumenChats | null | undefined>(undefined);
  useEffect(() => {
    if (!supabase) return;
    const hasta = new Date(Date.now() + 86_400_000).toISOString();
    const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
    void supabase.rpc('chat_resumen', { p_org: orgId, p_desde: desde, p_hasta: hasta }).then(({ data }) => {
      setR(((data as ResumenChats[]) ?? []).find((x) => x.equipo_miembro_id === miembro.id) ?? null);
    });
  }, [orgId, miembro.id]);

  const cifras: [string, string][] = [
    ['Chats', String(r?.chats ?? 0)],
    ['Respuesta típica', duracionCorta(r?.mediana_seg)],
    ['En meta', r ? porcentaje(r.en_meta, r.turnos_en_horario) : '—'],
    ['Sin respuesta', String(r?.sin_respuesta ?? 0)],
    ['Seguimientos', String(r?.seguimientos ?? 0)],
  ];
  return (
    <Bloque titulo="Atención por WhatsApp">
      {r === undefined ? (
        <p className="text-piedra text-sm" role="status">
          Cargando…
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            {cifras.map(([t, v]) => (
              <div key={t} className="min-w-0">
                <span className="block text-[12px] text-piedra leading-tight">{t}</span>
                <span className="block font-bold text-[18px] mt-1">{v}</span>
              </div>
            ))}
          </div>
          <p className="text-[12px] text-piedra mt-3">
            Últimos 30 días.{' '}
            {miembro.chats_aviso_en ? `Se le avisó que sus chats se miden el ${fecha(miembro.chats_aviso_en)}.` : 'Todavía no se le avisó que sus chats se miden.'}{' '}
            <Enlace a="/portal/equipo/atencion" className="underline">
              Ver la atención del equipo
            </Enlace>
          </p>
        </>
      )}
    </Bloque>
  );
};
