import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Quote } from 'lucide-react';
import { Button } from '../../Button';
import { supabase } from '../supabase';
import { mensajeAmable } from '../errores';
import { Aviso, Cifras, Etiqueta, TituloSeccion, claseInput } from '../ui';
import { useVistaPrevia } from '../vistaPrevia';
import { fechaLarga, isoLocal } from './tipos';
import {
  BANDA_ATENCION,
  BANDA_LEGAL,
  REGLAS_CHAT,
  SECCIONES,
  catalogoChat,
  type AnalisisChatCompleto,
  type CodigoCatalogoChat,
  type HallazgoChat,
} from './analisisChatDatos';
import { confirmar } from '../confirmar';

/**
 * Informe del análisis de un chat de WhatsApp (migración 0083).
 *   Quien lidera   ve la atención y los compromisos apenas termina el
 *                  análisis, y lo legal (promesas y conflicto) recién
 *                  aprobado por FIRMA. La persona del chat no lo ve.
 *   FIRMA          ve todo. Descarta o restaura códigos con motivo (la base
 *                  recalcula), aprueba o descarta lo legal y puede pedir
 *                  que se vuelva a analizar.
 * En «Ver como», FIRMA ve lo que vería la empresa. Abrir el informe queda
 * en la bitácora (lo anota chat_analisis_leer).
 */

const LIMITES =
  'Lo marcó Claude con citas textuales del chat, y el sistema verificó cada cita. Describe lo que se escribió, no evalúa a la persona, y no mide tiempos ni horarios. La persona del chat no ve este análisis. Es un insumo para una conversación con ella, no una sanción.';

const fecha = (iso: string) => fechaLarga(isoLocal(new Date(iso)));

export const AnalisisChat: React.FC<{
  analisisId: string;
  esStaff: boolean;
  /** Quien lidera puede volver a pedir un análisis que falló. */
  puedePedir: boolean;
  personaDe: (id: string | null) => string | null;
  cliente: string | null;
  alVolver: (mensaje?: string) => void;
  alCambiar: () => void;
}> = ({ analisisId, esStaff, puedePedir, personaDe, cliente, alVolver, alCambiar }) => {
  const vistaPrevia = Boolean(useVistaPrevia());
  const comoFirma = esStaff && !vistaPrevia;
  const [datos, setDatos] = useState<AnalisisChatCompleto | null>(null);
  const [catalogo, setCatalogo] = useState<Map<string, CodigoCatalogoChat>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [descartando, setDescartando] = useState<{ codigo: string; motivo: string } | null>(null);
  const [motivoLegal, setMotivoLegal] = useState<string | null>(null);

  async function cargar() {
    if (!supabase) return;
    const { data, error: e } = await supabase.rpc('chat_analisis_leer', { p_analisis: analisisId });
    if (e) return setError(mensajeAmable(e, 'No pudimos abrir el análisis.'));
    const a = data as AnalisisChatCompleto;
    setDatos(a);
    if (a.version) setCatalogo(await catalogoChat(a.version));
  }

  useEffect(() => {
    setDatos(null);
    setDescartando(null);
    setMotivoLegal(null);
    window.scrollTo(0, 0);
    void cargar();
  }, [analisisId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function correr(accion: () => PromiseLike<{ error: { message: string } | null }>, mensaje: string, volver = false) {
    setOcupado(true);
    setError(null);
    setOk(null);
    const { error: e } = await accion();
    setOcupado(false);
    if (e) return setError(mensajeAmable(e));
    alCambiar();
    if (volver) return alVolver(mensaje);
    setOk(mensaje);
    setDescartando(null);
    setMotivoLegal(null);
    await cargar();
  }

  const codigos = datos?.codigos ?? [];
  const descartados = useMemo(() => new Set(codigos.filter((c) => c.descartado).map((c) => c.codigo)), [codigos]);
  const nombre = (codigo: string) => catalogo.get(codigo)?.nombre ?? codigo;

  const volver = (
    <button type="button" onClick={() => alVolver()} className="inline-flex items-center gap-1.5 text-sm hover:text-bosque self-start">
      <ArrowLeft size={14} aria-hidden="true" /> Volver a la atención
    </button>
  );

  if (!datos) {
    return (
      <section className="flex flex-col gap-6">
        {volver}
        {error ? (
          <Aviso tipo="error">{error}</Aviso>
        ) : (
          <p className="text-piedra text-sm" role="status">
            Cargando…
          </p>
        )}
      </section>
    );
  }

  const titulo = cliente ?? datos.titulo?.replace(/^WhatsApp con /, '') ?? 'Chat';
  const eyebrow = ['Análisis del chat', personaDe(datos.equipo_miembro_id), datos.ocurrida_en ? fecha(datos.ocurrida_en) : null].filter(Boolean).join(' · ');

  if (datos.estado !== 'listo') {
    const reintentar = datos.estado === 'error' && (puedePedir || comoFirma) && !vistaPrevia;
    return (
      <section className="flex flex-col gap-6">
        {volver}
        <TituloSeccion eyebrow={eyebrow} titulo={titulo} />
        {error && <Aviso tipo="error">{error}</Aviso>}
        <Aviso tipo="info">
          {datos.estado === 'pendiente' ? 'El chat se está analizando. Suele tardar unos minutos.' : 'No pudimos analizar este chat. Podés volver a pedirlo.'}
        </Aviso>
        {comoFirma && datos.error && <p className="text-sm text-piedra">Detalle del error: {datos.error}</p>}
        {reintentar && (
          <div>
            <Button
              size="sm"
              disabled={ocupado}
              onClick={() => void correr(() => supabase!.rpc('chat_analisis_solicitar', { p_interaccion: datos.interaccion_id }), 'Pedimos el análisis de nuevo.', true)}
            >
              Volver a analizar
            </Button>
          </div>
        )}
      </section>
    );
  }

  const d = datos.detalle ?? {};
  const legal = datos.estado_legal;
  const enRevision = legal === 'en_revision';
  // Lo que conviene hacer: lo de la atención y, si se ve lo legal y sigue en pie, lo legal.
  const pautas = [...(d.pautas ?? []), ...(datos.ve_legal && legal !== 'descartado' ? (d.pautas_legales ?? []) : [])];
  const catalogoDe = (codigo: string) => catalogo.get(codigo);
  const fallas = codigos.filter((c) => c.tipo === 'falla' && !c.descartado).length;
  const fortalezas = codigos.filter((c) => c.tipo === 'fortaleza' && !c.descartado).length;
  // Con el detalle vencido no hay citas: quedan los códigos, sin texto.
  const hallazgos: (HallazgoChat & { tipo?: string })[] = d.hallazgos?.length
    ? d.hallazgos.map((h) => ({ ...h, tipo: codigos.find((c) => c.codigo === h.codigo)?.tipo ?? catalogoDe(h.codigo)?.tipo }))
    : codigos.map((c) => ({ codigo: c.codigo, grupo: c.grupo, tipo: c.tipo, de: catalogoDe(c.codigo)?.de ?? 'equipo', intensidad: c.intensidad, cita: '', justificacion: '', cuando: '' }));
  const editable = (grupo: string) => comoFirma && !ocupado && (enRevision || grupo === 'atencion' || grupo === 'compromiso');

  const valorLegal = !datos.ve_legal
    ? enRevision
      ? 'En revisión'
      : legal === 'descartado'
        ? 'Descartado'
        : 'Sin alertas'
    : datos.banda_legal
      ? BANDA_LEGAL[datos.banda_legal].corto
      : 'Sin alertas';

  const botonCodigo = (codigo: string, grupo: string) =>
    !editable(grupo) ? null : descartados.has(codigo) ? (
      <button
        type="button"
        className="text-[13px] underline underline-offset-4 hover:text-bosque"
        onClick={() => void correr(() => supabase!.rpc('chat_analisis_corregir', { p_analisis: datos.id, p_codigo: codigo, p_descartar: false }), `${nombre(codigo)}: restaurado.`)}
      >
        Restaurar
      </button>
    ) : (
      <button type="button" className="text-[13px] underline underline-offset-4 hover:text-peligro" onClick={() => setDescartando({ codigo, motivo: '' })}>
        Descartar
      </button>
    );

  return (
    <section className="flex flex-col gap-7">
      {volver}
      <TituloSeccion
        eyebrow={eyebrow}
        titulo={titulo}
        acciones={
          <div className="flex flex-wrap gap-2 items-center">
            {datos.banda_atencion && <Etiqueta tono={BANDA_ATENCION[datos.banda_atencion].tono}>{BANDA_ATENCION[datos.banda_atencion].texto}</Etiqueta>}
            {datos.ve_legal && datos.banda_legal && legal !== 'descartado' && <Etiqueta tono={BANDA_LEGAL[datos.banda_legal].tono}>{BANDA_LEGAL[datos.banda_legal].texto}</Etiqueta>}
            {comoFirma && enRevision && <Etiqueta tono="alerta">Lo legal, en revisión</Etiqueta>}
          </div>
        }
      />
      {error && <Aviso tipo="error">{error}</Aviso>}
      {ok && <Aviso tipo="ok">{ok}</Aviso>}

      {comoFirma && enRevision && (
        <Aviso tipo="info">
          Revisión de FIRMA. La atención ya la ve quien lidera el equipo; las promesas y las señales de conflicto, recién cuando las apruebes. Descartá lo que no corresponda, con el motivo.
          {d.verificacion?.citas_rechazadas ? ` El sistema ya dejó afuera ${d.verificacion.citas_rechazadas} cita${d.verificacion.citas_rechazadas === 1 ? '' : 's'} que no aparecían textuales.` : ''}
        </Aviso>
      )}
      {!comoFirma && enRevision && (
        <Aviso tipo="info">En este chat hay promesas del equipo o señales de conflicto del cliente que está revisando FIRMA. Las vas a ver acá cuando las apruebe.</Aviso>
      )}
      {legal === 'descartado' && (
        <Aviso tipo="info">FIRMA revisó lo legal de este chat y lo descartó{datos.motivo_legal ? `. Motivo: ${datos.motivo_legal}` : ''}.</Aviso>
      )}
      {datos.detalle_vencido && <Aviso tipo="info">Las citas vencieron junto con el chat, a los 90 días. Quedan las bandas y los códigos.</Aviso>}
      {d.recortado && <p className="text-[13px] text-piedra">El chat era muy largo y se analizaron los mensajes más recientes.</p>}

      <div className="flex flex-col gap-4">
        <Cifras
          items={[
            { titulo: 'Atención', valor: datos.banda_atencion ? BANDA_ATENCION[datos.banda_atencion].corto : '—', alerta: datos.banda_atencion === 'mala' },
            { titulo: 'Lo que falló', valor: fallas, alerta: fallas > 0 },
            { titulo: 'Lo que hizo bien', valor: fortalezas },
            { titulo: 'Riesgo legal', valor: valorLegal, alerta: datos.ve_legal && datos.banda_legal === 'alto' && legal !== 'descartado' },
          ]}
        />
        {(datos.reglas ?? []).map((r) => (
          <p key={r} className="text-sm text-piedra">
            {REGLAS_CHAT[r] ?? r}
          </p>
        ))}
        {d.lectura && <p className="text-tinta text-[15px] leading-relaxed max-w-[75ch]">{d.lectura}</p>}
        {datos.ve_legal && d.lectura_legal && legal !== 'descartado' && (
          <p className="text-tinta text-[15px] leading-relaxed max-w-[75ch]">
            <span className="font-semibold">Lo legal. </span>
            {d.lectura_legal}
          </p>
        )}
      </div>

      {comoFirma && (enRevision || legal === 'aprobado') && (
        <div className="flex flex-wrap gap-3 items-start">
          {enRevision && (
            <Button size="sm" disabled={ocupado} onClick={() => void correr(() => supabase!.rpc('chat_analisis_aprobar', { p_analisis: datos.id }), 'Lo legal quedó aprobado. Ya lo ve quien lidera el equipo.')}>
              Aprobar lo legal
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setMotivoLegal('')}>
            Descartar lo legal
          </Button>
        </div>
      )}

      {descartando && (
        <form
          className="flex flex-col gap-3 border border-borde-suave rounded-control p-4 bg-papel max-w-[640px]"
          onSubmit={(e) => {
            e.preventDefault();
            void correr(
              () => supabase!.rpc('chat_analisis_corregir', { p_analisis: datos.id, p_codigo: descartando.codigo, p_descartar: true, p_motivo: descartando.motivo }),
              `${nombre(descartando.codigo)}: descartado. La base recalculó las bandas.`,
            );
          }}
        >
          <label className="text-sm font-medium">
            Por qué descartás «{nombre(descartando.codigo)}»
            <input
              autoFocus
              className={`${claseInput} mt-1.5`}
              value={descartando.motivo}
              maxLength={300}
              onChange={(e) => setDescartando({ ...descartando, motivo: e.target.value })}
              placeholder="Por ejemplo, era una pregunta, no una queja"
            />
          </label>
          <div className="flex gap-2">
            <Button size="sm" type="submit" disabled={ocupado || descartando.motivo.trim().length < 3}>
              Descartar
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setDescartando(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      {motivoLegal !== null && (
        <form
          className="flex flex-col gap-3 border border-borde-suave rounded-control p-4 bg-papel max-w-[640px]"
          onSubmit={(e) => {
            e.preventDefault();
            void correr(() => supabase!.rpc('chat_analisis_descartar_legal', { p_analisis: datos.id, p_motivo: motivoLegal }), 'Lo legal quedó descartado. La atención sigue a la vista.');
          }}
        >
          <label className="text-sm font-medium">
            Por qué descartás lo legal (lo ve quien lidera el equipo)
            <input
              autoFocus
              className={`${claseInput} mt-1.5`}
              value={motivoLegal}
              maxLength={300}
              onChange={(e) => setMotivoLegal(e.target.value)}
              placeholder="Por ejemplo, la promesa la aclaró el contrato firmado"
            />
          </label>
          <p className="text-[13px] text-piedra">
            La empresa no va a ver las promesas ni las señales de conflicto de este chat, y no se puede volver a aprobar. Para revisarlo de nuevo, hay que volver a analizarlo.
          </p>
          <div className="flex gap-2">
            <Button size="sm" type="submit" disabled={ocupado || motivoLegal.trim().length < 3}>
              Descartar lo legal
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setMotivoLegal(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      {pautas.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-heading font-bold text-[17px]">Qué hacer</h3>
          <ul className="list-disc pl-5 flex flex-col gap-1.5 text-[14.5px] leading-[1.5] max-w-[75ch]">
            {pautas.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {SECCIONES.filter((s) => !s.legal || datos.ve_legal).map((s) => {
        const items = hallazgos.filter((h) => s.es(h) && (comoFirma || !descartados.has(h.codigo)));
        if (!items.length) return null;
        return (
          <div key={s.clave} className="flex flex-col gap-3">
            <h3 className="font-heading font-bold text-[17px]">{s.titulo}</h3>
            <ul className="flex flex-col gap-3">
              {items.map((h, i) => {
                const fuera = descartados.has(h.codigo);
                return (
                  <li key={`${h.codigo}-${i}`} className="bg-papel border border-borde-suave rounded-[14px] px-4 py-3.5 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`text-[14.5px] ${fuera ? 'line-through text-piedra' : 'font-semibold'}`}>
                        {nombre(h.codigo)}
                        {comoFirma && <span className="text-piedra font-normal"> · {h.codigo}</span>}
                      </span>
                      <span className="flex items-center gap-3">
                        {h.intensidad === 2 && <Etiqueta tono={s.legal || h.tipo === 'falla' || h.grupo === 'compromiso' ? 'alerta' : 'bosque'}>Fuerte</Etiqueta>}
                        {botonCodigo(h.codigo, h.grupo)}
                      </span>
                    </div>
                    {h.cita && (
                      <blockquote className="flex gap-2 text-[14px] leading-[1.5]">
                        <Quote size={14} className="text-piedra shrink-0 mt-1" aria-hidden="true" />
                        <span>
                          <span className="italic">«{h.cita}»</span>
                          <span className="block text-[12px] text-piedra mt-0.5">
                            {h.de === 'cliente' ? 'El cliente' : 'El equipo'}
                            {h.cuando ? `, ${h.cuando}` : ''}
                          </span>
                        </span>
                      </blockquote>
                    )}
                    {h.justificacion && <p className="text-[13.5px] text-piedra leading-[1.5]">{h.justificacion}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}

      {hallazgos.length === 0 && <p className="text-sm text-piedra">Claude no marcó nada en este chat: ni fallas ni fortalezas claras.</p>}

      {comoFirma && ((d.descartes?.length ?? 0) > 0 || datos.correcciones.length > 0) && (
        <details className="text-[13.5px]">
          <summary className="cursor-pointer font-semibold">Solo FIRMA: lo que quedó afuera y las correcciones</summary>
          <div className="flex flex-col gap-3 mt-3">
            {(d.descartes ?? []).map((x, i) => (
              <p key={i} className="leading-[1.5]">
                <span className="font-semibold">{x.codigo_evaluado}</span> «{x.fragmento}». <span className="text-piedra">{x.motivo}</span>
                {x.origen === 'verificacion' && <span className="text-piedra"> (verificación)</span>}
              </p>
            ))}
            {datos.correcciones.map((c, i) => (
              <p key={`c-${i}`} className="leading-[1.5]">
                <span className="font-semibold">{c.codigo}</span> {c.accion}
                {c.motivo ? `: ${c.motivo}` : ''} <span className="text-piedra">· {fecha(c.en)}</span>
              </p>
            ))}
            {datos.modelo && <p className="text-piedra">Modelo {datos.modelo}. Libro {datos.version}.</p>}
          </div>
        </details>
      )}

      {comoFirma && (
        <div>
          <Button
            size="sm"
            variant="ghost"
            disabled={ocupado}
            onClick={async () => {
              if (!(await confirmar({ titulo: '¿Volvemos a analizar este chat?', detalle: 'El análisis actual se reemplaza, con sus correcciones.', accion: 'Analizar de nuevo', peligro: false }))) return;
              void correr(() => supabase!.rpc('chat_analisis_solicitar', { p_interaccion: datos.interaccion_id }), 'Pedimos un análisis nuevo del chat.', true);
            }}
          >
            Volver a analizar
          </Button>
        </div>
      )}

      <p className="text-[12.5px] leading-[1.5] text-piedra max-w-[720px]">{LIMITES}</p>
    </section>
  );
};
