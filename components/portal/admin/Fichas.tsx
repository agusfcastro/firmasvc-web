import React, { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { Button } from '../../Button';
import { supabase } from '../supabase';
import { Aviso, Bloque, Campo, Etiqueta, claseAreaTexto } from '../ui';
import { fechaCorta } from '../tipos';
import { ESTADO_INVITACION, ListaArchivos } from '../ingreso/FichaIngreso';
import { revisarFicha } from '../ingreso/ingresoDatos';
import { CONTRATACION, EXTENSIONES, MOMENTOS_FIRMA, RANGOS, ROLES_EQUIPO, nombrePais, textoTipoNegocio, papelesDe, pideFicha, tituloArea, tituloObjetivo, type ArchivoFicha, type Ficha } from '../ingreso/tipos';

/**
 * Administración › Fichas de ingreso (migración 0084). Cada empresa con el estado de su ficha
 * «Contanos tu negocio». FIRMA la lee, baja los papeles y la aprueba con el plan de los
 * primeros 30 días, que recién ahí ve el titular, o se la devuelve con una nota.
 * Se abre en una empresa con ?empresa=<id>, que es adonde lleva el aviso de ficha nueva.
 */

interface Org {
  id: string;
  nombre: string;
  activa: boolean;
  demo?: boolean;
  creado_en?: string | null;
}

const ROTULO: Record<string, { texto: string; tono: 'bosque' | 'piedra' | 'alerta' | 'tinta' }> = {
  sin_empezar: { texto: 'Sin empezar', tono: 'piedra' },
  borrador: { texto: 'Completando', tono: 'piedra' },
  devuelta: { texto: 'Devuelta', tono: 'alerta' },
  enviada: { texto: 'Para revisar', tono: 'tinta' },
  aprobada: { texto: 'Aprobada', tono: 'bosque' },
};

const estadoDe = (f: Ficha | undefined): keyof typeof ROTULO => (!f ? 'sin_empezar' : f.estado === 'borrador' ? (f.nota_firma ? 'devuelta' : 'borrador') : f.estado);
const ORDEN: Record<string, number> = { enviada: 0, devuelta: 1, borrador: 2, sin_empezar: 3, aprobada: 4 };

const empresaDeLaUrl = (): string | null => new URLSearchParams(window.location.search).get('empresa');

export const Fichas: React.FC = () => {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [fichas, setFichas] = useState<Ficha[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(empresaDeLaUrl);

  const cargar = () => {
    if (!supabase) return;
    setCargando(true);
    void Promise.all([supabase.from('organizaciones').select('id, nombre, activa, demo, creado_en').order('nombre'), supabase.from('fichas_ingreso').select('*')]).then(([o, f]) => {
      setOrgs((o.data ?? []) as Org[]);
      setFichas((f.data ?? []) as Ficha[]);
      setError(f.error ? (/fichas_ingreso/.test(f.error.message) ? 'Falta correr la migración 0084_ficha_ingreso.sql en Supabase.' : f.error.message) : null);
      setCargando(false);
    });
  };
  useEffect(cargar, []);

  const abrir = (id: string | null) => {
    setAbierta(id);
    const u = new URL(window.location.href);
    if (id) u.searchParams.set('empresa', id);
    else u.searchParams.delete('empresa');
    window.history.replaceState(null, '', u);
  };

  if (cargando) return <p className="text-piedra text-[14px]">Cargando fichas…</p>;
  if (error) return <Aviso tipo="error">{error}</Aviso>;

  const porOrg = new Map(fichas.map((f) => [f.organizacion_id, f]));
  const org = abierta ? orgs.find((o) => o.id === abierta) : null;
  if (org) return <Detalle org={org} ficha={porOrg.get(org.id)} volver={() => abrir(null)} alCambiar={cargar} />;

  const filas = orgs
    // Las empresas nuevas, más las anteriores que empezaron la ficha por su cuenta.
    .filter((o) => porOrg.has(o.id) || (o.activa && pideFicha(o.creado_en)))
    .map((o) => ({ org: o, ficha: porOrg.get(o.id), estado: estadoDe(porOrg.get(o.id)) }))
    .sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado] || a.org.nombre.localeCompare(b.org.nombre));
  const paraRevisar = filas.filter((f) => f.estado === 'enviada').length;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14px] text-piedra max-w-[70ch]">
        La ficha «Contanos tu negocio» la completa el titular de cada empresa nueva al entrar al portal (las dadas de alta desde el 4 de diciembre de 2026). {paraRevisar ? `Hay ${paraRevisar === 1 ? 'una para revisar' : `${paraRevisar} para revisar`}.` : 'No hay ninguna para revisar.'}
      </p>
      <div className="bg-papel border border-borde-suave rounded-[18px] overflow-hidden">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="text-left text-piedra text-[12.5px] border-b border-separador">
              <th className="font-medium px-4 py-2.5">Empresa</th>
              <th className="font-medium px-4 py-2.5">Estado</th>
              <th className="font-medium px-4 py-2.5 hidden tab:table-cell">Enviada</th>
              <th className="font-medium px-4 py-2.5 hidden tab:table-cell">Prioridades</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ org: o, ficha: f, estado }) => (
              <tr key={o.id} className="border-b border-separador last:border-b-0 hover:bg-marfil/60 cursor-pointer" onClick={() => abrir(o.id)}>
                <td className="px-4 py-3">
                  <button type="button" className="font-medium text-left hover:underline" onClick={() => abrir(o.id)}>
                    {o.nombre}
                  </button>
                  {o.demo && <span className="text-piedra text-[12.5px]"> · demo</span>}
                </td>
                <td className="px-4 py-3">
                  <Etiqueta tono={ROTULO[estado].tono}>{ROTULO[estado].texto}</Etiqueta>
                </td>
                <td className="px-4 py-3 text-piedra hidden tab:table-cell">{f?.enviada_en ? fechaCorta(f.enviada_en) : ''}</td>
                <td className="px-4 py-3 text-piedra hidden tab:table-cell">{f?.prioridades.map(tituloArea).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Una ficha                                                            */
/* ------------------------------------------------------------------ */
const Dato: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="grid grid-cols-1 tab:grid-cols-[200px_1fr] gap-1 tab:gap-4 py-2 border-b border-separador last:border-b-0 text-[14px]">
    <span className="text-piedra">{titulo}</span>
    <span className="min-w-0 break-words">{children || <span className="text-piedra">Sin respuesta</span>}</span>
  </div>
);

/** Respuesta larga: respeta los saltos de línea. */
const Largo: React.FC<{ titulo: string; children: string | undefined }> = ({ titulo, children }) => (
  <Dato titulo={titulo}>{children?.trim() ? <span className="whitespace-pre-line">{children}</span> : null}</Dato>
);

const texto = (lista: { valor: string; texto: string }[], v: string | undefined) => lista.find((x) => x.valor === v)?.texto ?? v ?? '';

const Detalle: React.FC<{ org: Org; ficha: Ficha | undefined; volver: () => void; alCambiar: () => void }> = ({ org, ficha, volver, alCambiar }) => {
  const [archivos, setArchivos] = useState<ArchivoFicha[]>([]);
  const [plan, setPlan] = useState(ficha?.plan_30_dias ?? '');
  const [nota, setNota] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !ficha) return;
    void supabase
      .from('ficha_ingreso_archivos')
      .select('*')
      .eq('organizacion_id', org.id)
      .order('creado_en')
      .then(({ data }) => setArchivos((data ?? []) as ArchivoFicha[]));
  }, [org.id, ficha]);

  const revisar = async (accion: 'aprobar' | 'devolver') => {
    setOcupado(true);
    setError(null);
    setOk(null);
    const e = await revisarFicha(org.id, accion, accion === 'aprobar' ? plan : nota);
    setOcupado(false);
    if (e) return setError(e);
    setOk(accion === 'aprobar' ? 'Aprobada. El titular ya ve el plan en el portal.' : 'Devuelta. El titular ve tu nota en Inicio y puede corregirla.');
    alCambiar();
  };

  const r = ficha?.respuestas ?? {};
  const e = r.empresa ?? {};
  const s = r.sociedad ?? {};
  const sv = r.servicio ?? {};
  const c = r.contrato ?? {};
  const re = r.reunion ?? {};

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={volver}>
          <ArrowLeft size={15} aria-hidden="true" /> Todas las fichas
        </Button>
        {ficha && <Etiqueta tono={ROTULO[estadoDe(ficha)].tono}>{ROTULO[estadoDe(ficha)].texto}</Etiqueta>}
      </div>
      <h2 className="h3">{org.nombre}</h2>

      {!ficha ? (
        <Aviso>El titular todavía no empezó la ficha.</Aviso>
      ) : (
        <>
          {ficha.estado === 'borrador' && <Aviso>El titular la está completando. Lo que ves es el borrador{ficha.nota_firma ? `, con tu nota: «${ficha.nota_firma.replace(/[.\s]+$/, '')}»` : ''}.</Aviso>}

          <Bloque titulo="Empresa y sociedad">
            <Dato titulo="Nombre">{e.nombre_comercial}</Dato>
            <Dato titulo="Rubro">{e.rubro}</Dato>
            <Dato titulo="Tipo de negocio">{textoTipoNegocio(e)}</Dato>
            <Dato titulo="Monedas">{(e.monedas ?? []).join(', ')}</Dato>
            <Dato titulo="¿Tiene sociedad?">{ficha.tiene_sociedad === 'si' ? 'Sí' : ficha.tiene_sociedad === 'tramite' ? 'En trámite' : ficha.tiene_sociedad === 'no' ? 'No' : ''}</Dato>
            {ficha.tiene_sociedad === 'si' && (
              <>
                <Dato titulo="Tipo">{s.tipo}</Dato>
                <Dato titulo="Razón social">{s.razon_social}</Dato>
                <Dato titulo="EIN, CUIT o RUC">{s.numero_fiscal}</Dato>
                <Dato titulo="Constituida en">{nombrePais(s.pais)}</Dato>
                <Dato titulo="Papeles esperados">{papelesDe(s.tipo)}</Dato>
              </>
            )}
            {ficha.tiene_sociedad !== 'si' && <Dato titulo="País donde vive">{nombrePais(e.pais)}</Dato>}
          </Bloque>

          <Bloque titulo="Servicio">
            <Largo titulo="Qué vende y a quién">{sv.que_vende}</Largo>
            <Largo titulo="Qué incluye">{sv.incluye}</Largo>
            <Largo titulo="Qué promete">{sv.promesas}</Largo>
            <Largo titulo="Qué no incluye">{sv.no_incluye}</Largo>
            <Largo titulo="Precio y formas de pago">{sv.precios}</Largo>
            <Dato titulo="Con qué cobra">{(sv.pasarelas ?? []).join(', ')}</Dato>
            <Largo titulo="Cómo acepta las condiciones">{sv.aceptacion}</Largo>
            <Largo titulo="Último problema con un cliente">{sv.ultimo_problema}</Largo>
            <Dato titulo="Reembolsos o contracargos en el último año">{texto(RANGOS, sv.reembolsos)}</Dato>
            <Dato titulo="Clientes que deben cuotas">{texto(RANGOS, sv.morosos)}</Dato>
          </Bloque>

          <Bloque titulo="Qué busca del contrato">
            <Dato titulo="Lo que más le importa">
              {(c.objetivos ?? []).length ? (
                <ol className="list-decimal pl-5">
                  {(c.objetivos ?? []).map((o) => (
                    <li key={o}>{tituloObjetivo(o)}</li>
                  ))}
                </ol>
              ) : null}
            </Dato>
            <Dato titulo="Extensión">{texto(EXTENSIONES, c.extension)}</Dato>
            <Dato titulo="Cuándo firma el cliente">{texto(MOMENTOS_FIRMA, c.momento_firma)}</Dato>
            <Largo titulo="Sí o sí, o que no diga">{c.imprescindible}</Largo>
          </Bloque>

          <Bloque titulo="Reunión con su equipo de servicio">
            <Dato titulo="¿La quiere?">{re.quiere === 'si' ? 'Sí' : re.quiere === 'no' ? 'No hace falta' : ''}</Dato>
            {re.quiere === 'si' && (
              <>
                <Dato titulo="Con quién">{re.con}</Dato>
                <Dato titulo="WhatsApp o mail">{re.contacto}</Dato>
              </>
            )}
          </Bloque>

          <Bloque titulo="Prioridades">
            <ol className="flex flex-col gap-1.5 text-[14.5px] list-decimal pl-5">
              {ficha.prioridades.map((a) => (
                <li key={a}>{tituloArea(a)}</li>
              ))}
            </ol>
            {r.preocupacion && <p className="mt-3 text-[14px] whitespace-pre-line border-t border-separador pt-3">{r.preocupacion}</p>}
          </Bloque>

          <Bloque titulo="Equipo">
            {(r.equipo ?? []).length === 0 ? (
              <p className="text-[14px] text-piedra">No cargó a nadie.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-separador">
                {(r.equipo ?? []).map((p) => {
                  const inv = ficha.equipo_invitado.find((i) => i.email === p.email.trim().toLowerCase());
                  return (
                    <li key={p.email} className="py-2.5 text-[14px] flex flex-wrap justify-between gap-x-4 gap-y-1">
                      <span>
                        <span className="font-medium">{p.nombre}</span> · {p.email}
                        {p.whatsapp ? ` · WhatsApp ${p.whatsapp}` : ''}
                        <span className="block text-piedra text-[13px]">
                          {p.rol === 'otro' ? p.cargo : texto(ROLES_EQUIPO, p.rol)}
                          {p.contratacion ? ` · ${texto(CONTRATACION, p.contratacion)}` : ''}
                        </span>
                      </span>
                      {inv && <span className={`text-[13px] ${inv.estado === 'invitado' || inv.estado === 'ya_invitado' ? 'text-piedra' : 'text-peligro-fuerte'}`}>{inv.detalle ?? ESTADO_INVITACION[inv.estado] ?? inv.estado}</span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Bloque>

          <Bloque titulo="Links">
            {(r.enlaces ?? []).filter((x) => x.url.trim()).length === 0 ? (
              <p className="text-[14px] text-piedra">No cargó links.</p>
            ) : (
              <ul className="flex flex-col gap-2 text-[14px]">
                {(r.enlaces ?? [])
                  .filter((x) => x.url.trim())
                  .map((x, i) => (
                    <li key={i} className="min-w-0">
                      {/^https?:\/\//i.test(x.url) ? (
                        <a href={x.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 underline underline-offset-2 break-all">
                          {x.url} <ExternalLink size={13} aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="break-all">{x.url}</span>
                      )}
                      {x.nota && <span className="text-piedra"> · {x.nota}</span>}
                    </li>
                  ))}
              </ul>
            )}
          </Bloque>

          <Bloque titulo="Documentos">{archivos.length ? <ListaArchivos archivos={archivos} conTipo /> : <p className="text-[14px] text-piedra">No subió archivos.</p>}</Bloque>

          <Bloque titulo="Contacto">
            <Dato titulo="Para urgencias">{r.contacto?.nombre}</Dato>
            <Dato titulo="Teléfono">{r.contacto?.telefono}</Dato>
            <Dato titulo="Horario">{r.contacto?.horario}</Dato>
          </Bloque>

          {ficha.estado !== 'borrador' && (
            <Bloque titulo={ficha.estado === 'aprobada' ? 'Plan aprobado' : 'Revisión'}>
              <div className="flex flex-col gap-4">
                <Campo etiqueta="Plan de los primeros 30 días" ayuda="Lo ve el titular en el portal apenas lo aprobás. Seguí el orden de prioridades que eligió.">
                  <textarea className={`${claseAreaTexto} min-h-[200px]`} value={plan} onChange={(x) => setPlan(x.target.value)} maxLength={8000} />
                </Campo>
                <div>
                  <Button onClick={() => void revisar('aprobar')} disabled={ocupado}>
                    {ficha.estado === 'aprobada' ? 'Guardar el plan' : 'Aprobar con este plan'}
                  </Button>
                </div>
                {ficha.estado === 'enviada' && (
                  <div className="border-t border-separador pt-4 flex flex-col gap-3">
                    <Campo etiqueta="O devolvela para que la corrija" ayuda="El titular ve esta nota en Inicio y en la ficha.">
                      <textarea className={claseAreaTexto} value={nota} onChange={(x) => setNota(x.target.value)} maxLength={2000} />
                    </Campo>
                    <div>
                      <Button variant="ghost" onClick={() => void revisar('devolver')} disabled={ocupado}>
                        Devolver con la nota
                      </Button>
                    </div>
                  </div>
                )}
                {error && <Aviso tipo="error">{error}</Aviso>}
                {ok && <Aviso tipo="ok">{ok}</Aviso>}
              </div>
            </Bloque>
          )}
        </>
      )}
    </div>
  );
};
