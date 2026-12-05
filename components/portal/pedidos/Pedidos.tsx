import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ClipboardList, Copy, Download, Plus, Upload, Send, Trash2, TriangleAlert } from 'lucide-react';
import { Button } from '../../Button';
import { supabase } from '../supabase';
import { navegar } from '../navegacion';
import { useVistaPrevia } from '../vistaPrevia';
import { avisarPorMail } from '../asuntos';
import { Aviso, Encabezado, Enlace, Interruptor, Marco, claseInput } from '../ui';
import { AreaTexto } from '../AreaTexto';
import { permisosDe, type Organizacion, type Perfil } from '../tipos';
import { MODELOS, modeloDe, type ClaveModelo } from './modelos';
import { idModeloPropio, modeloDesdePropio, rutaModeloPropio, type DefinicionFormulario, type ModeloPropio } from './propio';
import { EXTENSIONES_ACEPTADAS, descargarArchivo, liberarModeloContrato, registrarDescarga, subirArchivoDocumento, BUCKET_DOCUMENTOS } from '../descargas';
import type { Documento } from '../tipos';
import {
  avance,
  datosPendientes,
  es,
  esquemaDe,
  faltantes,
  filas,
  lista,
  resumen,
  resumenTexto,
  respuestasIniciales,
  SUMAR,
  texto,
  visible,
  type Fila,
  type Modelo,
  type Pregunta,
  type Respuestas,
  type Valor,
} from './formulario';
import { mensajeAmable } from '../errores';
import { claseBotonHero } from '../../Button';
import { confirmar } from '../confirmar';
import { avisar } from '../avisar';

/**
 * Pedidos de contrato en /portal/pedidos/<modelo> (nuevo) y /portal/pedidos/<id>.
 * El titular o el Account Manager responden por pasos y el borrador se guarda solo.
 * Al enviarlo se abre un asunto de tipo Contrato con las respuestas en la
 * pestaña Formulario. Los datos de la persona pueden quedar para después y
 * completarse desde el asunto. Las condiciones se guardan como esquema de
 * la empresa: el próximo pedido arranca con ellas y solo pide los datos
 * de la persona. Cuando FIRMA entrega el contrato final queda como modelo
 * (documentos.modelo_contrato) y cada persona nueva se suma con el
 * formulario corto (paraSumar): sus datos, honorarios y una nota. Las
 * reglas de la base están en las migraciones 0034, 0035, 0062 y 0063.
 * Además de closer y setter, cada empresa puede tener modelos propios que
 * FIRMA arma desde Administración › Formularios (propio.ts, migración 0068),
 * en /portal/pedidos/modelo-<id>. No llevan esquema ni formulario corto, y
 * al enviarlos el pedido guarda una copia del formulario.
 */

export interface PedidoContrato {
  id: string;
  organizacion_id: string;
  modelo: ClaveModelo | 'propio';
  /** El modelo propio de la empresa con el que se responde (0068). */
  modelo_propio_id?: string | null;
  /** Copia del formulario al enviar. Sin enviar, se usa el modelo como esté. */
  formulario?: DefinicionFormulario | null;
  titulo: string | null;
  respuestas: Respuestas;
  asunto_id: string | null;
  enviado_en: string | null;
  creado_en: string;
  actualizado_en: string;
}

export interface EsquemaContrato {
  id: string;
  organizacion_id: string;
  modelo: keyof typeof MODELOS;
  respuestas: Respuestas;
  actualizado_en: string;
}

/** El formulario de un pedido ya creado. Nulo si es de un modelo propio que todavía no se cargó o ya no existe. */
function modeloDePedido(p: Pick<PedidoContrato, 'modelo' | 'respuestas'>, propio: DefinicionFormulario | null): Modelo | null {
  if (p.modelo === 'propio') return propio ? modeloDesdePropio(propio) : null;
  return modeloDe(p.modelo, p.respuestas ?? {});
}

/** Marca en las respuestas de un pedido que arrancó de un esquema, con su fecha. */
const DESDE_ESQUEMA = '_esquema';

/** Guarda las condiciones como esquema de la empresa: reemplaza el que hubiera. */
async function guardarEsquemaDe(modelo: Modelo, orgId: string, r: Respuestas, existente: EsquemaContrato | null): Promise<string | null> {
  if (!supabase) return 'Portal sin configurar.';
  const { [DESDE_ESQUEMA]: _marca, [SUMAR]: _sumar, ...resto } = esquemaDe(modelo, r);
  const { error: e } = existente
    ? await supabase.from('esquemas_contrato').update({ respuestas: resto }).eq('id', existente.id)
    : await supabase.from('esquemas_contrato').insert({ organizacion_id: orgId, modelo: modelo.clave, respuestas: resto });
  return e ? e.message : null;
}

const claseTextarea = `${claseInput.replace('h-10', 'min-h-[96px]')} py-3 leading-[1.5]`;
/** Una línea que crece si la respuesta no entra. */
const claseCrece = `${claseInput.replace('h-10', 'min-h-10')} py-2 leading-[1.5]`;
const ZONA = 'America/Argentina/Buenos_Aires';
const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { timeZone: ZONA, day: 'numeric', month: 'long', year: 'numeric' });

export const Pedido: React.FC<{ perfil: Perfil; organizacion: Organizacion | null; ruta: string }> = ({ perfil, organizacion, ruta }) => {
  const vista = useVistaPrevia();
  const parte = ruta.replace(/^\/portal\/pedidos\/?/, '');
  const modeloNuevo = parte in MODELOS ? (parte as keyof typeof MODELOS) : null;
  // Formulario nuevo de un modelo propio de la empresa.
  const propioNuevo = idModeloPropio(parte);
  const [propio, setPropio] = useState<DefinicionFormulario | null>(null);
  const propioId = useRef<string | null>(null);
  const orgId = vista?.orgId ?? organizacion?.id ?? null;
  const puedeEditar = !vista && perfil.rol !== 'admin' && permisosDe(perfil.rol).casos && Boolean(orgId);

  const [pedido, setPedido] = useState<PedidoContrato | null | undefined>(undefined);
  const [respuestas, setRespuestas] = useState<Respuestas>({});
  const [paso, setPaso] = useState(0);
  const [guardado, setGuardado] = useState<'' | 'guardando' | 'listo' | 'error'>('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sucio = useRef(false);
  const idRef = useRef<string | null>(null);
  const enCurso = useRef<Promise<void>>(Promise.resolve());
  const asuntoCreado = useRef<string | null>(null);
  const [esquema, setEsquema] = useState<EsquemaContrato | null>(null);
  const [conEsquema, setConEsquema] = useState(true);
  const [enviadoSinEsquema, setEnviadoSinEsquema] = useState<string | null>(null);
  // Pedido enviado: el cliente completa los datos de la persona.
  const [editandoDatos, setEditandoDatos] = useState(() => new URLSearchParams(window.location.search).get('datos') === '1');
  const [nota, setNota] = useState<string | null>(null);

  const clave = pedido ? pedido.modelo : propioNuevo ? 'propio' : modeloNuevo;
  const esPropio = clave === 'propio';
  // Se arma una sola vez por definición: el guardado automático depende de que el modelo no cambie en cada render.
  const modeloPropio = useMemo(() => (propio ? modeloDesdePropio(propio) : null), [propio]);
  const modelo: Modelo | null = !clave ? null : clave === 'propio' ? modeloPropio : modeloDe(clave, respuestas);

  useEffect(() => {
    if (!supabase) return;
    if (propioNuevo) {
      void supabase
        .from('modelos_contrato')
        .select('*')
        .eq('id', propioNuevo)
        .maybeSingle()
        .then(({ data }) => {
          const m = (data as ModeloPropio | null) ?? null;
          propioId.current = m?.id ?? null;
          setPropio(m);
          setConEsquema(false);
          if (m) setRespuestas(respuestasIniciales(modeloDesdePropio(m)));
          setPedido(null);
        });
      return;
    }
    if (modeloNuevo) {
      const iniciales = respuestasIniciales(MODELOS[modeloNuevo]);
      if (!orgId) {
        const sumar = new URLSearchParams(window.location.search).get('sumar') === '1';
        setRespuestas(sumar ? { ...iniciales, [SUMAR]: 'si' } : iniciales);
        setPedido(null);
        return;
      }
      // Sin la migración 0035 la consulta falla y se arranca de cero.
      void supabase
        .from('esquemas_contrato')
        .select('*')
        .eq('organizacion_id', orgId)
        .eq('modelo', modeloNuevo)
        .maybeSingle()
        .then(({ data }) => {
          const e = (data as EsquemaContrato | null) ?? null;
          setEsquema(e);
          // Sumar a alguien con el contrato modelo: los honorarios arrancan con los del último pedido, si hay.
          const sumar = new URLSearchParams(window.location.search).get('sumar') === '1';
          setConEsquema(!e && !sumar);
          setRespuestas(sumar ? { ...iniciales, ...(e?.respuestas ?? {}), [SUMAR]: 'si' } : e ? { ...iniciales, ...e.respuestas, [DESDE_ESQUEMA]: e.actualizado_en } : iniciales);
          setPedido(null);
        });
      return;
    }
    void supabase
      .from('pedidos_contrato')
      .select('*')
      .eq('id', parte)
      .maybeSingle()
      .then(async ({ data, error: e }) => {
        if (e || !data) {
          setError(e && perfil.rol === 'admin' ? `${e.message}. Revisá que la migración 0034_pedidos_contrato.sql esté corrida en Supabase.` : 'No existe ese formulario o no tenés acceso.');
          setPedido(null);
          return;
        }
        const p = data as PedidoContrato;
        idRef.current = p.id;
        if (p.modelo === 'propio') {
          // Enviado: la copia con la que se respondió. Borrador: el modelo como esté hoy.
          let def: DefinicionFormulario | null = p.formulario ?? null;
          if (!def && p.modelo_propio_id) {
            const { data: m } = await supabase!.from('modelos_contrato').select('*').eq('id', p.modelo_propio_id).maybeSingle();
            def = (m as ModeloPropio | null) ?? null;
          }
          propioId.current = p.modelo_propio_id ?? null;
          setPropio(def);
          setConEsquema(false);
          if (!def) setError('Este formulario ya no está disponible. Escribinos por el chat de un asunto y lo vemos.');
        }
        setPedido(p);
        setRespuestas(p.respuestas ?? {});
        if (p.modelo !== 'propio' && !p.enviado_en && orgId)
          void supabase!
            .from('esquemas_contrato')
            .select('*')
            .eq('organizacion_id', p.organizacion_id)
            .eq('modelo', p.modelo)
            .maybeSingle()
            .then(({ data: d }) => {
              setEsquema((d as EsquemaContrato | null) ?? null);
              setConEsquema(!d);
            });
      });
  }, [parte, modeloNuevo, propioNuevo]); // eslint-disable-line react-hooks/exhaustive-deps

  // FIRMA y Ver como abren el formulario nuevo para ver cómo es, sin guardar nada.
  const prueba = !puedeEditar && !pedido;
  const soloLectura = Boolean(pedido?.enviado_en) || (!puedeEditar && Boolean(pedido));

  /** Guarda en orden: el primer guardado crea el borrador y los siguientes lo actualizan. */
  const guardar = useCallback(
    (r: Respuestas): Promise<void> => {
      const m = modelo;
      if (!supabase || !m || !orgId || !puedeEditar || soloLectura) return Promise.resolve();
      const sb = supabase;
      const titulo = texto(r, m.claveTitulo).trim() || null;
      enCurso.current = enCurso.current.then(async () => {
        setGuardado('guardando');
        if (!idRef.current) {
          const { data, error: e } = await sb
            .from('pedidos_contrato')
            .insert({ organizacion_id: orgId, modelo: m.clave, titulo, respuestas: r, ...(m.clave === 'propio' ? { modelo_propio_id: propioId.current } : {}) })
            .select('*')
            .single();
          if (e || !data) return setGuardado('error');
          idRef.current = (data as PedidoContrato).id;
          setPedido(data as PedidoContrato);
          window.history.replaceState({}, '', `/portal/pedidos/${idRef.current}`);
        } else {
          const { error: e } = await sb.from('pedidos_contrato').update({ titulo, respuestas: r }).eq('id', idRef.current);
          if (e) return setGuardado('error');
        }
        sucio.current = false;
        setGuardado('listo');
      });
      return enCurso.current;
    },
    [modelo, orgId, puedeEditar, soloLectura],
  );

  // Guardado automático un segundo después del último cambio.
  useEffect(() => {
    if (!sucio.current) return;
    const t = window.setTimeout(() => void guardar(respuestas), 1000);
    return () => window.clearTimeout(t);
  }, [respuestas, guardar]);

  // Si un guardado falló (por ejemplo, sin conexión), se reintenta solo cuando vuelve la conexión.
  useEffect(() => {
    if (guardado !== 'error') return;
    const reintentar = () => void guardar(respuestas);
    window.addEventListener('online', reintentar);
    return () => window.removeEventListener('online', reintentar);
  }, [guardado, respuestas, guardar]);

  const cambiar = (clave: string, valor: Valor) => {
    sucio.current = true;
    setRespuestas((r) => ({ ...r, [clave]: valor }));
  };

  function irA(n: number) {
    if (sucio.current) void guardar(respuestas);
    setPaso(n);
    setError(null);
    window.scrollTo(0, 0);
  }

  async function descartar() {
    if (!supabase || !idRef.current) return navegar('/portal/documentos/equipo');
    if (!(await confirmar({ titulo: '¿Descartar este borrador?', detalle: 'Se borran las respuestas que cargaste.', accion: 'Descartar' }))) return;
    await enCurso.current;
    const { error: e } = await supabase.from('pedidos_contrato').delete().eq('id', idRef.current);
    if (e) return setError(`No se pudo borrar. ${e.message}`);
    navegar('/portal/documentos/equipo');
  }

  async function enviar() {
    if (!supabase || !modelo || !orgId) return;
    const sb = supabase;
    // Con condiciones de FIRMA, lo que FIRMA dejó sin responder no frena al cliente.
    const pendientes = faltantes(modelo, respuestas);
    if (pendientes.length) return setError('Faltan respuestas obligatorias. Están marcadas abajo.');
    setEnviando(true);
    setError(null);
    await guardar(respuestas);
    await enCurso.current;
    if (!idRef.current) {
      setEnviando(false);
      return setError('No pudimos guardar el formulario. Probá de nuevo.');
    }
    const titulo = modelo.tituloAsunto(respuestas).slice(0, 140);
    // Si el asunto ya se abrió en un intento anterior, se reutiliza.
    if (!asuntoCreado.current) {
      const { data, error: e1 } = await sb.from('asuntos').insert({ organizacion_id: orgId, titulo, tipo: 'contrato', estado: 'en_curso', creado_por: perfil.id }).select('id').single();
      if (e1 || !data) {
        setEnviando(false);
        return setError(mensajeAmable(e1, 'No se pudo abrir el asunto.'));
      }
      asuntoCreado.current = data.id as string;
      const nombre = texto(respuestas, modelo.claveTitulo).trim();
      await sb.from('asunto_mensajes').insert({
        asunto_id: data.id,
        texto: texto(respuestas, SUMAR)
          ? `Sumamos un ${modelo.persona} nuevo${nombre ? `, ${nombre},` : ''} con el contrato modelo. ${es(respuestas, 'honorarios_iguales', 'cambian') ? 'Cambian los honorarios.' : 'Cobra igual que en el modelo.'} Las respuestas están en la pestaña Formulario.`
          : `Completé el formulario del ${modelo.titulo.toLowerCase()}${nombre ? ` de ${nombre}` : ''}. Las respuestas están en la pestaña Formulario.`,
      });
    }
    const asuntoId = asuntoCreado.current;
    const { error: e2 } = await sb.from('pedidos_contrato').update({ asunto_id: asuntoId, enviado_en: new Date().toISOString() }).eq('id', idRef.current);
    if (e2) {
      setEnviando(false);
      return setError(`El asunto se abrió, pero el formulario no quedó vinculado. Probá enviar de nuevo. ${e2.message}`);
    }
    await avisarPorMail('asunto', asuntoId);
    if (conEsquema && modelo.clave !== 'propio') {
      const fallo = await guardarEsquemaDe(modelo, orgId, respuestas, esquema);
      if (fallo) {
        setEnviando(false);
        return setEnviadoSinEsquema(asuntoId);
      }
    }
    navegar(`/portal/asuntos/${asuntoId}?pestana=formulario&enviado=1`);
  }

  /** Después de enviar: guarda los datos de la persona y le avisa a FIRMA por el chat. */
  async function guardarDatos() {
    if (!supabase || !modelo || !pedido?.asunto_id) return;
    const sb = supabase;
    setEnviando(true);
    setError(null);
    const titulo = texto(respuestas, modelo.claveTitulo).trim() || null;
    const { error: e } = await sb.from('pedidos_contrato').update({ titulo, respuestas }).eq('id', pedido.id);
    if (e) {
      setEnviando(false);
      return setError(`No se pudieron guardar los datos. ${e.message}`);
    }
    const { data: msj } = await sb
      .from('asunto_mensajes')
      .insert({ asunto_id: pedido.asunto_id, texto: `Completé los datos del ${modelo.persona}${titulo ? `: ${titulo}` : ''}. Están en la pestaña Formulario.` })
      .select('id')
      .single();
    if (msj) await avisarPorMail('mensaje', msj.id as string);
    setPedido({ ...pedido, titulo, respuestas });
    setEnviando(false);
    setEditandoDatos(false);
    setNota(`Guardamos los datos del ${modelo.persona} y le avisamos a FIRMA por el chat del asunto.`);
  }

  if (pedido === undefined) {
    return (
      <Marco perfil={perfil}>
        <p className="wrap py-14 eyebrow text-piedra">Cargando</p>
      </Marco>
    );
  }

  if (!modelo) {
    return (
      <Marco perfil={perfil}>
        <div className="wrap py-14 flex flex-col gap-6 items-start">
          <Aviso tipo="error">{error ?? 'No existe ese formulario o no tenés acceso.'}</Aviso>
          <Button variant="ghost" onClick={() => navegar('/portal/documentos/equipo')}>
            Volver a los contratos con tu equipo
          </Button>
        </div>
      </Marco>
    );
  }

  const secciones = modelo.secciones;
  const enRevision = paso >= secciones.length;
  const seccion = secciones[Math.min(paso, secciones.length - 1)];
  const { respondidas, total } = avance(modelo, respuestas);
  const pendientes = faltantes(modelo, respuestas);
  const nombre = texto(respuestas, modelo.claveTitulo).trim();
  const desdeEsquema = texto(respuestas, DESDE_ESQUEMA);
  const faltanDatos = datosPendientes(modelo, respuestas);
  const seccionDatos = secciones.find((x) => x.porContrato) ?? null;
  // Sumar a alguien con el contrato modelo: el formulario corto, sin esquema.
  const sumando = texto(respuestas, SUMAR) !== '';
  // Con esquema, de los datos de la persona se pasa directo a revisar.
  const siguiente = !sumando && desdeEsquema && seccion.porContrato ? secciones.length : paso + 1;

  const encabezado = (
    <Encabezado
      eyebrow={
        <Enlace a={pedido?.asunto_id ? `/portal/asuntos/${pedido.asunto_id}` : '/portal/documentos/equipo'} className="inline-flex items-center gap-2 hover:text-bosque">
          <ArrowLeft size={14} aria-hidden="true" /> {pedido?.asunto_id ? 'Volver al asunto' : 'Contratos con tu equipo'}
        </Enlace>
      }
      titulo={
        esPropio ? (
          <>
            {modelo.titulo}
            {nombre && <span className="text-bosque"> · {nombre}</span>}
          </>
        ) : (
          <>
            {modelo.titulo.replace(new RegExp(` de ${modelo.persona}$`), ' de ')}
            <span className="text-bosque">{nombre || modelo.persona}</span>
          </>
        )
      }
      bajada={
        soloLectura
          ? pedido?.enviado_en
            ? `Enviado a FIRMA el ${fecha(pedido.enviado_en)}.`
            : 'Solo lectura.'
          : prueba
            ? 'Vista previa: así lo completan el titular y el Account Manager. Podés recorrerlo, pero no se guarda ni se envía.'
            : modelo.bajada
      }
      acciones={
        soloLectura || prueba ? undefined : (
          <span className="text-sm text-piedra self-center" aria-live="polite">
            {guardado === 'guardando' ? (
              'Guardando…'
            ) : guardado === 'error' ? (
              <span className="text-peligro">
                No se guardó el último cambio.{' '}
                <button type="button" onClick={() => void guardar(respuestas)} className="underline underline-offset-4 font-medium">
                  Reintentar
                </button>
              </span>
            ) : guardado === 'listo' ? (
              'Borrador guardado'
            ) : (
              ''
            )}
          </span>
        )
      }
    />
  );

  if (soloLectura) {
    const completaDatos = Boolean(pedido?.enviado_en) && puedeEditar && seccionDatos;
    return (
      <Marco perfil={perfil}>
        {encabezado}
        <div className="wrap py-10 desk:py-14 max-w-[900px] flex flex-col gap-8">
          {error && <Aviso tipo="error">{error}</Aviso>}
          {nota && <Aviso tipo="ok">{nota}</Aviso>}
          {completaDatos && editandoDatos ? (
            <section className="flex flex-col gap-6 bg-marfil-oscuro p-6 desk:p-8">
              <div className="flex flex-col gap-2">
                <h2 className="h3">{seccionDatos.titulo}</h2>
                <p className="text-piedra text-[15px] leading-[1.6]">Las condiciones ya están en manos de FIRMA. Acá solo se completan los datos del {modelo.persona}, y le avisamos por el chat del asunto.</p>
              </div>
              {seccionDatos.preguntas
                .filter((p) => visible(p, respuestas))
                .map((p) => (
                  <CampoPregunta key={p.clave} pregunta={p} respuestas={respuestas} alCambiar={(clave, valor) => setRespuestas((r) => ({ ...r, [clave]: valor }))} />
                ))}
              <div className="flex flex-wrap gap-3">
                <Button type="button" onClick={() => void guardarDatos()} disabled={enviando}>
                  {enviando ? 'Guardando…' : `Guardar datos del ${modelo.persona}`}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setRespuestas(pedido?.respuestas ?? {});
                    setEditandoDatos(false);
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </section>
          ) : completaDatos ? (
            <div className="flex flex-wrap items-center justify-between gap-4 bg-marfil-oscuro px-6 py-5">
              <p className="text-[15px]">{faltanDatos ? `Faltan datos del ${modelo.persona}. Completalos cuando se sume.` : `Si cambió algún dato del ${modelo.persona}, lo podés corregir.`}</p>
              <Button type="button" size="sm" onClick={() => setEditandoDatos(true)}>
                {faltanDatos ? `Completar datos del ${modelo.persona}` : `Editar datos del ${modelo.persona}`}
              </Button>
            </div>
          ) : null}
          <ListaRespuestas modelo={modelo} respuestas={respuestas} />
        </div>
      </Marco>
    );
  }

  return (
    <Marco perfil={perfil}>
      {encabezado}
      <div className="wrap py-10 desk:py-14 grid gap-10 desk:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label="Pasos del formulario" className="flex flex-col gap-1 min-w-0 desk:sticky desk:top-28 desk:self-start">
          <p className="eyebrow text-piedra mb-3">
            {respondidas} de {total} respondidas
          </p>
          <div className="h-1 bg-marfil-oscuro mb-4" aria-hidden="true">
            <div className="h-full bg-bosque transition-[width] duration-300" style={{ width: `${total ? Math.round((respondidas / total) * 100) : 0}%` }} />
          </div>
          <ol className="flex desk:flex-col gap-1 overflow-x-auto scrollbar-hide -mx-1 px-1">
            {[...secciones.map((s) => s.titulo), 'Revisar y enviar'].map((t, i) => {
              const activo = i === paso;
              const conFaltas = i < secciones.length && pendientes.some((f) => f.seccion.clave === secciones[i].clave);
              return (
                <li key={t} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => irA(i)}
                    aria-current={activo ? 'step' : undefined}
                    className={`w-full text-left flex items-center gap-3 px-3 py-2 text-sm transition-colors duration-150 ${activo ? 'bg-tinta text-marfil' : 'hover:bg-marfil-oscuro'}`}
                  >
                    <span className={`tabular-nums text-xs ${activo ? 'text-calido' : 'text-piedra'}`}>{String(i + 1).padStart(2, '0')}</span>
                    <span className="whitespace-nowrap">{t}</span>
                    {conFaltas && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-peligro" aria-label="Falta una respuesta obligatoria" />}
                  </button>
                </li>
              );
            })}
          </ol>
          {pedido && puedeEditar && (
            <button type="button" onClick={() => void descartar()} className="mt-6 self-start inline-flex items-center gap-2 h-10 px-3 -ml-3 text-sm font-medium text-peligro transition-colors duration-150 hover:bg-peligro-suave">
              <Trash2 size={15} aria-hidden="true" /> Descartar borrador
            </button>
          )}
        </nav>

        <div className="flex flex-col gap-8 min-w-0 max-w-[760px]">
          {error && <Aviso tipo="error">{error}</Aviso>}

          {enRevision ? (
            <>
              <div className="flex flex-col gap-3">
                <h2 className="h3">Revisar y enviar</h2>
                <p className="text-piedra text-[15px] leading-[1.6]">
                  Así nos llegan tus respuestas. Al enviar se abre un asunto de contrato y nos ponemos en contacto en un plazo de hasta 7 días. Ahí podés subir el manual o los guiones en Documentos.
                </p>
              </div>
              {enviadoSinEsquema && (
                <Aviso tipo="info">
                  Le enviamos el formulario a FIRMA y nos ponemos en contacto en un plazo de hasta 7 días, pero el esquema no se pudo guardar.{' '}
                  <Enlace a={`/portal/asuntos/${enviadoSinEsquema}?pestana=formulario&enviado=1`} className="underline underline-offset-2">
                    Ir al asunto
                  </Enlace>
                </Aviso>
              )}
              {faltanDatos && seccionDatos && (
                <Aviso tipo="info">Los datos del {modelo.persona} quedan pendientes. Los completás desde el asunto cuando se sume.</Aviso>
              )}
              {pendientes.length > 0 && (
                <Aviso tipo="error">
                  Faltan respuestas obligatorias:{' '}
                  {pendientes.map((f, i) => (
                    <React.Fragment key={f.pregunta.clave}>
                      {i > 0 && ', '}
                      <button type="button" className="underline underline-offset-2" onClick={() => irA(secciones.indexOf(f.seccion))}>
                        {f.pregunta.etiqueta.toLowerCase()}
                      </button>
                    </React.Fragment>
                  ))}
                  .
                </Aviso>
              )}
              <ListaRespuestas modelo={modelo} respuestas={respuestas} alEditar={(c) => irA(secciones.findIndex((s) => s.clave === c))} />
              {!sumando && !esPropio && (
                <div className="bg-marfil-oscuro p-5">
                  <Interruptor
                    activo={conEsquema}
                    alCambiar={setConEsquema}
                    deshabilitado={prueba}
                    etiqueta={esquema ? 'Actualizar el esquema guardado con estas condiciones' : 'Guardar estas condiciones como esquema'}
                    ayuda={
                      esquema
                        ? `El esquema actual es del ${fecha(esquema.actualizado_en)}. Si lo actualizás, los próximos contratos arrancan con lo de este.`
                        : `El próximo contrato de ${modelo.persona} arranca con honorarios y demás condiciones cargados. Solo vas a completar los datos del ${modelo.persona}.`
                    }
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-3 pt-2">
                <Button type="button" onClick={() => void enviar()} disabled={enviando || prueba || Boolean(enviadoSinEsquema) || pendientes.length > 0}>
                  <Send size={16} aria-hidden="true" /> {enviando ? 'Enviando…' : 'Enviar a FIRMA'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => irA(secciones.length - 1)}>
                  Anterior
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-3">
                <p className="eyebrow text-piedra">
                  Paso {paso + 1} de {secciones.length + 1}
                </p>
                <h2 className="h3">{seccion.titulo}</h2>
                <p className="text-piedra text-[15px] leading-[1.6]">{seccion.bajada}</p>
              </div>
              {sumando && seccion.porContrato && (
                <Aviso tipo="info">
                  Sumás un {modelo.persona} nuevo con tu contrato modelo. Completá sus datos, o dejalos para después, y en el paso siguiente elegí si cobra igual que en el modelo.
                </Aviso>
              )}
              {!sumando && desdeEsquema && seccion.porContrato && (
                <Aviso tipo="info">
                  Arrancamos con el esquema que guardaste el {fecha(desdeEsquema)}: honorarios y demás condiciones ya están cargados. Completá los datos del {modelo.persona}, o dejalos para después, y revisá antes de enviar.
                </Aviso>
              )}
              <div className="flex flex-col gap-8">
                {seccion.preguntas
                  .filter((p) => visible(p, respuestas))
                  .map((p) => (
                    <CampoPregunta key={p.clave} pregunta={p} respuestas={respuestas} alCambiar={cambiar} />
                  ))}
              </div>
              <div className="flex flex-wrap gap-3 pt-4 border-t border-tinta/12">
                <Button type="button" onClick={() => irA(siguiente)} className="mt-4">
                  {siguiente === secciones.length ? 'Revisar' : 'Siguiente'} <ArrowRight size={16} aria-hidden="true" />
                </Button>
                {paso > 0 && (
                  <Button type="button" variant="ghost" onClick={() => irA(paso - 1)} className="mt-4">
                    Anterior
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Marco>
  );
};

export default Pedido;

/* ------------------------------------------------------------------ */
/* Una pregunta                                                         */
/* ------------------------------------------------------------------ */
const Nota: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="flex gap-2.5 border-l-[3px] border-peligro bg-peligro-suave px-4 py-3 text-sm leading-[1.5] text-peligro-fuerte">
    <TriangleAlert size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

const claseOpcion = (activa: boolean) =>
  `flex items-start gap-3 px-4 py-3 text-left text-[15px] border transition-colors duration-150 ${activa ? 'border-bosque bg-bosque-suave' : 'border-tinta/22 bg-white hover:border-tinta/45'}`;

const Marca: React.FC<{ activa: boolean; redonda?: boolean }> = ({ activa, redonda }) => (
  <span aria-hidden="true" className={`shrink-0 mt-0.5 w-[18px] h-[18px] border flex items-center justify-center ${redonda ? 'rounded-full' : ''} ${activa ? 'bg-bosque border-bosque text-marfil' : 'border-tinta/45 bg-white'}`}>
    {activa && (redonda ? <span className="w-1.5 h-1.5 rounded-full bg-marfil" /> : <Check size={12} strokeWidth={3} />)}
  </span>
);

export const CampoPregunta: React.FC<{ pregunta: Pregunta; respuestas: Respuestas; alCambiar: (clave: string, valor: Valor) => void }> = ({ pregunta: p, respuestas: r, alCambiar }) => {
  const id = `p-${p.clave}`;
  const alerta = p.alerta?.(r) ?? null;
  const valor = texto(r, p.clave);
  const elegidas = lista(r, p.clave);
  const conOtra = p.otra && (valor === 'otra' || elegidas.includes('otra'));

  let control: React.ReactNode;
  switch (p.tipo) {
    case 'texto':
      control = <AreaTexto id={id} sinDictado rows={1} className={claseCrece} value={valor} placeholder={p.ejemplo} maxLength={300} onChange={(e) => alCambiar(p.clave, e.target.value)} />;
      break;
    case 'largo':
      control = <AreaTexto id={id} className={claseTextarea} value={valor} placeholder={p.ejemplo} maxLength={3000} onChange={(e) => alCambiar(p.clave, e.target.value)} />;
      break;
    case 'sino':
      control = (
        <div role="radiogroup" aria-labelledby={`${id}-e`} className="flex gap-3">
          {[
            ['si', 'Sí'],
            ['no', 'No'],
          ].map(([v, t]) => (
            <button key={v} type="button" role="radio" aria-checked={valor === v} onClick={() => alCambiar(p.clave, v)} className={`${claseOpcion(valor === v)} min-w-[96px] justify-center`}>
              {t}
            </button>
          ))}
        </div>
      );
      break;
    case 'opcion':
    case 'varias': {
      const multiple = p.tipo === 'varias';
      const opciones = [...(p.opciones ?? []), ...(p.otra ? [{ valor: 'otra', texto: 'Otra' }] : [])];
      control = (
        <div role={multiple ? 'group' : 'radiogroup'} aria-labelledby={`${id}-e`} className="grid gap-2 tab:grid-cols-2">
          {opciones.map((o) => {
            const activa = multiple ? elegidas.includes(o.valor) : valor === o.valor;
            return (
              <button
                key={o.valor}
                type="button"
                role={multiple ? 'checkbox' : 'radio'}
                aria-checked={activa}
                onClick={() => (multiple ? alCambiar(p.clave, activa ? elegidas.filter((x) => x !== o.valor) : [...elegidas, o.valor]) : alCambiar(p.clave, activa ? '' : o.valor))}
                className={claseOpcion(activa)}
              >
                <Marca activa={activa} redonda={!multiple} />
                <span>{o.texto}</span>
              </button>
            );
          })}
        </div>
      );
      break;
    }
    case 'tabla': {
      const columnas = p.columnas ?? [];
      const vacia = Object.fromEntries(columnas.map((c) => [c.clave, ''])) as Fila;
      const actuales = filas(r, p.clave);
      const lineas = actuales.length ? actuales : [vacia];
      const poner = (nuevas: Fila[]) => alCambiar(p.clave, nuevas);
      control = (
        <div className="flex flex-col gap-3">
          {lineas.map((f, i) => (
            <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: `repeat(${columnas.length}, minmax(0, 1fr)) 40px` }}>
              {columnas.map((c) => (
                <label key={c.clave} className="block min-w-0">
                  {i === 0 && <span className="block text-xs text-piedra mb-1.5">{c.titulo}</span>}
                  <input
                    className={claseInput}
                    value={f[c.clave] ?? ''}
                    placeholder={i === 0 ? c.ejemplo : undefined}
                    aria-label={`${c.titulo}, fila ${i + 1}`}
                    maxLength={200}
                    onChange={(e) => poner(lineas.map((x, j) => (j === i ? { ...x, [c.clave]: e.target.value } : x)))}
                  />
                </label>
              ))}
              <button
                type="button"
                aria-label={`Quitar la fila ${i + 1}`}
                disabled={lineas.length === 1}
                onClick={() => poner(lineas.filter((_, j) => j !== i))}
                className="h-12 flex items-center justify-center text-piedra transition-colors duration-150 hover:text-peligro disabled:opacity-30"
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => poner([...lineas, { ...vacia }])} className="self-start inline-flex items-center gap-2 text-sm font-medium text-bosque underline underline-offset-4">
            <Plus size={15} aria-hidden="true" /> Agregar fila
          </button>
        </div>
      );
      break;
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label id={`${id}-e`} htmlFor={p.tipo === 'texto' || p.tipo === 'largo' ? id : undefined} className="flex flex-col gap-1">
        <span className="text-[16px] font-medium leading-[1.4]">
          {p.etiqueta}
          {p.obligatoria && <span className="text-peligro"> *</span>}
        </span>
        {p.ayuda && <span className="text-sm text-piedra leading-[1.5]">{p.ayuda}</span>}
      </label>
      {control}
      {conOtra && (
        <input
          className={claseInput}
          value={texto(r, `${p.clave}_otra`)}
          placeholder="¿Cuál?"
          aria-label={`${p.etiqueta}: otra`}
          maxLength={300}
          onChange={(e) => alCambiar(`${p.clave}_otra`, e.target.value)}
        />
      )}
      {alerta && <Nota>{alerta}</Nota>}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Respuestas, como las lee FIRMA                                       */
/* ------------------------------------------------------------------ */
export const ListaRespuestas: React.FC<{ modelo: Modelo; respuestas: Respuestas; alEditar?: (seccion: string) => void }> = ({ modelo, respuestas, alEditar }) => (
  <div className="flex flex-col gap-8">
    {resumen(modelo, respuestas).map(({ seccion, lineas }, i) => (
      <section key={seccion.clave} className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-4 border-b border-tinta/12">
          <h3 className="text-[17px] font-medium pb-2">
            <span className="tabular-nums text-piedra text-sm mr-2">{String(i + 1).padStart(2, '0')}</span>
            {seccion.titulo}
          </h3>
          {alEditar && (
            <button type="button" onClick={() => alEditar(seccion.clave)} className="text-sm text-bosque underline underline-offset-4 pb-2">
              Editar
            </button>
          )}
        </div>
        <dl className="grid gap-x-8 gap-y-3 tab:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] text-[15px]">
          {lineas.map((l) => (
            <React.Fragment key={l.pregunta.clave}>
              <dt className="text-piedra">{l.pregunta.etiqueta}</dt>
              <dd className="flex flex-col gap-2 -mt-2 tab:mt-0 mb-2 tab:mb-0">
                <span className={`whitespace-pre-line ${l.valor ? '' : 'text-piedra italic'}`}>{l.valor || 'Sin responder'}</span>
                {l.alerta && <Nota>{l.alerta}</Nota>}
              </dd>
            </React.Fragment>
          ))}
        </dl>
      </section>
    ))}
  </div>
);

/** Pestaña Formulario del asunto. */
export const FormularioDelAsunto: React.FC<{ pedido: PedidoContrato; empresa: string; puedeCompletar: boolean; esFirma?: boolean }> = ({ pedido, empresa, puedeCompletar, esFirma }) => {
  const [copiado, setCopiado] = useState(false);
  // Recién enviado: la confirmación se muestra una vez y sale de la dirección.
  const [recienEnviado] = useState(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('enviado') !== '1') return false;
    url.searchParams.delete('enviado');
    window.history.replaceState({}, '', url);
    return true;
  });
  const modelo = modeloDePedido(pedido, pedido.formulario ?? null);
  if (!modelo) return <Aviso tipo="info">El formulario de este pedido ya no está disponible.</Aviso>;
  async function copiar() {
    if (!modelo) return;
    const encabezado = `${modelo.tituloAsunto(pedido.respuestas)}${empresa ? ` · ${empresa}` : ''}${pedido.enviado_en ? ` · enviado el ${fecha(pedido.enviado_en)}` : ''}`;
    try {
      await navigator.clipboard.writeText(resumenTexto(modelo, pedido.respuestas, encabezado));
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-piedra">{pedido.enviado_en ? `Enviado el ${fecha(pedido.enviado_en)}.` : 'Borrador.'} Para cambiar las condiciones, escribilo en el chat.</p>
        <Button type="button" size="sm" variant="ghost" onClick={() => void copiar()}>
          {copiado ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} {copiado ? 'Copiado' : 'Copiar respuestas'}
        </Button>
      </div>
      {recienEnviado && puedeCompletar && (
        <Aviso tipo="ok">
          <strong>Recibimos tu formulario.</strong> Nos ponemos en contacto en un plazo de hasta 7 días. Mientras tanto, si querés sumar algo, escribinos en el chat o subí archivos en Documentos.
        </Aviso>
      )}
      {datosPendientes(modelo, pedido.respuestas) && (
        <Aviso tipo="info">
          {puedeCompletar ? (
            <>
              Faltan datos del {modelo.persona}.{' '}
              <Enlace a={`/portal/pedidos/${pedido.id}?datos=1`} className="underline underline-offset-2 font-medium">
                Completalos acá
              </Enlace>{' '}
              cuando se sume.
            </>
          ) : (
            `Faltan datos del ${modelo.persona}. El cliente los completa cuando se sume y te llega el aviso por el chat.`
          )}
        </Aviso>
      )}
      {puedeCompletar && !datosPendientes(modelo, pedido.respuestas) && (
        <Enlace a={`/portal/pedidos/${pedido.id}?datos=1`} className="self-start text-sm text-bosque underline underline-offset-4">
          Editar datos del {modelo.persona}
        </Enlace>
      )}
      {esFirma && pedido.enviado_en && pedido.modelo !== 'propio' && <EntregarModelo pedido={pedido} modelo={pedido.modelo} />}
      <ListaRespuestas modelo={modelo} respuestas={pedido.respuestas} />
    </div>
  );
};

/**
 * Solo FIRMA, en la pestaña Formulario del asunto: sube el contrato final
 * y lo deja como contrato modelo de la empresa en Contratos con tu equipo
 * (migración 0063). Si había otro modelo, sigue en la sección sin la marca.
 * Le avisa al cliente por el chat del asunto.
 */
const EntregarModelo: React.FC<{ pedido: PedidoContrato; modelo: ClaveModelo }> = ({ pedido, modelo: clave }) => {
  const modelo = MODELOS[clave];
  const [actual, setActual] = useState<Documento | null | undefined>(undefined);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(() => {
    if (!supabase) return;
    void supabase
      .from('documentos')
      .select('*')
      .eq('organizacion_id', pedido.organizacion_id)
      .eq('modelo_contrato', clave)
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (e) setError(`${e.message}. Revisá que la migración 0063_contrato_modelo.sql esté corrida en Supabase.`);
        setActual((data as Documento | null) ?? null);
      });
  }, [pedido.organizacion_id, clave]);

  useEffect(cargar, [cargar]);

  async function entregar() {
    if (!supabase || !archivo) return;
    const sb = supabase;
    setSubiendo(true);
    setError(null);
    const subida = await subirArchivoDocumento(archivo, 'equipo');
    if ('error' in subida) {
      setSubiendo(false);
      return setError(subida.error);
    }
    const fallo = await liberarModeloContrato(pedido.organizacion_id, clave);
    if (fallo) {
      await sb.storage.from(BUCKET_DOCUMENTOS).remove([subida.ruta]);
      setSubiendo(false);
      return setError(fallo);
    }
    const { error: e } = await sb.from('documentos').insert({
      seccion: 'equipo',
      organizacion_id: pedido.organizacion_id,
      titulo: modelo.titulo,
      descripcion: `Tu contrato modelo de ${modelo.persona}. Cada ${modelo.persona} nuevo se suma con él desde esta sección.`,
      areas: ['direccion'],
      orden: 0,
      activo: true,
      modelo_contrato: clave,
      archivo_ruta: subida.ruta,
      archivo_nombre: archivo.name,
      archivo_bytes: archivo.size,
    });
    if (e) {
      await sb.storage.from(BUCKET_DOCUMENTOS).remove([subida.ruta]);
      setSubiendo(false);
      return setError(mensajeAmable(e));
    }
    if (pedido.asunto_id) {
      const { data: msj } = await sb
        .from('asunto_mensajes')
        .insert({
          asunto_id: pedido.asunto_id,
          texto: `Te dejamos el ${modelo.titulo.toLowerCase()} en Documentos › Contratos con tu equipo. Queda como tu modelo: cuando se sume otro ${modelo.persona}, entrá ahí y tocá «Sumar un ${modelo.persona} nuevo».`,
        })
        .select('id')
        .single();
      if (msj) await avisarPorMail('mensaje', msj.id as string);
    }
    setSubiendo(false);
    setArchivo(null);
    avisar(`Listo. Quedó como su ${modelo.titulo.toLowerCase()} modelo y le avisamos por el chat.`);
    cargar();
  }

  return (
    <section className="flex flex-col gap-4 bg-marfil-oscuro p-6">
      <div className="flex flex-col gap-1.5">
        <h3 className="text-[17px] font-medium">Contrato modelo</h3>
        <p className="text-[15px] leading-[1.6] text-piedra">
          {actual
            ? `Ya tiene su ${modelo.titulo.toLowerCase()} modelo: ${actual.archivo_nombre ?? actual.titulo}, del ${fecha(actual.actualizado_en)}. Si subís otro, lo reemplaza como modelo y el anterior sigue en la sección.`
            : `Subí el contrato final. Queda en Contratos con tu equipo para que lo bajen, y cada ${modelo.persona} nuevo se suma con él.`}
        </p>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 h-11 px-5 border border-tinta/30 bg-white text-sm font-medium cursor-pointer hover:border-tinta/60">
          <input type="file" accept={EXTENSIONES_ACEPTADAS} className="sr-only" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
          {archivo ? archivo.name : 'Elegir archivo'}
        </label>
        <Button type="button" onClick={() => void entregar()} disabled={!archivo || subiendo || actual === undefined}>
          <Upload size={16} aria-hidden="true" /> {subiendo ? 'Subiendo…' : actual ? 'Reemplazar el modelo' : 'Cargar como modelo'}
        </Button>
      </div>
    </section>
  );
};

/* ------------------------------------------------------------------ */
/* Acceso desde Documentos › Contratos con tu equipo                    */
/* ------------------------------------------------------------------ */
const claseAccion = claseBotonHero('light', 'md');

/** vistaPrevia: FIRMA o Ver como, que abren el formulario sin guardar. Una tarjeta por modelo. */
export const PedidosEquipo: React.FC<{ orgId: string | null; vistaPrevia: boolean }> = ({ orgId, vistaPrevia }) => {
  const [borradores, setBorradores] = useState<PedidoContrato[]>([]);
  const [esquemas, setEsquemas] = useState<EsquemaContrato[]>([]);
  const [contratos, setContratos] = useState<Documento[]>([]);
  // Modelos armados por FIRMA para esta empresa (0068), con su contrato modelo si lo tienen.
  const [propios, setPropios] = useState<ModeloPropio[]>([]);
  const [docsPropios, setDocsPropios] = useState<Documento[]>([]);

  useEffect(() => {
    if (!supabase || !orgId) return;
    let vivo = true;
    // Sin la migración 0068 la consulta falla y quedan solo closer y setter.
    void supabase
      .from('modelos_contrato')
      .select('*')
      .eq('organizacion_id', orgId)
      .eq('activo', true)
      .order('orden')
      .order('creado_en')
      .then(async ({ data }) => {
        const lista = (data as ModeloPropio[] | null) ?? [];
        if (!vivo) return;
        setPropios(lista);
        const ids = lista.map((m) => m.documento_id).filter((x): x is string => Boolean(x));
        if (!ids.length) return;
        const { data: ds } = await supabase!.from('documentos').select('*').in('id', ids).eq('activo', true);
        if (vivo) setDocsPropios((ds as Documento[] | null) ?? []);
      });
    void supabase
      .from('pedidos_contrato')
      .select('*')
      .eq('organizacion_id', orgId)
      .is('enviado_en', null)
      .order('actualizado_en', { ascending: false })
      .then(({ data }) => {
        if (vivo) setBorradores((data as PedidoContrato[]) ?? []);
      });
    void supabase
      .from('esquemas_contrato')
      .select('*')
      .eq('organizacion_id', orgId)
      .then(({ data }) => {
        if (vivo) setEsquemas((data as EsquemaContrato[]) ?? []);
      });
    // Sin la migración 0063 la consulta falla y las tarjetas siguen como antes.
    void supabase
      .from('documentos')
      .select('*')
      .eq('organizacion_id', orgId)
      .eq('activo', true)
      .not('modelo_contrato', 'is', null)
      .then(({ data }) => {
        if (vivo) setContratos((data as Documento[]) ?? []);
      });
    return () => {
      vivo = false;
    };
  }, [orgId]);

  async function borrarEsquema(esquema: EsquemaContrato) {
    if (!supabase) return;
    if (!(await confirmar({ titulo: '¿Borrar el esquema?', detalle: 'El próximo contrato arranca con las preguntas completas.', accion: 'Borrar' }))) return;
    const { error: e } = await supabase.from('esquemas_contrato').delete().eq('id', esquema.id);
    if (!e) setEsquemas((xs) => xs.filter((x) => x.id !== esquema.id));
  }

  return (
    <div className="grid gap-6 desk:grid-cols-2">
      {Object.values(MODELOS).map((modelo) => (
        <TarjetaPedido
          key={modelo.clave}
          modelo={modelo}
          contrato={contratos.find((d) => d.modelo_contrato === modelo.clave) ?? null}
          esquema={esquemas.find((e) => e.modelo === modelo.clave) ?? null}
          borradores={borradores.filter((b) => b.modelo === modelo.clave)}
          vistaPrevia={vistaPrevia}
          alBorrarEsquema={borrarEsquema}
        />
      ))}
      {propios.map((m) => (
        <TarjetaPedido
          key={m.id}
          modelo={modeloDesdePropio(m)}
          ruta={rutaModeloPropio(m.id)}
          descarga={docsPropios.find((d) => d.id === m.documento_id) ?? null}
          contrato={null}
          esquema={null}
          borradores={borradores.filter((b) => b.modelo === 'propio' && b.modelo_propio_id === m.id)}
          vistaPrevia={vistaPrevia}
          alBorrarEsquema={borrarEsquema}
        />
      ))}
    </div>
  );
};

const TarjetaPedido: React.FC<{
  modelo: Modelo;
  /** El contrato final que entregó FIRMA. Con él, la tarjeta pasa a bajarlo y sumar personas. */
  contrato: Documento | null;
  esquema: EsquemaContrato | null;
  borradores: PedidoContrato[];
  vistaPrevia: boolean;
  alBorrarEsquema: (e: EsquemaContrato) => void;
  /** Modelo propio: la ruta de su formulario y, si FIRMA lo cargó, su contrato modelo para bajar. */
  ruta?: string;
  descarga?: Documento | null;
}> = ({ modelo, contrato, esquema, borradores, vistaPrevia, alBorrarEsquema, ruta, descarga }) => {
  const propio = modelo.clave === 'propio';
  const preguntas = modelo.secciones.reduce((n, s) => n + s.preguntas.length, 0);
  const [error, setError] = useState<string | null>(null);

  async function descargar(d: Documento) {
    setError(null);
    const fallo = await descargarArchivo(d);
    if (fallo) return setError(fallo);
    if (!vistaPrevia) registrarDescarga(d);
  }

  return (
    <article className="tarjeta-servicio">
      <div className="relative flex items-center gap-4">
        <div className="icon-box">
          <ClipboardList size={26} strokeWidth={1.8} />
        </div>
        <span className="eyebrow text-[11px] text-calido">{contrato ? 'Contrato listo' : propio ? `Formulario · ${preguntas} ${preguntas === 1 ? 'pregunta' : 'preguntas'}` : esquema ? 'Formulario · unos 3 minutos' : 'Formulario · unos 10 minutos'}</span>
      </div>
      <h3 className="h3 relative">{contrato ? `Tu ${modelo.titulo.toLowerCase()}` : `Pedir un ${modelo.titulo.toLowerCase()}`}</h3>
      {contrato ? (
        <p className="relative text-[15px] leading-[1.6] text-calido max-w-[60ch]">
          Es tu modelo, actualizado el {fecha(contrato.actualizado_en)}. Cuando se sume otro {modelo.persona}, cargá sus datos y si cobra igual o distinto: te preparamos su contrato en el asunto.
        </p>
      ) : (
        <p className="relative text-[15px] leading-[1.6] text-calido max-w-[60ch]">{modelo.descripcion}</p>
      )}
      {!contrato && esquema && (
        <p className="relative text-[15px] leading-[1.6] text-marfil">
          Tenés un esquema guardado el {fecha(esquema.actualizado_en)}: el próximo contrato solo pide los datos del {modelo.persona}.
          {!vistaPrevia && (
            <>
              {' '}
              <button type="button" onClick={() => alBorrarEsquema(esquema)} className="text-calido underline underline-offset-4 hover:text-marfil">
                Borrar esquema
              </button>
            </>
          )}
        </p>
      )}
      {error && <p className="relative text-[14px] text-marfil">{error}</p>}
      {borradores.length > 0 && (
        <ul className="relative flex flex-col gap-2 text-[15px]">
          {borradores.map((b) => {
            const { respondidas, total } = avance(b.modelo === 'propio' ? modelo : modeloDe(b.modelo, b.respuestas ?? {}), b.respuestas ?? {});
            return (
              <li key={b.id} className="flex flex-wrap items-baseline gap-x-3">
                <Enlace a={`/portal/pedidos/${b.id}`} className="font-medium text-marfil underline underline-offset-4 decoration-marfil/40 hover:decoration-marfil">
                  {b.titulo || 'Borrador sin nombre'}
                </Enlace>
                <span className="text-[13px] text-calido">
                  {respondidas} de {total} respondidas · {fecha(b.actualizado_en)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="relative mt-auto pt-4 flex flex-wrap items-center gap-3">
        {contrato ? (
          <>
            <Enlace a={`/portal/pedidos/${modelo.clave}?sumar=1`} className={claseAccion}>
              <Plus size={16} aria-hidden="true" /> Sumar un {modelo.persona} nuevo
            </Enlace>
            {contrato.archivo_ruta ? (
              <button type="button" onClick={() => void descargar(contrato)} className="inline-flex items-center gap-2 h-11 px-4 text-sm font-medium text-marfil underline underline-offset-4 hover:text-white">
                <Download size={16} aria-hidden="true" /> Descargar
              </button>
            ) : contrato.url ? (
              <a href={contrato.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 h-11 px-4 text-sm font-medium text-marfil underline underline-offset-4 hover:text-white">
                <Download size={16} aria-hidden="true" /> Abrir
              </a>
            ) : null}
          </>
        ) : (
          <>
            <Enlace a={ruta ?? `/portal/pedidos/${modelo.clave}`} className={claseAccion}>
              {vistaPrevia ? (
                <>
                  <ArrowRight size={16} aria-hidden="true" /> Ver el formulario
                </>
              ) : (
                <>
                  <Plus size={16} aria-hidden="true" /> {borradores.length ? 'Empezar otro' : 'Completar el formulario'}
                </>
              )}
            </Enlace>
            {descarga?.archivo_ruta ? (
              <button type="button" onClick={() => void descargar(descarga)} className="inline-flex items-center gap-2 h-11 px-4 text-sm font-medium text-marfil underline underline-offset-4 hover:text-white">
                <Download size={16} aria-hidden="true" /> Descargar el modelo
              </button>
            ) : descarga?.url ? (
              <a href={descarga.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 h-11 px-4 text-sm font-medium text-marfil underline underline-offset-4 hover:text-white">
                <Download size={16} aria-hidden="true" /> Abrir el modelo
              </a>
            ) : null}
          </>
        )}
      </div>
    </article>
  );
};
