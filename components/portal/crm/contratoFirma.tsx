import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, Eye, Pencil, PencilLine, RefreshCw, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { supabase } from '../supabase';
import { Enlace, Etiqueta } from '../ui';
import { BotonCopiar } from './firma';
import { ESTADO_FIRMANTE, ESTADO_SOBRE, fechaHora } from '../../firma/comun';
import { COLUMNAS_FIRMANTE, descargarSobre, llamarSobres, type Firmante, type Sobre } from '../firmas/api';
import { claseBotonHero } from '../../Button';
import { Ventana } from '../ventana';
import { confirmar } from '../confirmar';

const EditorContrato = lazy(() => import('./EditorContrato').then((m) => ({ default: m.EditorContrato })));

const Visor = lazy(() => import('../../firma/Visor').then((m) => ({ default: m.Visor })));

/**
 * Contrato del cliente con la firma electrónica propia, en el panel oscuro de
 * la ficha. El servidor completa las variables del modelo del servicio, deja
 * una vista previa en PDF y desde acá se manda a firmar. Firman a la vez el
 * cliente y la empresa. Al mandarlo, el cliente pasa solo a En firma y, al
 * completarse, a Firmado.
 *
 * Antes de mandarlo se puede editar como los Word de los asuntos: Editar
 * abre el Word, Guardar borrador lo deja guardado y Publicar lo vuelve el
 * contrato y rehace el PDF (EditorContrato, migración 0086).
 */

type EstadoContrato = 'generando' | 'listo' | 'faltan_datos' | 'error' | 'sin_modelo';

interface Contrato {
  cliente_id: string;
  estado: EstadoContrato;
  pdf_paginas: number | null;
  avisos: string[];
  error: string | null;
  sobre_id: string | null;
  generado_en: string;
  /** Sin la migración 0086 no vienen. */
  word_ruta?: string | null;
  borrador_ruta?: string | null;
  borrador_en?: string | null;
  editado_en?: string | null;
}

/** Fecha para cerrar una oración: «a. m.» ya trae su punto. */
const fecha = (iso: string | null) => fechaHora(iso).replace(/\.$/, '');

// Si quedó "generando" más de 3 minutos, la función se cortó y se puede reintentar.
const COLGADO_MS = 3 * 60 * 1000;

/** Arma el contrato con el modelo del servicio. Lo usan el alta y la ficha. */
export async function generarContratoFirma(clienteId: string): Promise<{ ok: boolean; error?: string }> {
  const r = await llamarSobres({ accion: 'crm_vista', cliente_id: clienteId });
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** Sobre el panel negro: el botón claro de HeroUI. */
const claseBoton = `${claseBotonHero('light', 'md')} !bg-marfil !text-tinta hover:!bg-white`;
const claseSecundario = 'inline-flex items-center gap-1.5 text-sm font-medium text-marfil underline underline-offset-4 decoration-marfil/40 hover:decoration-marfil disabled:opacity-60';

export const ContratoFirma: React.FC<{
  clienteId: string;
  nombre: string;
  soloLectura: boolean;
  /** Edita el texto del contrato: FIRMA, el titular, Legales u Operaciones (CLAUDE.md, regla 1). */
  editaContrato?: boolean;
  recienCreado?: boolean;
  etiqueta: (t: string) => React.ReactNode;
  alCambiar?: () => void;
}> = ({ clienteId, nombre, soloLectura, editaContrato = false, recienCreado = false, etiqueta, alCambiar }) => {
  const [c, setC] = useState<Contrato | null | undefined>(undefined);
  const [sobre, setSobre] = useState<Sobre | null>(null);
  const [firmantes, setFirmantes] = useState<Firmante[]>([]);
  const [enlaces, setEnlaces] = useState<Record<string, string>>({});
  const [desde] = useState(() => Date.now());
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [entrega, setEntrega] = useState<'mail' | 'enlace'>('mail');
  const [vista, setVista] = useState<string | null>(null);
  const [otros, setOtros] = useState<Sobre[]>([]);
  const [editando, setEditando] = useState<string | null>(null);
  const [nuevoEmail, setNuevoEmail] = useState('');
  const [editandoContrato, setEditandoContrato] = useState(false);

  // El estado de la firma del cliente sigue al envío (migración 0044): cuando el
  // envío cambia, la ficha se recarga para mostrar En firma, Firmado o Pendiente.
  const estadoSobre = useRef<string | null | undefined>(undefined);
  const avisarCambio = (actual: string | null) => {
    if (estadoSobre.current !== undefined && estadoSobre.current !== actual) alCambiar?.();
    estadoSobre.current = actual;
  };

  const cargar = useCallback(async () => {
    if (!supabase) return;
    const [{ data }, { data: vinculados }] = await Promise.all([
      supabase.from('crm_contratos_firma').select('*').eq('cliente_id', clienteId).maybeSingle(),
      // Envíos atados a este cliente desde Firma electrónica › Nuevo envío.
      supabase.from('firma_sobres').select('*').eq('crm_cliente_id', clienteId).order('creado_en', { ascending: false }).limit(10),
    ]);
    const fila = (data as Contrato) ?? null;
    setC(fila);
    setOtros(((vinculados ?? []) as Sobre[]).filter((x) => x.id !== fila?.sobre_id));
    if (!fila?.sobre_id) {
      avisarCambio(null);
      setSobre(null);
      setFirmantes([]);
      return;
    }
    const [{ data: s }, { data: f }] = await Promise.all([
      supabase.from('firma_sobres').select('*').eq('id', fila.sobre_id).maybeSingle(),
      supabase.from('firma_firmantes').select(COLUMNAS_FIRMANTE).eq('sobre_id', fila.sobre_id).order('orden').order('nombre'),
    ]);
    avisarCambio((s?.estado as string | undefined) ?? null);
    setSobre((s as Sobre) ?? null);
    setFirmantes((f ?? []) as unknown as Firmante[]);
    if (s?.estado === 'en_curso' && !soloLectura) {
      const r = await llamarSobres<{ enlaces: { firmante_id: string; url: string }[] }>({ accion: 'enlaces', sobre_id: fila.sobre_id });
      if (r.ok) setEnlaces(Object.fromEntries(r.datos.enlaces.map((x) => [x.firmante_id, x.url])));
    }
  }, [clienteId, soloLectura]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const generando =
    ocupado === 'generar' ||
    (c?.estado === 'generando' && Date.now() - new Date(c.generado_en).getTime() < COLGADO_MS) ||
    (c === null && recienCreado && Date.now() - desde < COLGADO_MS);
  const enCurso = sobre?.estado === 'en_curso';

  // Mientras se arma el contrato o está en firma, se vuelve a mirar solo.
  useEffect(() => {
    if (!generando && !enCurso) return;
    const t = window.setInterval(() => void cargar(), generando ? 4000 : 30000);
    return () => window.clearInterval(t);
  }, [generando, enCurso, cargar]);

  const completado = sobre?.estado === 'completado';

  async function generar() {
    if (
      (c?.editado_en || c?.borrador_ruta) &&
      !(await confirmar({
        titulo: '¿Generar el contrato de nuevo desde el modelo?',
        detalle: 'Se pierden los cambios que se hicieron a mano en el contrato, publicados o sin publicar.',
        accion: 'Generar de nuevo',
      }))
    )
      return;
    setOcupado('generar');
    setFalla(null);
    setOk(null);
    const r = await generarContratoFirma(clienteId);
    setOcupado(null);
    if (!r.ok) setFalla(r.error ?? 'No se pudo armar el contrato.');
    await cargar();
  }

  async function enviar() {
    setOcupado('enviar');
    setFalla(null);
    setOk(null);
    const r = await llamarSobres<{ id: string; avisos: string[] }>({ accion: 'crm_enviar', cliente_id: clienteId, entrega });
    setOcupado(null);
    setConfirmando(false);
    if (!r.ok) return setFalla(r.error ?? 'No se pudo mandar a firmar.');
    if (r.datos.avisos?.length) setOk(r.datos.avisos.join(' '));
    else setOk(entrega === 'enlace' ? 'Listo. Copiá el enlace de cada uno y pasáselo. Firman sin código.' : 'Listo. Les llegó el mail al cliente y a quien firma por la empresa.');
    await cargar();
  }

  async function verPdf() {
    setOcupado('ver');
    setFalla(null);
    const r = await llamarSobres<{ url: string }>({ accion: 'crm_pdf', cliente_id: clienteId });
    setOcupado(null);
    if (!r.ok) return setFalla(r.error ?? 'No se pudo abrir el PDF.');
    setVista(r.datos.url);
  }

  async function bajarPdf() {
    setOcupado('bajar');
    setFalla(null);
    const r = await llamarSobres<{ url: string }>({ accion: 'crm_pdf', cliente_id: clienteId, descargar: true });
    setOcupado(null);
    if (!r.ok) return setFalla(r.error ?? 'No se pudo descargar el PDF.');
    window.location.href = r.datos.url;
  }

  async function publicarBorrador() {
    if (!(await confirmar({ titulo: '¿Publicar los cambios guardados?', detalle: 'El contrato que se manda a firmar pasa a ser el borrador. Rehacemos el PDF, tarda unos segundos.', accion: 'Publicar', peligro: false }))) return;
    setOcupado('publicar');
    setFalla(null);
    setOk(null);
    const r = await llamarSobres<{ estado: string; avisos: string[] }>({ accion: 'crm_publicar', cliente_id: clienteId });
    setOcupado(null);
    if (!r.ok) return setFalla(r.error ?? 'No se pudo publicar.');
    publicado(r.datos.estado);
  }

  async function descartarBorrador() {
    if (!(await confirmar({ titulo: '¿Descartar los cambios sin publicar?', detalle: 'El contrato queda como estaba. No se puede deshacer.', accion: 'Descartar' }))) return;
    setOcupado('descartar');
    setFalla(null);
    setOk(null);
    const r = await llamarSobres({ accion: 'crm_descartar', cliente_id: clienteId });
    setOcupado(null);
    if (!r.ok) return setFalla(r.error ?? 'No se pudo descartar.');
    await cargar();
  }

  /** Después de publicar, si está listo, se ofrece mandarlo a firmar ahí mismo. */
  function publicado(estado: string) {
    setEditandoContrato(false);
    if (estado === 'listo') {
      setOk('Cambios publicados. Revisá el PDF si querés y mandalo a firmar.');
      setConfirmando(true);
    } else setFalla('Cambios publicados, pero quedaron datos sin completar. Corregilos antes de mandarlo a firmar.');
    void cargar();
  }

  async function recordar(f: Firmante) {
    setOcupado(f.id);
    setFalla(null);
    setOk(null);
    const r = await llamarSobres({ accion: 'recordar', firmante_id: f.id });
    setOcupado(null);
    if (!r.ok) return setFalla(r.error ?? 'No se pudo reenviar.');
    setOk(`Le reenviamos el mail a ${f.nombre}.`);
    await cargar();
  }

  async function corregirEmail(f: Firmante) {
    setOcupado(`email-${f.id}`);
    setFalla(null);
    setOk(null);
    const r = await llamarSobres<{ invitado: boolean; aviso?: string }>({ accion: 'corregir_email', firmante_id: f.id, email: nuevoEmail });
    setOcupado(null);
    if (!r.ok) return setFalla(r.error ?? 'No se pudo corregir el mail.');
    setEditando(null);
    if (r.datos.aviso) setFalla(r.datos.aviso);
    else setOk(r.datos.invitado ? `Corregimos el mail de ${f.nombre} y le mandamos la invitación. El enlace anterior ya no funciona.` : `Corregimos el mail de ${f.nombre}. El enlace anterior ya no funciona, copiá el nuevo.`);
    await cargar();
  }

  async function bajarFirmado() {
    if (!sobre) return;
    setOcupado('bajar');
    const fallo = await descargarSobre(sobre.id, 'final');
    setOcupado(null);
    if (fallo) setFalla(fallo);
  }

  if (c === undefined) return null;

  // Se puede generar de nuevo mientras no haya un envío en curso ni firmado.
  const puedeGenerar = !soloLectura && !enCurso && !completado && !generando;
  const avisos = Array.isArray(c?.avisos) ? c!.avisos : [];
  const cerrado = sobre && !enCurso && !completado ? sobre : null;

  let texto: string;
  if (generando) texto = 'Armando el contrato con el modelo del servicio. Tarda unos segundos.';
  else if (completado) texto = `Firmado por todos el ${fecha(sobre!.completado_en)}.`;
  else if (enCurso) texto = `En firma${sobre!.entrega === 'enlace' ? ' por enlace' : ''}. Vence el ${fecha(sobre!.vence_en)}.`;
  else if (cerrado) texto = `El envío anterior quedó ${ESTADO_SOBRE[cerrado.estado].texto.toLowerCase()}. ${cerrado.motivo_cierre ?? ''} Podés generarlo y mandarlo de nuevo.`;
  else if (!c) texto = 'Todavía no se generó.';
  else if (c.estado === 'sin_modelo') texto = 'El servicio no tiene contrato modelo. El titular lo elige en CRM › Servicios.';
  else if (c.estado === 'error') texto = `No se pudo armar el contrato. ${c.error ?? ''}`;
  else if (c.estado === 'faltan_datos') texto = 'Faltan datos en la ficha. Completalos y volvé a generarlo antes de mandarlo a firmar.';
  else if (c.estado === 'generando') texto = 'El armado anterior se cortó. Volvé a generarlo.';
  else texto = `Listo para revisar${c.pdf_paginas ? `, ${c.pdf_paginas} ${c.pdf_paginas === 1 ? 'hoja' : 'hojas'}` : ''}${c.editado_en ? `, editado a mano el ${fecha(c.editado_en)}` : ''}. Cuando esté bien, mandalo a firmar.`;

  // Se edita antes de mandarlo: con el contrato armado y sin envío en curso, firmado ni cerrado.
  // Lo editan solo FIRMA, el titular y las áreas Legales u Operaciones (regla 1).
  const abierto = !soloLectura && !generando && !enCurso && !completado && !cerrado && (c?.estado === 'listo' || c?.estado === 'faltan_datos');
  const editable = abierto && editaContrato;
  // Un borrador sin publicar frena el envío para cualquiera, pueda editarlo o no.
  const conBorrador = abierto && Boolean(c?.borrador_ruta);

  return (
    <div className="flex flex-col gap-4">
      <div>
        {etiqueta('Contrato')}
        <p className={`text-sm ${cerrado && !generando ? 'text-peligro-claro' : 'text-calido'}`}>{texto}</p>
      </div>

      {!generando && avisos.length > 0 && !enCurso && !completado && (
        <ul className="flex flex-col gap-1.5 text-xs text-aviso-claro list-disc pl-4">
          {avisos.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}

      {/* Firmantes y seguimiento */}
      {sobre && (enCurso || completado) && (
        <ul className="flex flex-col">
          {firmantes.map((f) => {
            const e = ESTADO_FIRMANTE[f.estado];
            const pendiente = enCurso && f.estado !== 'firmado' && f.estado !== 'rechazado';
            return (
              <li key={f.id} className="py-3 flex flex-wrap items-center justify-between gap-3 border-t border-marfil/12">
                <span className="flex flex-col min-w-0">
                  <span className="text-sm font-medium truncate">{f.nombre}</span>
                  <span className="text-xs text-calido truncate">{f.firmado_en ? `Firmó el ${fechaHora(f.firmado_en)}` : f.email}</span>
                </span>
                <span className="flex items-center gap-2">
                  {/* Por enlace nadie pasa a notificado. Firman a la vez, así que pendiente no es esperar turno. */}
                  <Etiqueta tono={e.tono}>{f.estado === 'pendiente' ? ESTADO_FIRMANTE.notificado.texto : e.texto}</Etiqueta>
                  {pendiente && !soloLectura && enlaces[f.id] && <BotonCopiar texto={enlaces[f.id]} descripcion={`Copiar el enlace de ${f.nombre}`} />}
                  {pendiente && !soloLectura && (
                    <button
                      type="button"
                      title="Corregir el mail"
                      aria-label={`Corregir el mail de ${f.nombre}`}
                      aria-expanded={editando === f.id}
                      onClick={() => {
                        setEditando(editando === f.id ? null : f.id);
                        setNuevoEmail(f.email);
                      }}
                      className="inline-flex items-center justify-center w-9 h-9 border border-marfil/30 text-marfil hover:border-marfil"
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                  )}
                  {pendiente && !soloLectura && (
                    <button
                      type="button"
                      title={f.notificado_en ? 'Reenviar el mail' : 'Mandarle el enlace por mail'}
                      aria-label={`${f.notificado_en ? 'Reenviar el mail' : 'Mandarle el enlace por mail'} a ${f.nombre}`}
                      disabled={ocupado === f.id}
                      onClick={() => void recordar(f)}
                      className="inline-flex items-center justify-center w-9 h-9 border border-marfil/30 text-marfil hover:border-marfil disabled:opacity-50"
                    >
                      <RefreshCw size={15} aria-hidden="true" className={ocupado === f.id ? 'animate-spin' : ''} />
                    </button>
                  )}
                </span>
                {pendiente && !soloLectura && editando === f.id && (
                  <form
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      void corregirEmail(f);
                    }}
                    className="w-full bg-marfil/8 p-4 flex flex-col gap-3"
                  >
                    <label className="flex flex-col gap-1.5">
                      <span className="text-sm font-medium">Mail de {f.nombre}</span>
                      <input
                        type="email"
                        autoFocus
                        value={nuevoEmail}
                        onChange={(ev) => setNuevoEmail(ev.target.value.slice(0, 200))}
                        className="h-11 px-3 bg-transparent border border-marfil/30 text-marfil text-sm focus:outline-none focus:border-marfil"
                      />
                      <span className="text-xs text-calido leading-[1.5]">
                        El enlace anterior deja de funcionar. {sobre.entrega === 'enlace' ? 'Copiá el nuevo y pasáselo.' : 'Le mandamos la invitación al mail nuevo.'} La ficha del cliente no cambia.
                      </span>
                    </label>
                    <div className="flex flex-wrap gap-3">
                      <button type="submit" className={claseBoton} disabled={ocupado === `email-${f.id}` || !nuevoEmail.trim() || nuevoEmail.trim().toLowerCase() === f.email.toLowerCase()}>
                        {ocupado === `email-${f.id}` ? 'Guardando…' : 'Guardar'}
                      </button>
                      <button type="button" className={claseSecundario} onClick={() => setEditando(null)}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {conBorrador && (
        <div className="bg-marfil/8 p-4 flex flex-col gap-3">
          <p className="text-sm">
            <strong>Hay cambios sin publicar</strong>, guardados el {fecha(c!.borrador_en ?? null)}. {editable
              ? 'Para mandarlo a firmar, publicalos o descartalos.'
              : 'Para mandarlo a firmar, los tiene que publicar o descartar FIRMA, el titular o quien tiene el área Legales u Operaciones.'}
          </p>
          {editable && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <button type="button" className={claseBoton} disabled={ocupado !== null} onClick={() => setEditandoContrato(true)}>
                <PencilLine size={15} aria-hidden="true" /> Seguir editando
              </button>
              <button type="button" className={claseSecundario} disabled={ocupado !== null} onClick={() => void publicarBorrador()}>
                <Send size={15} aria-hidden="true" /> {ocupado === 'publicar' ? 'Publicando…' : 'Publicar'}
              </button>
              <button type="button" className={claseSecundario} disabled={ocupado !== null} onClick={() => void descartarBorrador()}>
                <Trash2 size={15} aria-hidden="true" /> {ocupado === 'descartar' ? 'Descartando…' : 'Descartar'}
              </button>
            </div>
          )}
        </div>
      )}

      {falla && <p className="text-sm text-peligro-claro">{falla}</p>}
      {ok && <p className="text-sm text-bosque-claro">{ok}</p>}

      {/* Confirmación antes de mandar */}
      {confirmando && (
        <div className="bg-marfil/8 p-4 flex flex-col gap-3">
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Cómo les llega">
            {(
              [
                ['mail', 'Por mail', 'Le llega un mail al cliente y a quien firma por la empresa, y confirman con un código.'],
                ['enlace', 'Compartir el enlace', 'No sale ningún mail. Copiás el enlace de cada uno y se lo pasás, por ejemplo en el onboarding. Firman sin código.'],
              ] as const
            ).map(([clave, rotulo, ayuda]) => (
              <label key={clave} className="flex items-start gap-3 cursor-pointer">
                <input type="radio" name={`entrega-${clienteId}`} checked={entrega === clave} onChange={() => setEntrega(clave)} className="mt-1 w-4 h-4 accent-marfil shrink-0" />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{rotulo}</span>
                  <span className="text-xs text-calido leading-[1.5]">{ayuda}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="text-sm">Firman a la vez. ¿Lo mandamos?</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={claseBoton} disabled={ocupado === 'enviar'} onClick={() => void enviar()}>
              <Send size={15} aria-hidden="true" /> {ocupado === 'enviar' ? 'Enviando…' : entrega === 'enlace' ? 'Sí, crear los enlaces' : 'Sí, mandar a firmar'}
            </button>
            <button type="button" className={claseSecundario} onClick={() => setConfirmando(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {!confirmando && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {completado ? (
            <button type="button" className={claseBoton} disabled={ocupado === 'bajar'} onClick={() => void bajarFirmado()}>
              <ArrowDown size={15} aria-hidden="true" /> {ocupado === 'bajar' ? 'Preparando…' : 'Descargar firmado'}
            </button>
          ) : (
            !soloLectura &&
            !enCurso &&
            !generando &&
            c?.estado === 'listo' &&
            !cerrado &&
            !conBorrador && (
              <button type="button" className={claseBoton} onClick={() => setConfirmando(true)}>
                <Send size={15} aria-hidden="true" /> Mandar a firmar
              </button>
            )
          )}
          {editable && !conBorrador && (
            <button type="button" className={c?.estado === 'listo' ? claseSecundario : claseBoton} onClick={() => setEditandoContrato(true)}>
              <PencilLine size={15} aria-hidden="true" /> Editar
            </button>
          )}
          {!generando && (c?.estado === 'listo' || c?.estado === 'faltan_datos' || sobre) && (
            <button type="button" className={claseSecundario} disabled={ocupado === 'ver'} onClick={() => void verPdf()}>
              <Eye size={15} aria-hidden="true" /> {ocupado === 'ver' ? 'Abriendo…' : completado ? 'Ver firmado' : 'Ver contrato'}
            </button>
          )}
          {!generando && !completado && (c?.estado === 'listo' || c?.estado === 'faltan_datos' || sobre) && (
            <button type="button" className={claseSecundario} disabled={ocupado === 'bajar'} onClick={() => void bajarPdf()}>
              <ArrowDown size={15} aria-hidden="true" /> {ocupado === 'bajar' ? 'Preparando…' : 'Descargar PDF'}
            </button>
          )}
          {puedeGenerar && (
            <button type="button" className={c && c.estado !== 'sin_modelo' && c.estado !== 'error' && !cerrado ? claseSecundario : claseBoton} onClick={() => void generar()}>
              <RotateCcw size={15} aria-hidden="true" /> {c ? 'Generar de nuevo' : 'Generar contrato'}
            </button>
          )}
          {sobre && (
            <Enlace a={`/portal/firmas/${sobre.id}`} className={claseSecundario}>
              <ArrowUpRight size={15} aria-hidden="true" /> Seguimiento
            </Enlace>
          )}
        </div>
      )}

      {otros.length > 0 && (
        <div>
          {etiqueta('Otros documentos vinculados')}
          <ul className="flex flex-col">
            {otros.map((o) => {
              const e = ESTADO_SOBRE[o.estado];
              const fallido = o.estado === 'rechazado' || o.estado === 'vencido' || o.estado === 'anulado';
              const cuando =
                o.estado === 'completado' ? `Firmado el ${fecha(o.completado_en)}` : o.estado === 'en_curso' ? `Vence el ${fecha(o.vence_en)}` : `${e.texto} el ${fecha(o.cerrado_en)}`;
              return (
                <li key={o.id} className="py-3 flex flex-col gap-1.5 border-t border-marfil/12">
                  <span className="flex flex-wrap items-center justify-between gap-3">
                    <Enlace a={`/portal/firmas/${o.id}`} className="text-sm font-medium underline underline-offset-4 decoration-marfil/40 hover:decoration-marfil min-w-0 truncate">
                      {o.titulo}
                    </Enlace>
                    <Etiqueta tono={e.tono}>{e.texto}</Etiqueta>
                  </span>
                  <span className={`text-xs ${fallido ? 'text-peligro-claro' : 'text-calido'}`}>
                    {cuando}.{fallido && o.motivo_cierre ? ` ${o.motivo_cierre}` : ''}
                    {fallido ? ' Hay que volver a mandarlo.' : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {editandoContrato && (
        <Suspense fallback={null}>
          <EditorContrato
            clienteId={clienteId}
            nombre={nombre}
            alCerrar={() => {
              setEditandoContrato(false);
              void cargar();
            }}
            alCambiar={() => void cargar()}
            alPublicar={publicado}
          />
        </Suspense>
      )}

      {vista && (
        <Ventana etiqueta="Contrato" alCerrar={() => setVista(null)} posicion="center" tamano="lg" className="!p-0 tab:max-w-[900px] h-[calc(var(--visual-viewport-height,100vh)-32px)] tab:h-[92vh] overflow-y-auto bg-marfil text-tinta flex flex-col">
            <div className="sticky top-0 z-20 bg-marfil flex items-center justify-between gap-4 px-5 py-3 border-b border-tinta/12">
              <span className="eyebrow text-[11px] text-piedra">{completado ? 'Contrato firmado' : 'Vista previa del contrato'}</span>
              <button type="button" onClick={() => setVista(null)} aria-label="Cerrar" className="w-9 h-9 inline-flex items-center justify-center hover:bg-marfil-oscuro">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <Suspense fallback={<p className="eyebrow text-piedra p-8">Cargando</p>}>
              <Visor url={vista} titulo="Contrato" />
            </Suspense>
        </Ventana>
      )}
    </div>
  );
};
