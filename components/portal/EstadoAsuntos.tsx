import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, Eye, FileText, Mail, MessageSquare, Paperclip, Plus, RefreshCw, Send, StickyNote, Trash2, Upload } from 'lucide-react';
import { Button } from '../Button';
import { supabase } from './supabase';
import { navegar } from './navegacion';
import { useVistaPrevia } from './vistaPrevia';
import { Aviso, Campo, Encabezado, Enlace, Etiqueta, Marco, Pestanas, claseInput } from './ui';
import { Selector, Fecha } from './campos';
import { permisosDe, type Organizacion, type Perfil } from './tipos';
import {
  AYUDA_SEMAFORO,
  CANALES_SUGERIDOS,
  CAUSAS,
  ROTULO_CAUSA,
  ROTULO_ETAPA,
  ROTULO_RESULTADO,
  ROTULO_SEMAFORO,
  TONO_ETAPA,
  type Caso,
  type Causa,
} from './crm/reglasCasos';
import { dinero, hoyISO } from './crm/tipos';
import { FormularioDelAsunto, type PedidoContrato } from './pedidos/Pedidos';
import { registrarLectura } from './lecturas';
import { VisorComentarios, tipoVisor } from './comentarios/VisorComentarios';
import { rutasDeVersiones } from './editor/versiones';
import {
  BUCKET_ASUNTOS,
  ESTADOS,
  ESTADO_ASUNTO,
  FORMATOS_ASUNTO,
  MAX_BYTES_ASUNTO,
  MOTIVOS,
  MOTIVO_CONFLICTO,
  TIPO_ASUNTO,
  llevaCaso,
  avisarPorMail,
  fechaAsunto,
  fechaHoraAsunto,
  fechaVence,
  pesoArchivo,
  type Archivo,
  type Asunto,
  type EstadoAsunto,
  type Mensaje,
  type MotivoConflicto,
  type Novedad,
  type TipoAsunto,
} from './asuntos';
import { mensajeAmable } from './errores';
import { claseBotonHero } from '../Button';
import { confirmar } from './confirmar';
import { avisar } from './avisar';
import { AreaTexto } from './AreaTexto';

/**
 * Estado de asuntos en /portal/asuntos y /portal/asuntos/:id.
 * Una sola gestión para los trámites con FIRMA y los conflictos de la
 * empresa. Los crean FIRMA o el cliente (titular y Account Manager) y pueden vincularse
 * a un cliente del CRM. Un reclamo de reembolso o contracargo lleva además
 * su caso de conflicto, con los indicadores del protocolo (CRM › Casos de
 * conflicto). Cada asunto tiene un chat en vivo, una bitácora con notas
 * internas o visibles y los documentos que suben las dos partes. Los avisos
 * salen por mail.
 */

const claseTextarea = `${claseInput.replace('h-10', 'min-h-[110px]')} py-3 leading-[1.5]`;
/** Una línea que crece si el texto no entra. */
const claseCrece = `${claseInput.replace('h-10', 'min-h-10')} py-2 leading-[1.5]`;

const rotuloEstado = (e: EstadoAsunto, esFirma: boolean) => (esFirma ? ESTADO_ASUNTO[e].firma : ESTADO_ASUNTO[e].cliente);

export const Asuntos: React.FC<{ perfil: Perfil; organizacion: Organizacion | null; ruta: string }> = ({ perfil, organizacion, ruta }) => {
  const id = ruta.replace(/^\/portal\/asuntos\/?/, '');
  return id ? <Detalle id={id} perfil={perfil} /> : <Lista perfil={perfil} organizacion={organizacion} />;
};

export default Asuntos;

/* ------------------------------------------------------------------ */
/* Lista                                                                */
/* ------------------------------------------------------------------ */
interface Borrador {
  organizacion_id: string;
  titulo: string;
  tipo: TipoAsunto;
  motivo: MotivoConflicto | '';
  cliente_id: string;
  estado: EstadoAsunto;
  proximo_paso: string;
  vence_en: string;
  /** FIRMA la deja como primera novedad. El cliente, como primer mensaje del chat. */
  novedad: string;
  avisar: boolean;
  // Caso de conflicto, para reembolso o contracargo.
  causa: Causa | '';
  canal: string;
  monto_reclamado: string;
  contracargo: boolean;
}

interface ClienteCrm {
  id: string;
  nombre: string;
  codigo: string | null;
}

const Lista: React.FC<{ perfil: Perfil; organizacion: Organizacion | null }> = ({ perfil, organizacion }) => {
  const vista = useVistaPrevia();
  const esFirma = perfil.rol === 'admin' && !vista;
  const orgPropia = vista?.orgId ?? organizacion?.id ?? null;
  const [asuntos, setAsuntos] = useState<Asunto[] | null>(null);
  const [orgs, setOrgs] = useState<{ id: string; nombre: string }[]>([]);
  const [filtro, setFiltro] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientesCrm, setClientesCrm] = useState<ClienteCrm[]>([]);
  const [nombresCliente, setNombresCliente] = useState<Record<string, string>>({});
  // Quien entra solo por su cartera ve los asuntos de sus clientes, pero no abre asuntos nuevos.
  const puedeCrear = !vista && (esFirma || permisosDe(perfil.rol).casos);

  const cargar = useCallback(async () => {
    if (!supabase) return;
    let q = supabase.from('asuntos').select('*').order('actualizado_en', { ascending: false });
    if (!esFirma && orgPropia) q = q.eq('organizacion_id', orgPropia);
    const { data, error: e } = await q;
    if (e) setError(esFirma ? `${e.message}. Revisá que la migración 0017_asuntos.sql esté corrida en Supabase.` : 'No pudimos cargar tus asuntos. Probá recargar la página.');
    const lista = (data as Asunto[]) ?? [];
    setAsuntos(lista);
    const ids = [...new Set(lista.map((a) => a.cliente_id).filter(Boolean) as string[])];
    if (ids.length) {
      const { data: cl } = await supabase.from('crm_clientes').select('id, nombre').in('id', ids);
      setNombresCliente(Object.fromEntries(((cl as { id: string; nombre: string }[]) ?? []).map((c) => [c.id, c.nombre])));
    }
  }, [esFirma, orgPropia]);

  // Clientes del CRM de la empresa del formulario, para vincular el asunto.
  const orgDelBorrador = borrador ? (esFirma ? borrador.organizacion_id : orgPropia) : null;
  useEffect(() => {
    if (!supabase || !orgDelBorrador) return setClientesCrm([]);
    let vigente = true;
    void supabase
      .from('crm_clientes')
      .select('id, nombre, codigo')
      .eq('organizacion_id', orgDelBorrador)
      .order('nombre')
      .then(({ data }) => {
        if (vigente) setClientesCrm((data as ClienteCrm[]) ?? []);
      });
    return () => {
      vigente = false;
    };
  }, [orgDelBorrador]);

  useEffect(() => {
    void cargar();
    if (esFirma && supabase) {
      void supabase
        .from('organizaciones')
        .select('id, nombre')
        .order('nombre')
        .then(({ data }) => setOrgs((data as { id: string; nombre: string }[]) ?? []));
    }
  }, [cargar, esFirma]);

  const empresa = (orgId: string) => orgs.find((o) => o.id === orgId)?.nombre ?? '';
  const texto = busqueda.trim().toLowerCase();
  const visibles = (asuntos ?? []).filter(
    (a) => (!filtro || a.organizacion_id === filtro) && (!texto || a.titulo.toLowerCase().includes(texto) || (a.codigo ?? '').toLowerCase().includes(texto)),
  );
  const abiertos = visibles.filter((a) => a.estado !== 'finalizado');
  const cerrados = visibles.filter((a) => a.estado === 'finalizado');

  function nuevo() {
    setError(null);
    setBorrador({
      organizacion_id: esFirma ? filtro || orgs[0]?.id || '' : orgPropia ?? '',
      titulo: '',
      tipo: esFirma ? 'contrato' : 'conflicto',
      motivo: '',
      cliente_id: '',
      estado: 'en_curso',
      proximo_paso: '',
      vence_en: '',
      novedad: '',
      avisar: true,
      causa: '',
      canal: '',
      monto_reclamado: '',
      contracargo: false,
    });
  }

  const cambiar = (cambios: Partial<Borrador>) => setBorrador((b) => (b ? { ...b, ...cambios } : b));

  // Desde la ficha del CRM: /portal/asuntos?cliente=<id> abre un asunto nuevo con ese cliente vinculado.
  useEffect(() => {
    const clienteId = new URLSearchParams(window.location.search).get('cliente');
    if (!supabase || !clienteId || !puedeCrear) return;
    window.history.replaceState(window.history.state, '', '/portal/asuntos');
    void supabase
      .from('crm_clientes')
      .select('id, organizacion_id')
      .eq('id', clienteId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return setError('No existe ese cliente o no tenés acceso.');
        nuevo();
        cambiar({ organizacion_id: data.organizacion_id as string, cliente_id: data.id as string });
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !borrador) return;
    const titulo = borrador.titulo.trim();
    const motivo = borrador.tipo === 'conflicto' ? borrador.motivo || null : null;
    const conCaso = llevaCaso(motivo);
    const monto = borrador.monto_reclamado.trim() ? Number(borrador.monto_reclamado.replace(',', '.')) : null;
    if (!borrador.organizacion_id) return setError('Elegí la empresa.');
    if (titulo.length < 3) return setError('El título tiene que tener al menos 3 caracteres.');
    if (borrador.tipo === 'conflicto' && !motivo) return setError('Elegí el motivo del conflicto.');
    if (conCaso && !borrador.cliente_id) return setError('Un reembolso o contracargo va vinculado al cliente que lo pide. Elegilo de la lista.');
    if (conCaso && !borrador.causa) return setError('Elegí la causa del reclamo.');
    if (monto !== null && (!Number.isFinite(monto) || monto < 0)) return setError('El monto reclamado no es válido.');
    if (!esFirma && borrador.novedad.trim().length < 2) return setError('Contanos qué pasó, así FIRMA tiene el contexto.');
    setGuardando(true);
    setError(null);
    const { data, error: e1 } = await supabase
      .from('asuntos')
      .insert({
        organizacion_id: borrador.organizacion_id,
        titulo,
        tipo: borrador.tipo,
        estado: esFirma ? borrador.estado : 'en_curso',
        proximo_paso: esFirma ? borrador.proximo_paso.trim() || null : null,
        vence_en: esFirma ? borrador.vence_en || null : null,
        creado_por: perfil.id,
        // Solo si hay algo: así crear un asunto común sigue andando sin la migración 0024.
        ...(motivo ? { motivo } : {}),
        ...(borrador.cliente_id ? { cliente_id: borrador.cliente_id } : {}),
      })
      .select('id')
      .single();
    if (e1 || !data) {
      setGuardando(false);
      return setError(mensajeAmable(e1, 'No se pudo crear el asunto.'));
    }
    const avisos: string[] = [];
    if (conCaso) {
      const { error: e3 } = await supabase.from('crm_casos').insert({
        asunto_id: data.id,
        cliente_id: borrador.cliente_id,
        abierto_en: hoyISO(),
        causa: borrador.causa,
        canal: borrador.canal.trim() || null,
        monto_reclamado: monto,
        contracargo: borrador.contracargo,
        contracargo_resultado: borrador.contracargo ? 'pendiente' : null,
      });
      if (e3) avisos.push(`El caso de conflicto no se pudo abrir (${e3.message}). Abrilo desde CRM › Casos de conflicto.`);
    }
    const texto = borrador.novedad.trim();
    let nota = 'Asunto creado.';
    if (texto && esFirma) {
      const { data: nov, error: e2 } = await supabase.from('asunto_novedades').insert({ asunto_id: data.id, texto }).select('id').single();
      if (e2 || !nov) nota = 'Asunto creado, pero la primera novedad no se pudo guardar.';
      else if (borrador.avisar) {
        const r = await avisarPorMail('novedad', nov.id);
        nota = r.ok ? `Asunto creado. Avisamos por mail a ${r.avisados} ${r.avisados === 1 ? 'persona' : 'personas'}.` : `Asunto creado, pero el aviso por mail no salió. ${r.error ?? ''}`;
      }
    } else if (texto) {
      // Lo que cuenta el cliente abre el chat del asunto y le llega a FIRMA por mail.
      const { data: msj, error: e2 } = await supabase.from('asunto_mensajes').insert({ asunto_id: data.id, texto }).select('id').single();
      if (e2 || !msj) nota = 'Asunto creado, pero tu mensaje no se pudo guardar. Escribilo en el chat del asunto.';
    }
    if (!esFirma) {
      // El mail a FIRMA anuncia el asunto nuevo, con lo que contó el cliente.
      const r = await avisarPorMail('asunto', data.id);
      if (nota === 'Asunto creado.') nota = r.ok ? 'Asunto creado. Le avisamos a FIRMA por mail.' : 'Asunto creado. FIRMA lo ve en el portal.';
    }
    setGuardando(false);
    setBorrador(null);
    avisar([nota, ...avisos].join(' '));
    void cargar();
  }

  return (
    <Marco perfil={perfil}>
      <Encabezado
        eyebrow={esFirma ? 'Asuntos · Todas las empresas' : 'Asuntos'}
        titulo={
          esFirma ? (
            <>
              Asuntos de <span className="text-bosque">tus clientes</span>
            </>
          ) : (
            <>
              Tus asuntos, <span className="text-bosque whitespace-nowrap">siempre al día.</span>
            </>
          )
        }
        bajada={
          esFirma
            ? 'Trámites y conflictos de cada empresa. Las novedades que sumás le llegan por mail al titular y al Account Manager.'
            : 'Trámites y conflictos de tu empresa, con su estado, el próximo paso y las novedades. Cuando algo cambia, te avisamos por mail.'
        }
        acciones={
          puedeCrear && !borrador ? (
            <Button onClick={nuevo}>
              <Plus size={16} aria-hidden="true" /> Nuevo asunto
            </Button>
          ) : undefined
        }
      />

      <div className="wrap py-10 desk:py-14 flex flex-col gap-8">
        {error && <Aviso tipo="error">{error}</Aviso>}

        {borrador && (
          <form onSubmit={crear} className="bg-white border border-tinta/15 p-6 desk:p-8 flex flex-col gap-5 max-w-[820px]">
            <p className="h3">Nuevo asunto</p>
            <div className="grid gap-5 tab:grid-cols-2">
              {esFirma && (
                <Campo etiqueta="Empresa">
                  <Selector className={claseInput} value={borrador.organizacion_id} onChange={(e) => cambiar({ organizacion_id: e.target.value, cliente_id: '' })}>
                    {orgs.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.nombre}
                      </option>
                    ))}
                  </Selector>
                </Campo>
              )}
              <Campo etiqueta="Tipo">
                <Selector className={claseInput} value={borrador.tipo} onChange={(e) => cambiar({ tipo: e.target.value as TipoAsunto, motivo: '' })}>
                  {Object.entries(TIPO_ASUNTO).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </Selector>
              </Campo>
              {borrador.tipo === 'conflicto' && (
                <Campo etiqueta="Motivo" ayuda={borrador.motivo ? MOTIVO_CONFLICTO[borrador.motivo].ayuda : undefined}>
                  <Selector required className={claseInput} value={borrador.motivo} onChange={(e) => cambiar({ motivo: e.target.value as MotivoConflicto | '' })}>
                    <option value="">Elegí</option>
                    {MOTIVOS.map((m) => (
                      <option key={m} value={m}>
                        {MOTIVO_CONFLICTO[m].titulo}
                      </option>
                    ))}
                  </Selector>
                </Campo>
              )}
              <Campo
                etiqueta={llevaCaso(borrador.motivo || null) ? 'Cliente' : 'Cliente (opcional)'}
                ayuda={clientesCrm.length ? 'Si el asunto es sobre un cliente de la empresa, vinculalo: aparece en su ficha del CRM.' : 'La empresa no tiene clientes cargados en el CRM.'}
              >
                <Selector
                  required={llevaCaso(borrador.motivo || null)}
                  className={claseInput}
                  value={borrador.cliente_id}
                  onChange={(e) => cambiar({ cliente_id: e.target.value })}
                  disabled={!clientesCrm.length}
                >
                  <option value="">{llevaCaso(borrador.motivo || null) ? 'Elegí' : 'Sin cliente'}</option>
                  {clientesCrm.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                      {c.codigo ? ` · ${c.codigo}` : ''}
                    </option>
                  ))}
                </Selector>
              </Campo>
            </div>
            <Campo etiqueta="Título" ayuda={esFirma ? 'Lo ve el cliente. Por ejemplo, Registro de la marca ante el INPI.' : 'Una frase corta. Por ejemplo, Reclamo de Juan Pérez por el programa de 6 meses.'}>
              <input required maxLength={140} className={claseInput} value={borrador.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} />
            </Campo>

            {llevaCaso(borrador.motivo || null) && (
              <fieldset className="flex flex-col gap-5 p-5 bg-marfil-oscuro">
                <legend className="eyebrow text-piedra px-1">Caso de conflicto</legend>
                <p className="text-sm text-piedra -mt-2">Con esto se abre su caso y cuenta en los indicadores del protocolo. Etapa, semáforo y decisión se siguen desde el asunto.</p>
                <div className="grid gap-5 tab:grid-cols-2">
                  <Campo etiqueta="Causa">
                    <Selector required className={claseInput} value={borrador.causa} onChange={(e) => cambiar({ causa: e.target.value as Causa | '' })}>
                      <option value="">Elegí</option>
                      {CAUSAS.map((k) => (
                        <option key={k} value={k}>
                          {ROTULO_CAUSA[k]}
                        </option>
                      ))}
                    </Selector>
                  </Campo>
                  <Campo etiqueta="Canal" ayuda="Por dónde llegó el reclamo.">
                    <input list="canales-asunto" maxLength={80} className={claseInput} value={borrador.canal} onChange={(e) => cambiar({ canal: e.target.value })} />
                    <datalist id="canales-asunto">
                      {CANALES_SUGERIDOS.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </Campo>
                  <Campo etiqueta="Monto reclamado" ayuda="Opcional. En la moneda del cliente.">
                    <input inputMode="decimal" className={claseInput} value={borrador.monto_reclamado} onChange={(e) => cambiar({ monto_reclamado: e.target.value })} />
                  </Campo>
                  <label className="flex items-center gap-3 text-[15px] cursor-pointer self-end h-12">
                    <input type="checkbox" className="w-4 h-4 accent-bosque" checked={borrador.contracargo} onChange={(e) => cambiar({ contracargo: e.target.checked })} />
                    Hubo contracargo con la tarjeta
                  </label>
                </div>
              </fieldset>
            )}

            {esFirma && (
              <>
                <div className="grid gap-5 tab:grid-cols-2">
                  <Campo etiqueta="Estado">
                    <Selector className={claseInput} value={borrador.estado} onChange={(e) => cambiar({ estado: e.target.value as EstadoAsunto })}>
                      {ESTADOS.map((e) => (
                        <option key={e} value={e}>
                          {ESTADO_ASUNTO[e].firma}
                        </option>
                      ))}
                    </Selector>
                  </Campo>
                  <Campo etiqueta="Vence" ayuda="Opcional. Un plazo que el cliente tenga que tener presente.">
                    <Fecha className={claseInput} value={borrador.vence_en} onChange={(e) => cambiar({ vence_en: e.target.value })} />
                  </Campo>
                </div>
                <Campo etiqueta="Próximo paso" ayuda="Opcional. Qué sigue y quién lo hace.">
                  <AreaTexto sinDictado rows={1} maxLength={300} className={claseCrece} value={borrador.proximo_paso} onChange={(e) => cambiar({ proximo_paso: e.target.value })} />
                </Campo>
              </>
            )}
            <Campo
              etiqueta={esFirma ? 'Primera novedad' : 'Qué pasó'}
              ayuda={esFirma ? 'Opcional. Queda en el historial del asunto.' : 'Queda como primer mensaje del chat y le avisamos a FIRMA por mail.'}
            >
              <AreaTexto required={!esFirma} maxLength={4000} className={claseTextarea} value={borrador.novedad} onChange={(e) => cambiar({ novedad: e.target.value })} />
            </Campo>
            {esFirma && borrador.novedad.trim() && (
              <label className="flex items-center gap-3 text-[15px] cursor-pointer">
                <input type="checkbox" className="w-4 h-4 accent-bosque" checked={borrador.avisar} onChange={(e) => cambiar({ avisar: e.target.checked })} />
                Avisar por mail al titular y al Account Manager de la empresa
              </label>
            )}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={guardando}>
                {guardando ? 'Creando…' : 'Crear asunto'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setBorrador(null)} disabled={guardando}>
                Cancelar
              </Button>
            </div>
          </form>
        )}

        {(asuntos?.length ?? 0) > 0 && (
          <div className="grid gap-4 tab:grid-cols-2 max-w-[680px]">
            <Campo etiqueta="Buscar">
              <input className={claseInput} placeholder="Código o título, por ejemplo A-TB-001" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            </Campo>
            {esFirma && orgs.length > 1 && (
              <Campo etiqueta="Empresa">
                <Selector className={claseInput} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
                  <option value="">Todas</option>
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nombre}
                    </option>
                  ))}
                </Selector>
              </Campo>
            )}
          </div>
        )}

        {asuntos === null ? (
          <p className="eyebrow text-piedra">Cargando</p>
        ) : visibles.length === 0 && asuntos.length > 0 ? (
          <p className="text-sm text-piedra">No hay asuntos que coincidan con la búsqueda.</p>
        ) : visibles.length === 0 ? (
          <div className="flex flex-col gap-4 p-8 desk:p-10 max-w-[680px] bg-marfil-oscuro">
            <p className="h3">{esFirma ? 'Todavía no hay asuntos' : 'Todavía no tenés asuntos abiertos'}</p>
            <p className="text-[15px] leading-[1.6] text-piedra">
              {esFirma
                ? 'Creá el primero con Nuevo asunto. El cliente lo ve en esta sección y recibe las novedades por mail.'
                : puedeCrear
                  ? 'Acá vas a ver los trámites que FIRMA lleva para tu empresa. Si tenés un conflicto con un cliente o con tu equipo, abrilo con Nuevo asunto.'
                  : 'Acá vas a ver los asuntos de los clientes de tu cartera.'}
            </p>
          </div>
        ) : (
          <>
            <ListaGrupo titulo="En curso" asuntos={abiertos} esFirma={esFirma} empresa={esFirma ? empresa : undefined} clientes={nombresCliente} />
            {cerrados.length > 0 && (
              <details className="group">
                <summary className="eyebrow text-piedra cursor-pointer select-none">Finalizados ({cerrados.length})</summary>
                <div className="pt-5">
                  <ListaGrupo asuntos={cerrados} esFirma={esFirma} empresa={esFirma ? empresa : undefined} clientes={nombresCliente} />
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </Marco>
  );
};

const ListaGrupo: React.FC<{ titulo?: string; asuntos: Asunto[]; esFirma: boolean; empresa?: (id: string) => string; clientes: Record<string, string> }> = ({
  titulo,
  asuntos,
  esFirma,
  empresa,
  clientes,
}) => (
  <section className="flex flex-col gap-4">
    {titulo && <h2 className="eyebrow text-piedra">{titulo} ({asuntos.length})</h2>}
    {asuntos.length === 0 ? (
      <p className="text-sm text-piedra">No hay asuntos en curso.</p>
    ) : (
      <ul className="grid gap-3">
        {asuntos.map((a) => (
          <li key={a.id}>
            <Enlace a={`/portal/asuntos/${a.id}`} className="group flex flex-col tab:flex-row tab:items-center gap-4 bg-white border border-tinta/15 p-5 desk:p-6 transition-colors duration-150 hover:border-bosque">
              <div className="flex flex-col gap-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-3">
                  {a.codigo && <span className="font-mono text-[12px] font-medium text-bosque bg-bosque-suave px-2 py-0.5">{a.codigo}</span>}
                  <span className="eyebrow text-[11px] text-piedra">
                    {a.motivo ? MOTIVO_CONFLICTO[a.motivo].titulo : TIPO_ASUNTO[a.tipo]}
                    {empresa ? ` · ${empresa(a.organizacion_id)}` : ''}
                    {a.cliente_id && clientes[a.cliente_id] ? ` · ${clientes[a.cliente_id]}` : ''}
                  </span>
                  <Etiqueta tono={ESTADO_ASUNTO[a.estado].tono}>{rotuloEstado(a.estado, esFirma)}</Etiqueta>
                </div>
                <h3 className="font-heading font-bold text-[19px] leading-[1.3]">{a.titulo}</h3>
                {a.proximo_paso && a.estado !== 'finalizado' && (
                  <p className="text-[14px] leading-[1.5] text-piedra">
                    <span className="font-medium text-tinta">Próximo paso:</span> {a.proximo_paso}
                  </p>
                )}
              </div>
              <div className="flex tab:flex-col tab:items-end gap-x-4 gap-y-1 text-[13px] text-piedra shrink-0">
                {a.vence_en && a.estado !== 'finalizado' && <span>Vence el {fechaVence(a.vence_en)}</span>}
                <span>Actualizado el {fechaAsunto(a.actualizado_en)}</span>
                <span className="hidden tab:inline-flex items-center gap-1 text-bosque font-medium mt-1">
                  Ver <ArrowRight size={14} aria-hidden="true" />
                </span>
              </div>
            </Enlace>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/* ------------------------------------------------------------------ */
/* Detalle: chat, bitácora y documentos                                 */
/* ------------------------------------------------------------------ */
type PestanaAsunto = 'chat' | 'bitacora' | 'documentos' | 'formulario';
type Lado = 'firma' | 'cliente';
interface Autor {
  nombre: string | null;
  email: string;
  rol: string;
}

const extensionDe = (nombre: string) => (nombre.split('.').pop() || '').toLowerCase();

const Detalle: React.FC<{ id: string; perfil: Perfil }> = ({ id, perfil }) => {
  const vista = useVistaPrevia();
  const esFirma = perfil.rol === 'admin' && !vista;
  const soloLectura = Boolean(vista);
  const miLado: Lado = esFirma ? 'firma' : 'cliente';
  const [pestana, setPestana] = useState<PestanaAsunto>(() => {
    const p = new URLSearchParams(window.location.search).get('pestana');
    return p === 'bitacora' || p === 'documentos' || p === 'formulario' ? p : 'chat';
  });
  const [asunto, setAsunto] = useState<Asunto | null | undefined>(undefined);
  const [novedades, setNovedades] = useState<Novedad[]>([]);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [archivos, setArchivos] = useState<Archivo[]>([]);
  const [autores, setAutores] = useState<Record<string, Autor>>({});
  const [empresa, setEmpresa] = useState('');
  const [cliente, setCliente] = useState<{ id: string; nombre: string; codigo: string | null; moneda: string } | null>(null);
  const [caso, setCaso] = useState<Caso | null>(null);
  const [pedido, setPedido] = useState<PedidoContrato | null>(null);
  const [otroPresente, setOtroPresente] = useState(false);
  const veCrm = permisosDe(perfil.rol).crm;
  const [edicion, setEdicion] = useState<{ titulo: string; proximo_paso: string; vence_en: string; tipo: TipoAsunto; motivo: MotivoConflicto | ''; cliente_id: string; causa: Causa | '' } | null>(null);
  const [clientesEmpresa, setClientesEmpresa] = useState<ClienteCrm[]>([]);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState<string | null>(null);

  const conocerAutores = useCallback(async (ids: (string | null)[]) => {
    if (!supabase) return;
    const faltan = [...new Set(ids.filter(Boolean) as string[])];
    if (!faltan.length) return;
    // Cada uno ve los perfiles que su permiso le deja ver. Los que no ve son de FIRMA.
    const { data } = await supabase.from('perfiles').select('id, nombre, email, rol').in('id', faltan);
    setAutores((a) => ({ ...a, ...Object.fromEntries(((data as (Autor & { id: string })[]) ?? []).map((x) => [x.id, x])) }));
  }, []);

  const cargar = useCallback(async () => {
    if (!supabase) return;
    const [{ data: a }, { data: n }, { data: m }, { data: f }] = await Promise.all([
      supabase.from('asuntos').select('*').eq('id', id).maybeSingle(),
      supabase.from('asunto_novedades').select('*').eq('asunto_id', id).order('creado_en', { ascending: false }),
      supabase.from('asunto_mensajes').select('*').eq('asunto_id', id).order('creado_en', { ascending: true }).limit(500),
      supabase.from('asunto_archivos').select('*').eq('asunto_id', id).order('creado_en', { ascending: false }),
    ]);
    setAsunto((a as Asunto) ?? null);
    const nov = (n as Novedad[]) ?? [];
    const msj = (m as Mensaje[]) ?? [];
    const arc = (f as Archivo[]) ?? [];
    setNovedades(nov);
    setMensajes(msj);
    setArchivos(arc);
    void conocerAutores([...nov.map((x) => x.autor_id), ...msj.map((x) => x.autor_id), ...arc.map((x) => x.subido_por)]);
    if (a) {
      const asu = a as Asunto;
      const [{ data: o }, { data: cl }, { data: k }, { data: pc }] = await Promise.all([
        supabase.from('organizaciones').select('nombre').eq('id', asu.organizacion_id).maybeSingle(),
        asu.cliente_id ? supabase.from('crm_clientes').select('id, nombre, codigo, moneda').eq('id', asu.cliente_id).maybeSingle() : Promise.resolve({ data: null }),
        // Sin la migración 0024 la columna no existe y la consulta falla: queda sin caso.
        supabase.from('crm_casos').select('*').eq('asunto_id', id).maybeSingle(),
        // Igual con la 0034: sin la tabla, el asunto no tiene formulario.
        supabase.from('pedidos_contrato').select('*').eq('asunto_id', id).maybeSingle(),
      ]);
      setEmpresa((o?.nombre as string | undefined) ?? '');
      setCliente((cl as { id: string; nombre: string; codigo: string | null; moneda: string } | null) ?? null);
      setCaso((k as Caso | null) ?? null);
      setPedido((pc as PedidoContrato | null) ?? null);
    }
  }, [id, conocerAutores]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Lo que abre FIRMA queda en la bitácora del negocio. La base decide qué se anota.
  useEffect(() => {
    registrarLectura('asunto', id);
  }, [id]);

  // Chat en vivo y quién tiene el asunto abierto. En la vista previa se mira sin anunciarse.
  useEffect(() => {
    const sb = supabase;
    if (!sb) return;
    const canal = sb.channel(`asunto-${id}`, { config: { presence: { key: `${perfil.id}-${Math.random().toString(36).slice(2, 8)}` } } });
    canal
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'asunto_mensajes', filter: `asunto_id=eq.${id}` }, (cambio) => {
        const nuevo = cambio.new as Mensaje;
        setMensajes((lista) => (lista.some((x) => x.id === nuevo.id) ? lista : [...lista, nuevo]));
        void conocerAutores([nuevo.autor_id]);
      })
      .on('presence', { event: 'sync' }, () => {
        const estados = Object.values(canal.presenceState()).flat() as unknown as { lado?: Lado }[];
        setOtroPresente(estados.some((p) => p.lado && p.lado !== miLado));
      })
      .subscribe((estado) => {
        if (estado === 'SUBSCRIBED' && !soloLectura) void canal.track({ lado: miLado });
      });
    return () => {
      void sb.removeChannel(canal);
    };
  }, [id, perfil.id, miLado, soloLectura, conocerAutores]);

  const nombreDe = (autorId: string | null): string => {
    if (autorId && autorId === perfil.id && !vista) return 'Vos';
    const a = autorId ? autores[autorId] : undefined;
    if (!a || a.rol === 'admin') return 'FIRMA';
    return a.nombre || a.email;
  };
  const esDeFirma = (autorId: string | null) => {
    if (autorId && autorId === perfil.id) return esFirma;
    const a = autorId ? autores[autorId] : undefined;
    return !a || a.rol === 'admin';
  };

  function cambiarPestana(p: PestanaAsunto) {
    setPestana(p);
    setError(null);
    const url = new URL(window.location.href);
    if (p === 'chat') url.searchParams.delete('pestana');
    else url.searchParams.set('pestana', p);
    window.history.replaceState({}, '', url);
  }

  async function editar() {
    if (!supabase || !asunto) return;
    setEdicion({
      titulo: asunto.titulo,
      proximo_paso: asunto.proximo_paso ?? '',
      vence_en: asunto.vence_en ?? '',
      tipo: asunto.tipo,
      motivo: asunto.motivo ?? '',
      cliente_id: asunto.cliente_id ?? '',
      causa: '',
    });
    const { data } = await supabase.from('crm_clientes').select('id, nombre, codigo').eq('organizacion_id', asunto.organizacion_id).order('nombre');
    setClientesEmpresa((data as ClienteCrm[]) ?? []);
  }

  async function guardarDatos(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !asunto || !edicion) return;
    if (edicion.titulo.trim().length < 3) return setError('El título tiene que tener al menos 3 caracteres.');
    if (!caso && edicion.tipo === 'conflicto' && !edicion.motivo) return setError('Elegí el motivo del conflicto.');
    // Pasar a reembolso o contracargo abre su caso: hace falta el cliente y la causa.
    const abrirCaso = !caso && edicion.tipo === 'conflicto' && llevaCaso(edicion.motivo || null);
    if (abrirCaso && !edicion.cliente_id) return setError('Un reembolso o contracargo va vinculado al cliente que lo pide. Elegilo de la lista.');
    if (abrirCaso && !edicion.causa) return setError('Elegí la causa del reclamo para abrir el caso de conflicto.');
    setOcupado('datos');
    setError(null);
    // Con caso de conflicto, tipo, motivo y cliente son los del caso y no se tocan.
    const clasificacion = caso
      ? {}
      : {
          tipo: edicion.tipo,
          motivo: edicion.tipo === 'conflicto' ? edicion.motivo || null : null,
          cliente_id: edicion.cliente_id || null,
        };
    const { error: e1 } = await supabase
      .from('asuntos')
      .update({ titulo: edicion.titulo.trim(), proximo_paso: edicion.proximo_paso.trim() || null, vence_en: edicion.vence_en || null, ...clasificacion })
      .eq('id', asunto.id);
    if (e1) {
      setOcupado('');
      return setError(mensajeAmable(e1));
    }
    if (abrirCaso) {
      // El caso se abre con la fecha del asunto, así cuenta desde que llegó el reclamo.
      const abierto = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(asunto.creado_en));
      const { error: e2 } = await supabase.from('crm_casos').insert({ asunto_id: asunto.id, cliente_id: edicion.cliente_id, abierto_en: abierto, causa: edicion.causa });
      if (e2) {
        setOcupado('');
        setEdicion(null);
        void cargar();
        return setError(`Los datos se guardaron, pero el caso de conflicto no se pudo abrir. ${e2.message}`);
      }
    }
    setOcupado('');
    setEdicion(null);
    avisar(abrirCaso ? 'Datos guardados. Se abrió el caso de conflicto y ya cuenta en los indicadores.' : 'Datos del asunto guardados.');
    void cargar();
  }

  async function borrar() {
    if (!supabase || !asunto) return;
    const detalle = caso
      ? 'Se elimina también su caso de conflicto, que deja de contar en los indicadores, con el chat, la bitácora y los documentos. No se puede deshacer.'
      : 'Se eliminan el chat, la bitácora y los documentos. No se puede deshacer.';
    if (!(await confirmar({ titulo: '¿Eliminar este asunto?', detalle, accion: 'Eliminar el asunto' }))) return;
    setOcupado('borrar');
    setError(null);
    // Los archivos se leen antes, porque al borrar el asunto la base borra su lista.
    const { data: lista } = await supabase.from('asunto_archivos').select('ruta').eq('asunto_id', asunto.id);
    const versiones = await rutasDeVersiones('asunto_id', [asunto.id]);
    // Con caso, se borra el caso y la base borra su asunto (migración 0026).
    const { error: e } = caso
      ? await supabase.from('crm_casos').delete().eq('id', caso.id)
      : await supabase.from('asuntos').delete().eq('id', asunto.id);
    if (e) {
      setOcupado('');
      return setError(mensajeAmable(e));
    }
    const rutas = [...new Set([...(lista ?? []).map((a) => a.ruta as string), ...versiones])];
    if (rutas.length) await supabase.storage.from(BUCKET_ASUNTOS).remove(rutas);
    navegar('/portal/asuntos');
  }

  if (asunto === undefined) {
    return (
      <Marco perfil={perfil}>
        <p className="wrap py-14 eyebrow text-piedra">Cargando</p>
      </Marco>
    );
  }
  if (asunto === null) {
    return (
      <Marco perfil={perfil}>
        <div className="wrap py-14 flex flex-col gap-6 items-start">
          <Aviso tipo="error">No existe ese asunto o no tenés acceso.</Aviso>
          <Button variant="ghost" onClick={() => navegar('/portal/asuntos')}>
            Volver a los asuntos
          </Button>
        </div>
      </Marco>
    );
  }

  const otro = esFirma ? 'el cliente' : 'FIRMA';

  return (
    <Marco perfil={perfil}>
      <Encabezado
        eyebrow={
          <Enlace a="/portal/asuntos" className="inline-flex items-center gap-2 hover:text-bosque">
            <ArrowLeft size={14} aria-hidden="true" /> Estado de asuntos{esFirma && empresa ? ` · ${empresa}` : ''}
          </Enlace>
        }
        titulo={asunto.titulo}
        bajada={
          <span className="inline-flex flex-wrap items-center gap-3">
            <Etiqueta tono={ESTADO_ASUNTO[asunto.estado].tono}>{rotuloEstado(asunto.estado, esFirma)}</Etiqueta>
            {asunto.codigo && <span className="font-mono text-[13px] font-medium text-bosque bg-bosque-suave px-2 py-0.5">{asunto.codigo}</span>}
            <span className="text-[15px]">{asunto.motivo ? `${TIPO_ASUNTO[asunto.tipo]} · ${MOTIVO_CONFLICTO[asunto.motivo].titulo}` : TIPO_ASUNTO[asunto.tipo]}</span>
          </span>
        }
      />

      <div className="wrap py-10 desk:py-14 grid gap-10 desk:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-6 min-w-0 order-2 desk:order-1">
          <Pestanas<PestanaAsunto>
            items={[
              { clave: 'chat', titulo: 'Chat', cuenta: mensajes.length },
              { clave: 'bitacora', titulo: 'Bitácora', cuenta: novedades.length },
              { clave: 'documentos', titulo: 'Documentos', cuenta: archivos.length },
              ...(pedido ? [{ clave: 'formulario' as const, titulo: 'Formulario' }] : []),
            ]}
            activa={pestana}
            alCambiar={cambiarPestana}
          />
          {error && <Aviso tipo="error">{error}</Aviso>}

          {pestana === 'chat' && (
            <Chat
              asuntoId={asunto.id}
              mensajes={mensajes}
              soloLectura={soloLectura}
              otro={otro}
              otroPresente={otroPresente}
              nombreDe={nombreDe}
              propio={(m) => (vista ? !esDeFirma(m.autor_id) : m.autor_id === perfil.id)}
              alEnviar={(m) => setMensajes((lista) => (lista.some((x) => x.id === m.id) ? lista : [...lista, m]))}
              alError={setError}
            />
          )}
          {pestana === 'bitacora' && (
            <Bitacora asunto={asunto} novedades={novedades} esFirma={esFirma} soloLectura={soloLectura} nombreDe={nombreDe} alCambiar={(t) => { avisar(t); void cargar(); }} alError={setError} />
          )}
          {pestana === 'documentos' && (
            <Documentos
              asunto={asunto}
              archivos={archivos}
              esFirma={esFirma}
              soloLectura={soloLectura}
              miId={perfil.id}
              nombreDe={nombreDe}
              conocerAutores={conocerAutores}
              alCambiar={(t) => { avisar(t); void cargar(); }}
              alError={setError}
            />
          )}
          {pestana === 'formulario' && pedido && <FormularioDelAsunto pedido={pedido} empresa={empresa} puedeCompletar={!esFirma && !soloLectura} esFirma={esFirma} />}
        </div>

        <aside className="order-1 desk:order-2 flex flex-col gap-5 bg-marfil-oscuro p-6 self-start">
          {edicion ? (
            <form onSubmit={guardarDatos} className="flex flex-col gap-4">
              <Campo etiqueta="Título">
                <input maxLength={140} className={claseInput} value={edicion.titulo} onChange={(e) => setEdicion({ ...edicion, titulo: e.target.value })} />
              </Campo>
              {caso ? (
                <p className="text-xs text-piedra">Tipo, motivo y cliente son los del caso de conflicto y se mantienen.</p>
              ) : (
                <>
                  <Campo etiqueta="Tipo">
                    <Selector className={claseInput} value={edicion.tipo} onChange={(e) => setEdicion({ ...edicion, tipo: e.target.value as TipoAsunto, motivo: '' })}>
                      {Object.entries(TIPO_ASUNTO).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </Selector>
                  </Campo>
                  {edicion.tipo === 'conflicto' && (
                    <Campo etiqueta="Motivo" ayuda={llevaCaso(edicion.motivo || null) ? 'Al guardar se abre su caso de conflicto y cuenta en los indicadores.' : undefined}>
                      <Selector className={claseInput} value={edicion.motivo} onChange={(e) => setEdicion({ ...edicion, motivo: e.target.value as MotivoConflicto | '' })}>
                        <option value="">Elegí</option>
                        {MOTIVOS.map((m) => (
                          <option key={m} value={m}>
                            {MOTIVO_CONFLICTO[m].titulo}
                          </option>
                        ))}
                      </Selector>
                    </Campo>
                  )}
                  {edicion.tipo === 'conflicto' && llevaCaso(edicion.motivo || null) && (
                    <Campo etiqueta="Causa del reclamo">
                      <Selector className={claseInput} value={edicion.causa} onChange={(e) => setEdicion({ ...edicion, causa: e.target.value as Causa | '' })}>
                        <option value="">Elegí</option>
                        {CAUSAS.map((k) => (
                          <option key={k} value={k}>
                            {ROTULO_CAUSA[k]}
                          </option>
                        ))}
                      </Selector>
                    </Campo>
                  )}
                  <Campo etiqueta="Cliente del CRM">
                    <Selector className={claseInput} value={edicion.cliente_id} onChange={(e) => setEdicion({ ...edicion, cliente_id: e.target.value })}>
                      <option value="">Sin cliente</option>
                      {clientesEmpresa.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre}
                          {c.codigo ? ` · ${c.codigo}` : ''}
                        </option>
                      ))}
                    </Selector>
                  </Campo>
                </>
              )}
              <Campo etiqueta="Próximo paso">
                <AreaTexto sinDictado rows={1} maxLength={300} className={claseCrece} value={edicion.proximo_paso} onChange={(e) => setEdicion({ ...edicion, proximo_paso: e.target.value })} />
              </Campo>
              <Campo etiqueta="Vence">
                <Fecha className={claseInput} value={edicion.vence_en} onChange={(e) => setEdicion({ ...edicion, vence_en: e.target.value })} />
              </Campo>
              <div className="flex flex-wrap gap-3">
                <Button type="submit" size="sm" disabled={ocupado !== ''}>
                  {ocupado === 'datos' ? 'Guardando…' : 'Guardar'}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setEdicion(null)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : (
            <>
              <dl className="flex flex-col gap-4 text-[15px]">
                <div>
                  <dt className="text-[12.5px] font-medium text-piedra mb-1">Próximo paso</dt>
                  <dd>{asunto.proximo_paso || (asunto.estado === 'finalizado' ? 'Ninguno, el asunto está cerrado.' : 'Lo definimos con la próxima novedad.')}</dd>
                </div>
                {asunto.vence_en && (
                  <div>
                    <dt className="text-[12.5px] font-medium text-piedra mb-1">Vence</dt>
                    <dd>{fechaVence(asunto.vence_en)}</dd>
                  </div>
                )}
                {cliente && (
                  <div>
                    <dt className="text-[12.5px] font-medium text-piedra mb-1">Cliente</dt>
                    <dd>
                      {veCrm && !vista ? (
                        <Enlace a={`/portal/crm/${cliente.id}`} className="underline underline-offset-4 hover:text-bosque">
                          {cliente.nombre}
                        </Enlace>
                      ) : (
                        cliente.nombre
                      )}
                      {cliente.codigo ? <span className="text-piedra"> · {cliente.codigo}</span> : null}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-[12.5px] font-medium text-piedra mb-1">Abierto</dt>
                  <dd>{fechaAsunto(asunto.creado_en)}</dd>
                </div>
                {asunto.cerrado_en && (
                  <div>
                    <dt className="text-[12.5px] font-medium text-piedra mb-1">Finalizado</dt>
                    <dd>{fechaAsunto(asunto.cerrado_en)}</dd>
                  </div>
                )}
              </dl>
              {esFirma && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="self-start"
                  onClick={() => void editar()}
                >
                  Editar datos
                </Button>
              )}
              {esFirma && (
                <button
                  type="button"
                  onClick={() => void borrar()}
                  disabled={ocupado !== ''}
                  className="self-start inline-flex items-center gap-2 h-10 px-3 -ml-3 text-sm font-medium text-peligro transition-colors duration-150 hover:bg-peligro-suave disabled:opacity-40"
                >
                  <Trash2 size={15} aria-hidden="true" /> {ocupado === 'borrar' ? 'Eliminando…' : 'Eliminar asunto'}
                </button>
              )}
            </>
          )}
          {caso && <BloqueCaso caso={caso} moneda={cliente?.moneda ?? 'USD'} puedeSeguir={veCrm} />}
        </aside>
      </div>
    </Marco>
  );
};

/* ------------------------------------------------------------------ */
/* Caso de conflicto del asunto                                         */
/* ------------------------------------------------------------------ */
const BloqueCaso: React.FC<{ caso: Caso; moneda: string; puedeSeguir: boolean }> = ({ caso, moneda, puedeSeguir }) => (
  <section className="flex flex-col gap-4 pt-5 border-t border-tinta/15">
    <p className="eyebrow text-piedra">Caso de conflicto</p>
    <div className="flex flex-wrap gap-2">
      <Etiqueta tono={TONO_ETAPA[caso.etapa]}>{ROTULO_ETAPA[caso.etapa]}</Etiqueta>
      <Etiqueta tono={caso.semaforo === 'rojo' ? 'alerta' : caso.semaforo === 'ambar' ? 'tinta' : 'bosque'}>Semáforo {ROTULO_SEMAFORO[caso.semaforo].toLowerCase()}</Etiqueta>
    </div>
    {/* Lo que indica el protocolo de conflictos para el color del semáforo. */}
    <p className="text-[14px] leading-[1.5]">{AYUDA_SEMAFORO[caso.semaforo]}</p>
    <dl className="flex flex-col gap-3 text-[14px]">
      <div>
        <dt className="text-[12.5px] font-medium text-piedra mb-1">Causa</dt>
        <dd>{ROTULO_CAUSA[caso.causa]}</dd>
      </div>
      {caso.monto_reclamado !== null && (
        <div>
          <dt className="text-[12.5px] font-medium text-piedra mb-1">Monto reclamado</dt>
          <dd>{dinero(Number(caso.monto_reclamado), moneda)}</dd>
        </div>
      )}
      {caso.contracargo && (
        <div>
          <dt className="text-[12.5px] font-medium text-piedra mb-1">Contracargo</dt>
          <dd>{ROTULO_RESULTADO[caso.contracargo_resultado ?? 'pendiente']}</dd>
        </div>
      )}
    </dl>
    <div className="flex flex-col gap-2 text-sm font-medium">
      {puedeSeguir && (
        <Enlace a={`/portal/crm/casos?caso=${caso.id}`} className="underline underline-offset-4 hover:text-bosque">
          Actualizar etapa, semáforo y decisión
        </Enlace>
      )}
      <a href="/protocolo-conflictos" target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-bosque">
        Qué indica el protocolo de conflictos
      </a>
    </div>
  </section>
);

/* ------------------------------------------------------------------ */
/* Chat                                                                 */
/* ------------------------------------------------------------------ */
const Chat: React.FC<{
  asuntoId: string;
  mensajes: Mensaje[];
  soloLectura: boolean;
  otro: string;
  otroPresente: boolean;
  nombreDe: (autorId: string | null) => string;
  propio: (m: Mensaje) => boolean;
  alEnviar: (m: Mensaje) => void;
  alError: (t: string | null) => void;
}> = ({ asuntoId, mensajes, soloLectura, otro, otroPresente, nombreDe, propio, alEnviar, alError }) => {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [nota, setNota] = useState<string | null>(null);
  const fondo = useRef<HTMLDivElement>(null);

  // Siempre abajo, en el último mensaje.
  useEffect(() => {
    const el = fondo.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [mensajes.length]);

  async function enviar() {
    const t = texto.trim();
    if (!supabase || !t || enviando) return;
    setEnviando(true);
    alError(null);
    const { data, error } = await supabase.from('asunto_mensajes').insert({ asunto_id: asuntoId, texto: t }).select('*').single();
    setEnviando(false);
    if (error || !data) return alError(mensajeAmable(error, 'No se pudo mandar el mensaje.'));
    setTexto('');
    alEnviar(data as Mensaje);
    // Si la otra parte tiene el asunto abierto, lo ve en el momento. Si no, le llega un mail, como mucho uno cada 15 minutos.
    if (otroPresente) return setNota(null);
    const r = await avisarPorMail('mensaje', (data as Mensaje).id);
    setNota(r.ok && r.avisados ? `Le avisamos a ${otro} por mail.` : null);
  }

  return (
    <section className="flex flex-col bg-white border border-tinta/15" aria-label="Chat del asunto">
      <div className="flex items-center justify-between gap-3 px-5 py-3 text-[13px] text-piedra border-b border-tinta/10">
        <span>Mensajes con {otro}</span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={`w-2 h-2 rounded-full ${otroPresente ? 'bg-bosque' : 'bg-calido'}`} />
          {otroPresente ? `${otro.charAt(0).toUpperCase()}${otro.slice(1)} tiene el asunto abierto` : `Si ${otro} no está conectado, le llega un mail`}
        </span>
      </div>
      <div ref={fondo} className="h-[440px] overflow-y-auto px-5 py-5 flex flex-col gap-4 bg-marfil-claro">
        {mensajes.length === 0 ? (
          <p className="m-auto text-sm text-piedra text-center max-w-[36ch]">Todavía no hay mensajes. Escribí la primera consulta sobre este asunto.</p>
        ) : (
          mensajes.map((m) => {
            const mio = propio(m);
            return (
              <div key={m.id} className={`flex flex-col max-w-[80%] ${mio ? 'self-end items-end' : 'self-start items-start'}`}>
                <span className="text-[12px] text-piedra mb-1">
                  {nombreDe(m.autor_id)} · {fechaHoraAsunto(m.creado_en)}
                </span>
                <p className={`px-4 py-2.5 text-[15px] leading-[1.5] whitespace-pre-line break-words ${mio ? 'bg-bosque text-marfil' : 'bg-white border border-tinta/15'}`}>{m.texto}</p>
              </div>
            );
          })
        )}
      </div>
      {!soloLectura && (
        <form
          className="flex items-end gap-3 p-4"
          style={{ borderTop: '1px solid color-mix(in srgb, var(--color-tinta) 10%, transparent)' }}
          onSubmit={(e) => {
            e.preventDefault();
            void enviar();
          }}
        >
          <label className="sr-only" htmlFor={`chat-${asuntoId}`}>
            Mensaje
          </label>
          <AreaTexto
            id={`chat-${asuntoId}`}
            rows={2}
            maxLength={4000}
            altoMaximo={360}
            claseEnvoltura="flex-1 min-w-0"
            placeholder="Escribí un mensaje. Enter envía, Shift + Enter hace un salto de línea."
            className={`${claseInput.replace('h-10', 'min-h-[52px]')} py-3 leading-[1.4]`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void enviar();
              }
            }}
          />
          <Button type="submit" disabled={enviando || !texto.trim()} aria-label="Enviar mensaje">
            <Send size={16} aria-hidden="true" />
          </Button>
        </form>
      )}
      {nota && <p className="px-5 pb-4 -mt-1 text-[12px] text-piedra">{nota}</p>}
    </section>
  );
};

/* ------------------------------------------------------------------ */
/* Bitácora                                                             */
/* ------------------------------------------------------------------ */
const ICONO_NOVEDAD = { nota: StickyNote, estado: RefreshCw, documento: Paperclip };

const Bitacora: React.FC<{
  asunto: Asunto;
  novedades: Novedad[];
  esFirma: boolean;
  soloLectura: boolean;
  nombreDe: (autorId: string | null) => string;
  alCambiar: (t: string) => void;
  alError: (t: string | null) => void;
}> = ({ asunto, novedades, esFirma, soloLectura, nombreDe, alCambiar, alError }) => {
  const [texto, setTexto] = useState('');
  const [interna, setInterna] = useState(false);
  const [estado, setEstado] = useState<'' | EstadoAsunto>('');
  const [avisar, setAvisar] = useState(true);
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    const t = texto.trim();
    if (!t && !estado) return alError('Escribí una nota o elegí un estado nuevo.');
    setGuardando(true);
    alError(null);
    // El cambio de estado se anota solo en la bitácora.
    if (estado && estado !== asunto.estado) {
      const { error } = await supabase.from('asuntos').update({ estado }).eq('id', asunto.id);
      if (error) {
        setGuardando(false);
        return alError(mensajeAmable(error));
      }
    }
    let nota = estado ? 'Estado actualizado.' : '';
    if (t) {
      const { data, error } = await supabase.from('asunto_novedades').insert({ asunto_id: asunto.id, texto: t, interna }).select('id').single();
      if (error || !data) {
        setGuardando(false);
        return alError(mensajeAmable(error, 'No se pudo guardar la nota.'));
      }
      nota = interna ? 'Nota interna guardada. Solo la ve FIRMA.' : 'Nota guardada.';
      if (!interna && avisar) {
        const r = await avisarPorMail('novedad', data.id);
        nota = r.ok ? `Nota guardada. Avisamos por mail a ${r.avisados} ${r.avisados === 1 ? 'persona' : 'personas'}.` : `Nota guardada, pero el aviso por mail no salió. ${r.error ?? ''}`;
      }
    }
    setGuardando(false);
    setTexto('');
    setEstado('');
    setInterna(false);
    alCambiar(nota);
  }

  return (
    <section className="flex flex-col gap-6">
      {esFirma && !soloLectura ? (
        <form onSubmit={guardar} className="bg-white border border-tinta/15 p-6 flex flex-col gap-4">
          <Campo etiqueta="Nota">
            <AreaTexto maxLength={4000} className={claseTextarea} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </Campo>
          <div className="grid gap-4 tab:grid-cols-2">
            <Campo etiqueta="Cambiar el estado a">
              <Selector className={claseInput} value={estado} onChange={(e) => setEstado(e.target.value as EstadoAsunto | '')}>
                <option value="">Sin cambios</option>
                {ESTADOS.filter((x) => x !== asunto.estado).map((x) => (
                  <option key={x} value={x}>
                    {ESTADO_ASUNTO[x].firma}
                  </option>
                ))}
              </Selector>
            </Campo>
            <div className="flex flex-col justify-end gap-2 pb-1">
              <label className="flex items-center gap-3 text-[15px] cursor-pointer">
                <input type="checkbox" className="w-4 h-4 accent-bosque" checked={interna} onChange={(e) => setInterna(e.target.checked)} />
                <span>
                  Nota interna <span className="text-piedra">(solo FIRMA)</span>
                </span>
              </label>
              <label className={`flex items-center gap-3 text-[15px] ${interna ? 'opacity-50' : 'cursor-pointer'}`}>
                <input type="checkbox" className="w-4 h-4 accent-bosque" disabled={interna} checked={avisar && !interna} onChange={(e) => setAvisar(e.target.checked)} />
                Avisar por mail a la empresa
              </label>
            </div>
          </div>
          <Button type="submit" className="self-start" disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </form>
      ) : !soloLectura ? (
        <p className="text-sm text-piedra">La bitácora la lleva FIRMA. Para escribirnos, usá el chat.</p>
      ) : null}

      {novedades.length === 0 ? (
        <p className="text-sm text-piedra">Todavía no hay anotaciones.</p>
      ) : (
        <ol className="flex flex-col">
          {novedades.map((n) => {
            const Icono = ICONO_NOVEDAD[n.tipo] ?? StickyNote;
            return (
              <li key={n.id} className="relative pl-8 pb-7 last:pb-0 border-l border-tinta/15 last:border-transparent ml-2">
                <span aria-hidden="true" className={`absolute -left-[13px] top-0 w-[26px] h-[26px] flex items-center justify-center rounded-full ${n.interna ? 'bg-peligro-suave text-peligro' : 'bg-marfil-oscuro text-bosque'}`}>
                  <Icono size={13} />
                </span>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-piedra mb-1.5">
                  <span className="font-medium text-tinta">{nombreDe(n.autor_id)}</span>
                  <span>{fechaHoraAsunto(n.creado_en)}</span>
                  {n.interna && <Etiqueta tono="alerta">Interna</Etiqueta>}
                  {esFirma && n.avisado_en && (
                    <span className="inline-flex items-center gap-1">
                      <Mail size={12} aria-hidden="true" /> Avisado a {n.avisados}
                    </span>
                  )}
                </div>
                <p className={`leading-[1.6] whitespace-pre-line break-words ${n.tipo === 'nota' ? 'text-[15px]' : 'text-[14px] text-piedra'}`}>{n.texto}</p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};

/* ------------------------------------------------------------------ */
/* Documentos del asunto                                                */
/* ------------------------------------------------------------------ */
const Documentos: React.FC<{
  asunto: Asunto;
  archivos: Archivo[];
  esFirma: boolean;
  soloLectura: boolean;
  miId: string;
  nombreDe: (autorId: string | null) => string;
  conocerAutores: (ids: (string | null)[]) => Promise<void> | void;
  alCambiar: (t: string) => void;
  alError: (t: string | null) => void;
}> = ({ asunto, archivos, esFirma, soloLectura, miId, nombreDe, conocerAutores, alCambiar, alError }) => {
  const [ocupado, setOcupado] = useState('');
  const entrada = useRef<HTMLInputElement>(null);
  // El documento abierto en el visor va en la dirección (?documento=), así el aviso por mail lleva directo a él.
  const [abierto, setAbierto] = useState<string | null>(() => new URLSearchParams(window.location.search).get('documento'));
  const [abiertosPorArchivo, setAbiertosPorArchivo] = useState<Record<string, number>>({});

  const contarComentarios = useCallback(async () => {
    if (!supabase) return;
    // Sin la migración 0065 la tabla no existe: quedan sin contador.
    const { data } = await supabase.from('asunto_comentarios').select('archivo_id, interna').eq('asunto_id', asunto.id).is('padre_id', null).is('resuelto_en', null);
    const cuenta: Record<string, number> = {};
    for (const c of (data as { archivo_id: string; interna: boolean }[]) ?? []) if (esFirma || !c.interna) cuenta[c.archivo_id] = (cuenta[c.archivo_id] ?? 0) + 1;
    setAbiertosPorArchivo(cuenta);
  }, [asunto.id, esFirma]);

  useEffect(() => {
    void contarComentarios();
  }, [contarComentarios]);

  function abrir(id: string | null) {
    setAbierto(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('documento', id);
    else url.searchParams.delete('documento');
    window.history.replaceState({}, '', url);
  }
  const cerrarVisor = useCallback(() => abrir(null), []);
  const archivoAbierto = archivos.find((a) => a.id === abierto && tipoVisor(a.nombre));

  async function subir(archivo: File) {
    if (!supabase) return;
    alError(null);
    const ext = extensionDe(archivo.name);
    const mime = FORMATOS_ASUNTO[ext];
    if (!mime) return alError('Ese formato no se puede subir. Usá PDF, Word, Excel, JPG, PNG o TXT.');
    if (archivo.size > MAX_BYTES_ASUNTO) return alError('El archivo tiene que pesar menos de 20 MB.');
    setOcupado('subir');
    const ruta = `${asunto.organizacion_id}/${asunto.id}/${crypto.randomUUID()}.${ext}`;
    const cuerpo = archivo.type === mime ? archivo : new File([archivo], archivo.name, { type: mime });
    const { error: e1 } = await supabase.storage.from(BUCKET_ASUNTOS).upload(ruta, cuerpo, { contentType: mime, upsert: false });
    if (e1) {
      setOcupado('');
      return alError(mensajeAmable(e1, 'No se pudo subir el archivo.'));
    }
    const { data, error: e2 } = await supabase.from('asunto_archivos').insert({ asunto_id: asunto.id, nombre: archivo.name.slice(0, 200), ruta, bytes: archivo.size }).select('id').single();
    if (e2 || !data) {
      await supabase.storage.from(BUCKET_ASUNTOS).remove([ruta]);
      setOcupado('');
      return alError(mensajeAmable(e2, 'No se pudo guardar el archivo.'));
    }
    const r = await avisarPorMail('archivo', data.id);
    setOcupado('');
    if (entrada.current) entrada.current.value = '';
    alCambiar(r.ok && r.avisados ? `Subiste ${archivo.name}. Le avisamos por mail a ${esFirma ? 'la empresa' : 'FIRMA'}.` : `Subiste ${archivo.name}.`);
  }

  async function descargar(a: Archivo) {
    if (!supabase) return;
    setOcupado(`bajar-${a.id}`);
    const { data, error } = await supabase.storage.from(BUCKET_ASUNTOS).createSignedUrl(a.ruta, 60, { download: a.nombre });
    setOcupado('');
    if (error || !data) return alError('No se pudo descargar el archivo.');
    window.location.assign(data.signedUrl);
  }

  async function borrar(a: Archivo) {
    if (!supabase || !(await confirmar({ titulo: `¿Borrar ${a.nombre}?`, detalle: 'No se puede deshacer.', accion: 'Borrar' }))) return;
    setOcupado(`borrar-${a.id}`);
    // Las versiones se leen antes, porque al borrar el documento la base borra su lista.
    const versiones = await rutasDeVersiones('archivo_id', [a.id]);
    const { error } = await supabase.from('asunto_archivos').delete().eq('id', a.id);
    if (!error) await supabase.storage.from(BUCKET_ASUNTOS).remove([...new Set([a.ruta, ...versiones])]);
    setOcupado('');
    if (error) return alError(mensajeAmable(error));
    alCambiar('Archivo borrado.');
  }

  return (
    <section className="flex flex-col gap-6">
      {!soloLectura && (
        <div className="bg-white border border-tinta/15 p-6 flex flex-col tab:flex-row tab:items-center gap-4 justify-between">
          <p className="text-[15px] leading-[1.5] text-piedra max-w-[46ch]">
            Subí documentos del asunto: PDF, Word, Excel o imágenes, hasta 20 MB. {esFirma ? 'La empresa' : 'FIRMA'} recibe un aviso por mail. Los PDF y Word se pueden ver y comentar acá mismo.
          </p>
          <label className={`${claseBotonHero('primary', 'lg')} has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tinta ${ocupado ? 'opacity-60 pointer-events-none' : 'cursor-pointer'}`}>
            <Upload size={16} aria-hidden="true" />
            {ocupado === 'subir' ? 'Subiendo…' : 'Subir documento'}
            <input
              ref={entrada}
              type="file"
              className="sr-only"
              accept={Object.keys(FORMATOS_ASUNTO).map((x) => `.${x}`).join(',')}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void subir(f);
              }}
            />
          </label>
        </div>
      )}

      {archivos.length === 0 ? (
        <p className="text-sm text-piedra">Todavía no hay documentos en este asunto.</p>
      ) : (
        <ul className="flex flex-col bg-white border border-tinta/15">
          {archivos.map((a) => (
            <li key={a.id} className="flex flex-col tab:flex-row tab:items-center gap-3 px-5 py-4 border-t border-tinta/8">
              <FileText size={20} className="hidden tab:block shrink-0 text-bosque" aria-hidden="true" />
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-medium break-words">{a.nombre}</span>
                <span className="text-[13px] text-piedra">
                  {nombreDe(a.subido_por)} · {fechaHoraAsunto(a.creado_en)}
                  {a.bytes !== null ? ` · ${pesoArchivo(a.bytes)}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                {tipoVisor(a.nombre) && (
                  <button type="button" onClick={() => abrir(a.id)} className="inline-flex items-center gap-2 text-sm font-medium text-bosque underline underline-offset-4">
                    {abiertosPorArchivo[a.id] ? <MessageSquare size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                    {soloLectura ? 'Ver' : 'Ver y comentar'}
                    {abiertosPorArchivo[a.id] ? ` (${abiertosPorArchivo[a.id]})` : ''}
                  </button>
                )}
                <button type="button" onClick={() => descargar(a)} disabled={ocupado !== ''} className="inline-flex items-center gap-2 text-sm font-medium text-bosque underline underline-offset-4 disabled:opacity-50">
                  <Download size={14} aria-hidden="true" />
                  {ocupado === `bajar-${a.id}` ? 'Abriendo…' : 'Descargar'}
                </button>
                {esFirma && !soloLectura && (
                  <button type="button" onClick={() => borrar(a)} disabled={ocupado !== ''} className="text-sm text-piedra underline underline-offset-4 hover:text-tinta disabled:opacity-50">
                    {ocupado === `borrar-${a.id}` ? 'Borrando…' : 'Borrar'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {archivoAbierto && (
        <VisorComentarios
          archivo={archivoAbierto}
          esFirma={esFirma}
          soloLectura={soloLectura}
          miId={miId}
          nombreDe={nombreDe}
          conocerAutores={conocerAutores}
          alCerrar={cerrarVisor}
          alCambiar={() => void contarComentarios()}
          alPublicar={alCambiar}
        />
      )}
    </section>
  );
};
