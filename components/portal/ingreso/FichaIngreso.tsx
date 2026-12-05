import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Check, Download, FileText, Plus, RotateCcw, Send, Trash2, Upload, X } from 'lucide-react';
import { Button, claseBotonHero } from '../../Button';
import { supabase } from '../supabase';
import { navegar } from '../navegacion';
import { Aviso, Bloque, Campo, Encabezado, Marco, claseAreaTexto, claseInput } from '../ui';
import { Selector } from '../campos';
import { AreaTexto } from '../AreaTexto';
import { ComboBox, Header, Input, ListBox } from '@heroui/react';
import type { Agenda, Organizacion, Perfil } from '../tipos';
import {
  ACEPTA_ARCHIVOS,
  ACEPTA_MATERIAL,
  AREAS,
  EXTENSIONES,
  MOMENTOS_FIRMA,
  OBJETIVOS,
  RANGOS,
  tituloObjetivo,
  type Objetivo,
  CONTRATACION,
  MONEDAS_FICHA,
  PAISES_PRIMEROS,
  TIPOS_NEGOCIO,
  listaPaises,
  nombrePais,
  ROLES_EQUIPO,
  SECCIONES,
  TIPOS_SOCIEDAD,
  areasParaOrdenar,
  faltantes,
  papelesDe,
  seccionesCompletas,
  tituloArea,
  tituloTipoArchivo,
  type Area,
  type ArchivoFicha,
  type ClaveSeccion,
  type Ficha,
  type PersonaEquipo,
  type Respuestas,
  type TieneSociedad,
  type TipoArchivo,
} from './tipos';
import { FICHA_VACIA, borrarArchivo, cargarFicha, enlaceArchivo, enviarFicha, guardarFicha, pesoLegible, subirArchivo } from './ingresoDatos';

/**
 * /portal/ingreso · «Contanos tu negocio» (migración 0084). La completa el titular, de a una
 * sección por vez, y se guarda sola. Al enviarla queda en revisión de FIRMA y la gente del equipo
 * que cargó recibe la invitación al portal. Aprobada, muestra el plan de los primeros 30 días.
 */
export const FichaIngreso: React.FC<{ perfil: Perfil; organizacion: Organizacion | null }> = ({ perfil, organizacion }) => {
  const orgId = organizacion?.id ?? null;
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [archivos, setArchivos] = useState<ArchivoFicha[]>([]);
  const [cargando, setCargando] = useState(true);
  const [fallo, setFallo] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !orgId) return;
    let vivo = true;
    void cargarFicha(orgId)
      .then((r) => {
        if (!vivo) return;
        setFicha(r.ficha ?? FICHA_VACIA(orgId));
        setArchivos(r.archivos);
      })
      .catch(() => vivo && setFallo('No pudimos traer tu ficha. Revisá tu conexión y volvé a entrar.'))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [orgId]);

  const titulo = (
    <>
      Contanos tu <span className="text-bosque">negocio</span>
    </>
  );

  if (perfil.rol !== 'titular') {
    return (
      <Marco perfil={perfil}>
        <Encabezado eyebrow="Bienvenida" titulo={titulo} />
        <div className="wrap py-8 max-w-[720px]">
          <Aviso>La ficha de ingreso la completa el titular de la cuenta. {perfil.rol === 'admin' ? 'FIRMA la revisa en Administración › Fichas de ingreso.' : ''}</Aviso>
        </div>
      </Marco>
    );
  }

  return (
    <Marco perfil={perfil}>
      <Encabezado
        eyebrow={`${organizacion?.nombre ?? ''} · Bienvenida`}
        titulo={titulo}
        bajada={
          !ficha || ficha.estado === 'borrador'
            ? 'Con esto armamos el contrato con tus clientes y tu plan de los primeros 30 días. Se guarda solo y podés seguir después.'
            : ficha.estado === 'aprobada'
              ? 'Tu plan, en el orden de prioridades que elegiste.'
              : 'Lo que nos contaste sobre tu negocio.'
        }
      />
      <div className="wrap pt-6 pb-12 max-w-[880px]">
        {cargando ? (
          <p className="text-piedra text-[14px]" role="status">
            Cargando tu ficha…
          </p>
        ) : fallo || !ficha ? (
          <Aviso tipo="error">{fallo ?? 'No pudimos traer tu ficha.'}</Aviso>
        ) : ficha.estado === 'borrador' ? (
          <Formulario inicial={ficha} archivos={archivos} setArchivos={setArchivos} alEnviar={(f) => setFicha(f)} />
        ) : (
          <FichaEnviada ficha={ficha} archivos={archivos} />
        )}
      </div>
    </Marco>
  );
};

export default FichaIngreso;

/* ------------------------------------------------------------------ */
/* El formulario, de a una sección                                     */
/* ------------------------------------------------------------------ */
type EstadoGuardado = 'listo' | 'guardando' | 'guardado' | 'error';

const Formulario: React.FC<{
  inicial: Ficha;
  archivos: ArchivoFicha[];
  setArchivos: React.Dispatch<React.SetStateAction<ArchivoFicha[]>>;
  alEnviar: (f: Ficha) => void;
}> = ({ inicial, archivos, setArchivos, alEnviar }) => {
  const orgId = inicial.organizacion_id;
  const [r, setR] = useState<Respuestas>(inicial.respuestas ?? {});
  const [tiene, setTiene] = useState<TieneSociedad | null>(inicial.tiene_sociedad);
  const [prioridades, setPrioridades] = useState<Area[]>(inicial.prioridades ?? []);
  // ?paso=2 abre directo ese paso (lo usan la maqueta y los enlaces a lo que falta).
  const [paso, setPaso] = useState(() => {
    const n = typeof window === 'undefined' ? NaN : Number(new URLSearchParams(window.location.search).get('paso'));
    return Number.isInteger(n) && n >= 1 && n <= SECCIONES.length ? n - 1 : 0;
  });
  const [guardado, setGuardado] = useState<EstadoGuardado>('listo');
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  // Lo último guardado: abrir la ficha sin tocar nada no la guarda.
  const ultimo = useRef(JSON.stringify([inicial.respuestas ?? {}, inicial.tiene_sociedad, inicial.prioridades ?? []]));
  const arriba = useRef<HTMLDivElement>(null);

  // Se guarda sola, un momento después del último cambio.
  useEffect(() => {
    const ahora = JSON.stringify([r, tiene, prioridades]);
    if (ahora === ultimo.current) return;
    setGuardado('guardando');
    const t = window.setTimeout(() => {
      void guardarFicha({ organizacion_id: orgId, respuestas: r, tiene_sociedad: tiene, prioridades }).then((e) => {
        if (!e) ultimo.current = ahora;
        setErrorGuardado(e);
        setGuardado(e ? 'error' : 'guardado');
      });
    }, 700);
    return () => window.clearTimeout(t);
  }, [r, tiene, prioridades, orgId]);

  const datos = { respuestas: r, tiene_sociedad: tiene, prioridades };
  const falta = faltantes(datos);
  const hechas = seccionesCompletas(datos, archivos.length);
  const seccion = SECCIONES[paso];
  const ultima = paso === SECCIONES.length - 1;

  const irA = (i: number) => {
    setPaso(i);
    arriba.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const cambiar = <K extends keyof Respuestas>(clave: K, valor: Respuestas[K]) => setR((x) => ({ ...x, [clave]: valor }));

  const elegirSociedad = (v: TieneSociedad) => {
    setTiene(v);
    // Con sociedad, Sociedad no se ordena. La base hace lo mismo.
    if (v === 'si') setPrioridades((p) => p.filter((a) => a !== 'sociedad'));
  };

  const enviar = async () => {
    if (falta.length) return irA(SECCIONES.findIndex((s) => s.clave === falta[0].seccion));
    setEnviando(true);
    setErrorEnvio(null);
    // Primero lo último que se escribió, por si el guardado automático no llegó.
    const e = await guardarFicha({ organizacion_id: orgId, respuestas: r, tiene_sociedad: tiene, prioridades });
    if (e) {
      setEnviando(false);
      return setErrorEnvio(e);
    }
    const res = await enviarFicha();
    setEnviando(false);
    if (!res.ok) return setErrorEnvio(res.error ?? 'No se pudo enviar.');
    alEnviar({ ...inicial, respuestas: r, tiene_sociedad: tiene, prioridades, estado: 'enviada', enviada_en: new Date().toISOString(), equipo_invitado: res.invitados ?? [], nota_firma: null });
  };

  return (
    <div ref={arriba} className="flex flex-col gap-6 scroll-mt-24">
      {inicial.nota_firma && (
        <Aviso>
          <strong>FIRMA te devolvió la ficha:</strong> {inicial.nota_firma}
        </Aviso>
      )}

      <Avance paso={paso} hechas={hechas} irA={irA} guardado={guardado} />
      {errorGuardado && <Aviso tipo="error">{errorGuardado}</Aviso>}

      <Bloque titulo={seccion.titulo}>
        <div className="flex flex-col gap-5 py-1">
          {seccion.clave === 'empresa' && <SeccionEmpresa r={r} cambiar={cambiar} tiene={tiene} elegirSociedad={elegirSociedad} orgId={orgId} archivos={archivos} setArchivos={setArchivos} />}
          {seccion.clave === 'servicio' && <SeccionServicio servicio={r.servicio ?? {}} setServicio={(v) => cambiar('servicio', v)} />}
          {seccion.clave === 'contrato' && <SeccionContrato contrato={r.contrato ?? {}} setContrato={(v) => cambiar('contrato', v)} />}
          {seccion.clave === 'material' && (
            <SeccionMaterial
              orgId={orgId}
              enlaces={r.enlaces ?? []}
              setEnlaces={(v) => cambiar('enlaces', v)}
              archivos={archivos}
              setArchivos={setArchivos}
              reunion={r.reunion ?? {}}
              setReunion={(v) => cambiar('reunion', v)}
              equipo={r.equipo ?? []}
            />
          )}
          {seccion.clave === 'prioridades' && <SeccionPrioridades tiene={tiene} prioridades={prioridades} setPrioridades={setPrioridades} preocupacion={r.preocupacion ?? ''} setPreocupacion={(v) => cambiar('preocupacion', v)} irAEmpresa={() => irA(0)} />}
          {seccion.clave === 'equipo' && <SeccionEquipo equipo={r.equipo ?? []} setEquipo={(v) => cambiar('equipo', v)} />}
          {seccion.clave === 'contacto' && <SeccionContacto contacto={r.contacto ?? {}} setContacto={(v) => cambiar('contacto', v)} />}
        </div>
      </Bloque>

      {ultima && (
        <div className="flex flex-col gap-3">
          {falta.length > 0 ? (
            <Aviso>
              Para enviarla falta:
              <ul className="list-disc pl-5 mt-1">
                {falta.map((f) => (
                  <li key={f.texto}>
                    <button type="button" className="underline underline-offset-2" onClick={() => irA(SECCIONES.findIndex((s) => s.clave === f.seccion))}>
                      {f.texto}
                    </button>
                  </li>
                ))}
              </ul>
            </Aviso>
          ) : (
            <p className="text-[14px] text-piedra leading-relaxed">
              Al enviarla, FIRMA la revisa y te arma el plan de los primeros 30 días.
              {(r.equipo ?? []).length > 0 && ((r.equipo ?? []).length === 1 ? ' A la persona de tu equipo le llega el mail para entrar al portal.' : ` A las ${(r.equipo ?? []).length} personas de tu equipo les llega el mail para entrar al portal.`)}
            </p>
          )}
          {errorEnvio && <Aviso tipo="error">{errorEnvio}</Aviso>}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={() => irA(paso - 1)} disabled={paso === 0} className={paso === 0 ? 'invisible' : ''}>
          <ArrowLeft size={16} aria-hidden="true" /> Anterior
        </Button>
        {ultima ? (
          <Button onClick={() => void enviar()} disabled={enviando}>
            <Send size={16} aria-hidden="true" /> {enviando ? 'Enviando…' : 'Enviar a FIRMA'}
          </Button>
        ) : (
          <Button onClick={() => irA(paso + 1)}>
            Siguiente <ArrowRight size={16} aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
};

/** Las secciones como pasos, con su avance. */
const Avance: React.FC<{ paso: number; hechas: Set<ClaveSeccion>; irA: (i: number) => void; guardado: EstadoGuardado }> = ({ paso, hechas, irA, guardado }) => (
  <div className="flex flex-col gap-3">
    <div className="flex items-center justify-between gap-3 text-[13px] text-piedra">
      <span>
        Paso {paso + 1} de {SECCIONES.length}
      </span>
      <span role="status" aria-live="polite">
        {guardado === 'guardando' ? 'Guardando…' : guardado === 'guardado' ? 'Guardado' : guardado === 'error' ? 'Sin guardar' : ''}
      </span>
    </div>
    <ol className="grid grid-cols-7 gap-1.5" aria-label="Secciones de la ficha">
      {SECCIONES.map((s, i) => {
        const hecha = hechas.has(s.clave);
        return (
          <li key={s.clave} className="min-w-0">
            <button
              type="button"
              onClick={() => irA(i)}
              aria-current={i === paso ? 'step' : undefined}
              className="w-full flex flex-col gap-1.5 text-left group"
            >
              <span className={`h-1.5 rounded-full transition-colors ${i === paso ? 'bg-tinta' : hecha ? 'bg-bosque' : 'bg-separador group-hover:bg-borde-suave'}`} />
              <span className={`hidden tab:flex items-center gap-1 text-[12.5px] leading-tight truncate ${i === paso ? 'text-tinta font-medium' : 'text-piedra'}`}>
                {hecha && <Check size={12} className="text-bosque shrink-0" aria-hidden="true" />}
                {s.titulo}
              </span>
              <span className="sr-only tab:hidden">
                {s.titulo}
                {hecha ? ', completa' : ''}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  </div>
);

/** Botones grandes para una sola elección, que en el celular se tocan fácil. */
function Eleccion<T extends string>({ valor, opciones, alCambiar, etiqueta }: { valor: T | null | undefined; opciones: { valor: T; texto: string }[]; alCambiar: (v: T) => void; etiqueta: string }) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="flex flex-wrap gap-2">
      {opciones.map((o) => {
        const activa = valor === o.valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={activa}
            onClick={() => alCambiar(o.valor)}
            className={`h-10 px-4 rounded-[12px] border text-[14px] transition-colors ${activa ? 'bg-tinta text-marfil border-tinta' : 'bg-papel border-borde-suave hover:border-tinta'}`}
          >
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Tu empresa                                                       */
/* ------------------------------------------------------------------ */
const SeccionEmpresa: React.FC<{
  r: Respuestas;
  cambiar: <K extends keyof Respuestas>(clave: K, valor: Respuestas[K]) => void;
  tiene: TieneSociedad | null;
  elegirSociedad: (v: TieneSociedad) => void;
  orgId: string;
  archivos: ArchivoFicha[];
  setArchivos: React.Dispatch<React.SetStateAction<ArchivoFicha[]>>;
}> = ({ r, cambiar, tiene, elegirSociedad, orgId, archivos, setArchivos }) => {
  const e = r.empresa ?? {};
  const s = r.sociedad ?? {};
  const setE = (x: Partial<NonNullable<Respuestas['empresa']>>) => cambiar('empresa', { ...e, ...x });
  const setS = (x: Partial<NonNullable<Respuestas['sociedad']>>) => cambiar('sociedad', { ...s, ...x });
  const monedas = e.monedas ?? [];
  return (
    <>
      <div className="grid grid-cols-1 tab:grid-cols-2 gap-4">
        <Campo etiqueta="Nombre de tu empresa o marca">
          <input className={claseInput} value={e.nombre_comercial ?? ''} onChange={(x) => setE({ nombre_comercial: x.target.value })} autoComplete="organization" />
        </Campo>
        <Campo etiqueta="Rubro" ayuda="Por ejemplo: trading, fitness, marketing digital.">
          <input className={claseInput} value={e.rubro ?? ''} onChange={(x) => setE({ rubro: x.target.value })} />
        </Campo>
      </div>
      <div className="flex flex-col gap-2">
        <span className="label">¿Qué tipo de negocio tenés?</span>
        <Eleccion etiqueta="Tipo de negocio" valor={e.tipo_negocio} opciones={TIPOS_NEGOCIO} alCambiar={(v) => setE({ tipo_negocio: v })} />
        {e.tipo_negocio === 'otro' && <input className={claseInput} placeholder="Contanos qué tipo de negocio es" aria-label="Tipo de negocio" value={e.tipo_negocio_otro ?? ''} onChange={(x) => setE({ tipo_negocio_otro: x.target.value })} />}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="label mb-2">¿En qué monedas cobrás?</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {MONEDAS_FICHA.map((m) => (
            <label key={m} className="flex items-center gap-2 text-[14px]">
              <input type="checkbox" checked={monedas.includes(m)} onChange={(x) => setE({ monedas: x.target.checked ? [...monedas, m] : monedas.filter((y) => y !== m) })} />
              {m}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="border-t border-separador pt-5 flex flex-col gap-3">
        <span className="label">¿Ya tenés una sociedad constituida?</span>
        <p className="text-[13px] text-piedra -mt-1">Una LLC, SAS, SRL, SAC o similar. Si ya la tenés, Sociedad no entra en tus prioridades.</p>
        <Eleccion
          etiqueta="Sociedad constituida"
          valor={tiene}
          opciones={[
            { valor: 'si', texto: 'Sí' },
            { valor: 'tramite', texto: 'Está en trámite' },
            { valor: 'no', texto: 'No' },
          ]}
          alCambiar={elegirSociedad}
        />
      </div>

      {tiene === 'si' && (
        <div className="flex flex-col gap-4 rounded-[14px] bg-marfil/60 p-4">
          <div className="grid grid-cols-1 tab:grid-cols-3 gap-4">
            <Campo etiqueta="Tipo de sociedad">
              <Selector value={s.tipo ?? ''} onChange={(x) => setS({ tipo: x.target.value })} aria-label="Tipo de sociedad" className="w-full">
                <option value="">Elegí</option>
                {TIPOS_SOCIEDAD.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Selector>
            </Campo>
            <Campo etiqueta="Razón social">
              <input className={claseInput} value={s.razon_social ?? ''} onChange={(x) => setS({ razon_social: x.target.value })} />
            </Campo>
            <Campo etiqueta="EIN, CUIT o RUC">
              <input className={claseInput} value={s.numero_fiscal ?? ''} onChange={(x) => setS({ numero_fiscal: x.target.value })} />
            </Campo>
          </div>
          <Campo etiqueta="¿En qué país está constituida?">
            <SelectorPais valor={s.pais} alCambiar={(v) => setS({ pais: v })} etiqueta="País donde está constituida" />
          </Campo>
          <Subida orgId={orgId} tipo="sociedad" titulo="Papeles de la sociedad" ayuda={`Subí ${papelesDe(s.tipo).replace(/^./, (c) => c.toLowerCase())} Si no los tenés a mano, seguí y los subís después. PDF, Word o fotos, de hasta 20 MB.`} archivos={archivos} setArchivos={setArchivos} />
        </div>
      )}

      {(tiene === 'no' || tiene === 'tramite') && (
        <div className="rounded-[14px] bg-marfil/60 p-4">
          <Campo etiqueta="¿En qué país vivís?" ayuda="Sin sociedad, lo que firmás queda a tu nombre, así que nos importa dónde vivís.">
            <SelectorPais valor={e.pais} alCambiar={(v) => setE({ pais: v })} etiqueta="País donde vivís" />
          </Campo>
        </div>
      )}
    </>
  );
};

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const filtroPais = (texto: string, busqueda: string) => sinTildes(texto).includes(sinTildes(busqueda));

/** Todos los países, con los de los clientes de FIRMA arriba. Se escribe para buscar, sin importar tildes. */
const itemPais = (c: string, texto: string) => (
  <ListBox.Item key={c} id={c} textValue={texto}>
    {texto}
    <ListBox.ItemIndicator />
  </ListBox.Item>
);

/**
 * En desarrollo, React 19.2 mide cada render comparando props y choca con la colección de RAC de
 * esta lista larga («childNodes is not supported»): el país no se elige en `npm run dev` ni en la
 * maqueta. En el build de producción esa medición no existe y funciona; se prueba con vite build.
 */
const SelectorPais: React.FC<{ valor: string | undefined; alCambiar: (v: string) => void; etiqueta: string }> = ({ valor, alCambiar, etiqueta }) => {
  // La lista es siempre la misma: armada una sola vez, React no la vuelve a recorrer en cada cambio.
  // RAC no admite una clave repetida: los de arriba no vuelven a aparecer en el resto.
  const lista = useMemo(
    () => (
      <ListBox>
        <ListBox.Section>
          <Header>Más elegidos</Header>
          {PAISES_PRIMEROS.map((c) => itemPais(c, nombrePais(c)))}
        </ListBox.Section>
        <ListBox.Section>
          <Header>Resto del mundo</Header>
          {listaPaises()
            .filter((p) => !PAISES_PRIMEROS.includes(p.valor))
            .map((p) => itemPais(p.valor, p.texto))}
        </ListBox.Section>
      </ListBox>
    ),
    [],
  );
  return (
    <ComboBox
      aria-label={etiqueta}
      selectedKey={valor || null}
      onSelectionChange={(k) => alCambiar(k == null ? '' : String(k))}
      defaultFilter={filtroPais}
      menuTrigger="focus"
      fullWidth
    >
      <ComboBox.InputGroup>
        <Input placeholder="Escribí o elegí el país" />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>{lista}</ComboBox.Popover>
    </ComboBox>
  );
};

/* ------------------------------------------------------------------ */
/* 2. Tus prioridades                                                  */
/* ------------------------------------------------------------------ */
const SeccionPrioridades: React.FC<{
  tiene: TieneSociedad | null;
  prioridades: Area[];
  setPrioridades: React.Dispatch<React.SetStateAction<Area[]>>;
  preocupacion: string;
  setPreocupacion: (v: string) => void;
  irAEmpresa: () => void;
}> = ({ tiene, prioridades, setPrioridades, preocupacion, setPreocupacion, irAEmpresa }) => {
  const areas = AREAS.filter((a) => areasParaOrdenar(tiene).includes(a.clave));
  const tocar = (a: Area) => setPrioridades((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]));
  return (
    <>
      <p className="text-[14.5px] leading-relaxed">
        Tocá las áreas en el orden en que querés que las trabajemos: la primera que toques es la más urgente. Si te equivocás, tocala de nuevo y se suelta.
      </p>
      {!tiene && (
        <Aviso>
          Antes contanos en{' '}
          <button type="button" className="underline underline-offset-2" onClick={irAEmpresa}>
            Tu empresa
          </button>{' '}
          si ya tenés sociedad: si la tenés, Sociedad no se ordena.
        </Aviso>
      )}
      <ul className="flex flex-col gap-2">
        {areas.map((a) => {
          const n = prioridades.indexOf(a.clave);
          const elegida = n >= 0;
          return (
            <li key={a.clave}>
              <button
                type="button"
                onClick={() => tocar(a.clave)}
                aria-pressed={elegida}
                aria-label={elegida ? `${a.titulo}, prioridad ${n + 1}. Tocá para soltarla.` : `${a.titulo}. Tocá para ponerla en el lugar ${prioridades.length + 1}.`}
                className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-[14px] border text-left transition-colors ${elegida ? 'border-tinta bg-papel' : 'border-borde-suave bg-papel hover:border-tinta'}`}
              >
                <span className={`w-9 h-9 rounded-full grid place-items-center shrink-0 font-heading font-extrabold text-[16px] ${elegida ? 'bg-tinta text-marfil' : 'border border-dashed border-borde-suave text-piedra'}`}>{elegida ? n + 1 : ''}</span>
                <span className="flex flex-col min-w-0">
                  <span className="font-medium text-[15px]">{a.titulo}</span>
                  <span className="text-[13px] text-piedra leading-snug">{a.texto}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {prioridades.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13.5px] text-piedra">{prioridades.length === areas.length ? `Orden: ${prioridades.map(tituloArea).join(', ')}.` : `Te faltan ${areas.length - prioridades.length}.`}</p>
          <Button variant="ghost" size="sm" onClick={() => setPrioridades([])}>
            <RotateCcw size={14} aria-hidden="true" /> Empezar de nuevo
          </Button>
        </div>
      )}
      <Campo etiqueta="¿Hay algo que te preocupe ya mismo? (opcional)" ayuda="Un reclamo, un contracargo, alguien del equipo que se fue mal, una carta documento.">
        <AreaTexto className={claseAreaTexto} value={preocupacion} onChange={(x) => setPreocupacion(x.target.value)} />
      </Campo>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* 3. Tu equipo                                                        */
/* ------------------------------------------------------------------ */
const SeccionEquipo: React.FC<{ equipo: PersonaEquipo[]; setEquipo: (v: PersonaEquipo[]) => void }> = ({ equipo, setEquipo }) => {
  const cambiar = (i: number, x: Partial<PersonaEquipo>) => setEquipo(equipo.map((p, j) => (j === i ? { ...p, ...x } : p)));
  return (
    <>
      <p className="text-[14.5px] leading-relaxed">Este paso es opcional. Si ya querés, sumá a la gente de tu equipo con su rol, su mail y su WhatsApp. Cuando envíes la ficha, a cada uno le llega la invitación para entrar al portal.</p>
      {equipo.length === 0 && <p className="text-[14px] text-piedra">Todavía no sumaste a nadie. Si trabajás solo o preferís hacerlo después, seguí al próximo paso.</p>}
      <ul className="flex flex-col gap-3">
        {equipo.map((p, i) => (
          <li key={i} className="rounded-[14px] border border-borde-suave p-4 flex flex-col gap-3">
            <div className="grid grid-cols-1 tab:grid-cols-[1fr_1fr_190px] gap-3">
              <Campo etiqueta="Nombre y apellido">
                <input className={claseInput} value={p.nombre} onChange={(x) => cambiar(i, { nombre: x.target.value })} />
              </Campo>
              <Campo etiqueta="Mail">
                <input className={claseInput} type="email" inputMode="email" value={p.email} onChange={(x) => cambiar(i, { email: x.target.value })} />
              </Campo>
              <Campo etiqueta="Rol">
                <Selector value={p.rol} onChange={(x) => cambiar(i, { rol: x.target.value as PersonaEquipo['rol'] })} aria-label="Rol" className="w-full" required>
                  <option value="">Elegí</option>
                  {ROLES_EQUIPO.map((r) => (
                    <option key={r.valor} value={r.valor}>
                      {r.texto}
                    </option>
                  ))}
                </Selector>
              </Campo>
            </div>
            {p.rol === 'otro' && (
              <Campo etiqueta="¿Qué hace?">
                <input className={claseInput} placeholder="Editor de video, operaciones…" value={p.cargo ?? ''} onChange={(x) => cambiar(i, { cargo: x.target.value })} maxLength={60} />
              </Campo>
            )}
            <div className="grid grid-cols-1 tab:grid-cols-[1fr_1fr_auto] gap-3 items-end">
              <Campo etiqueta="WhatsApp (opcional)">
                <input className={claseInput} type="tel" inputMode="tel" autoComplete="off" placeholder="+54 9 11 1234 5678" value={p.whatsapp ?? ''} onChange={(x) => cambiar(i, { whatsapp: x.target.value })} maxLength={24} />
              </Campo>
              <Campo etiqueta="¿Cómo está contratado? (opcional)">
                <Selector value={p.contratacion ?? ''} onChange={(x) => cambiar(i, { contratacion: x.target.value })} aria-label="Cómo está contratado" className="w-full">
                  {CONTRATACION.map((c) => (
                    <option key={c.valor} value={c.valor}>
                      {c.texto}
                    </option>
                  ))}
                </Selector>
              </Campo>
              <Button variant="ghost" size="sm" onClick={() => setEquipo(equipo.filter((_, j) => j !== i))} aria-label={`Quitar a ${p.nombre || 'esta persona'}`}>
                <Trash2 size={15} aria-hidden="true" /> Quitar
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <div>
        <Button variant="ghost" onClick={() => setEquipo([...equipo, { nombre: '', email: '', rol: '' }])} disabled={equipo.length >= 30}>
          <Plus size={16} aria-hidden="true" /> Sumar una persona
        </Button>
      </div>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* 2. Tu servicio                                                      */
/* ------------------------------------------------------------------ */
type Servicio = NonNullable<Respuestas['servicio']>;

const Pregunta: React.FC<{ etiqueta: string; ayuda?: string; children: React.ReactNode }> = ({ etiqueta, ayuda, children }) => (
  <label className="flex flex-col gap-1.5">
    <span className="label">{etiqueta}</span>
    {ayuda && <span className="text-[13px] text-piedra leading-snug -mt-0.5">{ayuda}</span>}
    {children}
  </label>
);

const SeccionServicio: React.FC<{ servicio: Servicio; setServicio: (v: Servicio) => void }> = ({ servicio: sv, setServicio }) => {
  const set = (x: Partial<Servicio>) => setServicio({ ...sv, ...x });
  const texto = (clave: keyof Servicio, etiqueta: string, ayuda: string | undefined, ejemplo: string, filas = 3) => (
    <Pregunta etiqueta={etiqueta} ayuda={ayuda}>
      <AreaTexto className={claseAreaTexto} rows={filas} placeholder={ejemplo} value={(sv[clave] as string | undefined) ?? ''} onChange={(x) => set({ [clave]: x.target.value })} />
    </Pregunta>
  );
  return (
    <>
      <p className="text-[14.5px] leading-relaxed">
        Con esto armamos el contrato con tus clientes. Escribí como le explicarías tu servicio a alguien que recién compra, con todo el detalle que quieras. Si preferís, tocá el micrófono y contalo hablando.
      </p>
      {texto('que_vende', '¿Qué vendés y a quién?', 'El nombre del programa y para quién es. Si tenés varios servicios o tickets, explicá cada uno.', 'Por ejemplo: Programa Escala, mentoría de 12 semanas para dueños de agencias. También vendemos Escala VIP, con llamadas 1 a 1.')}
      {texto('incluye', '¿Qué incluye exactamente?', 'Duración, llamadas, accesos, comunidad, soporte y sus horarios, entregables. Lo que no esté escrito, después se discute.', 'Por ejemplo: 12 semanas, una llamada grupal por semana, acceso a la plataforma y soporte por WhatsApp de lunes a viernes de 9 a 18.', 4)}
      {texto('promesas', '¿Qué le prometés al cliente?', 'Resultados, plazos o garantías que se dicen en la VSL o en la llamada de venta, aunque sea de palabra.', 'Por ejemplo: «Si hacés todo y no conseguís tu primer cliente en 60 días, te acompañamos 30 días más sin costo».')}
      {texto('no_incluye', '¿Qué no incluye o qué depende del cliente?', undefined, 'Por ejemplo: la inversión en anuncios corre por su cuenta; si no entrega las tareas, el plazo no corre.', 2)}
      <div className="grid grid-cols-1 tab:grid-cols-2 gap-4">
        {texto('precios', 'Precio y formas de pago', 'Por ticket: pago completo, cuotas, depósito.', 'Por ejemplo: USD 3.000 en un pago o 3 cuotas de USD 1.100.')}
        <div className="flex flex-col gap-1.5">
          <span className="label" id="pasarelas">
            ¿Con qué cobrás?
          </span>
          <span className="text-[13px] text-piedra leading-snug -mt-0.5">Escribí cada plataforma y tocá Enter.</span>
          <Etiquetas valores={sv.pasarelas ?? []} alCambiar={(v) => set({ pasarelas: v })} etiqueta="pasarelas" ejemplo="Stripe, Hotmart, transferencia…" />
        </div>
      </div>
      {texto('aceptacion', '¿Cómo acepta hoy el cliente las condiciones?', undefined, 'Por ejemplo: marca una casilla en el checkout de Stripe, o le mandamos un PDF por WhatsApp.', 2)}
      {texto('ultimo_problema', '¿Cuál fue el último problema con un cliente?', 'Un reembolso, un contracargo, alguien que dejó de pagar o se quejó en redes. Qué pasó y cómo terminó.', '')}
      <div className="grid grid-cols-1 tab:grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <span className="label">En el último año, ¿cuántos reembolsos o contracargos tuviste?</span>
          <Eleccion etiqueta="Reembolsos o contracargos del último año" valor={sv.reembolsos} opciones={RANGOS} alCambiar={(v) => set({ reembolsos: v })} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="label">Y hoy, ¿cuántos clientes te deben cuotas?</span>
          <Eleccion etiqueta="Clientes que deben cuotas" valor={sv.morosos} opciones={RANGOS} alCambiar={(v) => set({ morosos: v })} />
        </div>
      </div>
    </>
  );
};

/** Se escribe y cada valor queda como etiqueta. Enter o coma la suman; borrar con el campo vacío quita la última. */
const Etiquetas: React.FC<{ valores: string[]; alCambiar: (v: string[]) => void; etiqueta: string; ejemplo?: string }> = ({ valores, alCambiar, etiqueta, ejemplo }) => {
  const [texto, setTexto] = useState('');
  const sumar = () => {
    const t = texto.trim().replace(/,$/, '').trim();
    if (t && !valores.some((v) => v.toLowerCase() === t.toLowerCase())) alCambiar([...valores, t]);
    setTexto('');
  };
  return (
    <div className="input input--primary w-full min-h-[110px] h-auto flex flex-wrap content-start items-start gap-1.5 py-2 cursor-text" onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
      {valores.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1.5 rounded-full bg-tinta text-marfil text-[13px]">
          {v}
          <button type="button" className="p-0.5 rounded-full hover:bg-white/20" aria-label={`Quitar ${v}`} onClick={() => alCambiar(valores.filter((x) => x !== v))}>
            <X size={12} aria-hidden="true" />
          </button>
        </span>
      ))}
      <input
        aria-labelledby={etiqueta}
        className="flex-1 min-w-[140px] h-7 bg-transparent outline-none text-[14px]"
        placeholder={valores.length ? '' : ejemplo}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ',') && !e.nativeEvent.isComposing) {
            e.preventDefault();
            sumar();
          } else if (e.key === 'Backspace' && !texto && valores.length) alCambiar(valores.slice(0, -1));
        }}
        onBlur={sumar}
      />
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 3. Tu contrato                                                      */
/* ------------------------------------------------------------------ */
type Contrato = NonNullable<Respuestas['contrato']>;

const SeccionContrato: React.FC<{ contrato: Contrato; setContrato: (v: Contrato) => void }> = ({ contrato: c, setContrato }) => {
  const set = (x: Partial<Contrato>) => setContrato({ ...c, ...x });
  const objetivos = c.objetivos ?? [];
  const tocar = (o: Objetivo) => set({ objetivos: objetivos.includes(o) ? objetivos.filter((x) => x !== o) : [...objetivos, o] });
  return (
    <>
      <p className="text-[14.5px] leading-relaxed">No hay un contrato bueno para todos. Contanos qué te importa más y lo armamos para eso.</p>
      <div className="flex flex-col gap-2">
        <span className="label">Ordená lo que más te importa</span>
        <span className="text-[13px] text-piedra leading-snug -mt-1">Tocá en orden, del más importante al menos importante. Si te equivocás, tocalo de nuevo y se suelta.</span>
        <ul className="flex flex-col gap-2">
          {OBJETIVOS.map((o) => {
            const n = objetivos.indexOf(o.clave);
            const elegido = n >= 0;
            return (
              <li key={o.clave}>
                <button
                  type="button"
                  onClick={() => tocar(o.clave)}
                  aria-pressed={elegido}
                  aria-label={elegido ? `${o.titulo}, lugar ${n + 1}. Tocá para soltarlo.` : `${o.titulo}. Tocá para ponerlo en el lugar ${objetivos.length + 1}.`}
                  className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-[14px] border text-left transition-colors ${elegido ? 'border-tinta bg-papel' : 'border-borde-suave bg-papel hover:border-tinta'}`}
                >
                  <span className={`w-9 h-9 rounded-full grid place-items-center shrink-0 font-heading font-extrabold text-[16px] ${elegido ? 'bg-tinta text-marfil' : 'border border-dashed border-borde-suave text-piedra'}`}>{elegido ? n + 1 : ''}</span>
                  <span className="flex flex-col min-w-0">
                    <span className="font-medium text-[15px]">{o.titulo}</span>
                    <span className="text-[13px] text-piedra leading-snug">{o.texto}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {objetivos.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13.5px] text-piedra">{objetivos.length === OBJETIVOS.length ? `Orden: ${objetivos.map(tituloObjetivo).join(', ')}.` : `Te faltan ${OBJETIVOS.length - objetivos.length}.`}</p>
            <Button variant="ghost" size="sm" onClick={() => set({ objetivos: [] })}>
              <RotateCcw size={14} aria-hidden="true" /> Empezar de nuevo
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <span className="label">¿Cómo te lo imaginás?</span>
        <Eleccion etiqueta="Extensión del contrato" valor={c.extension} opciones={EXTENSIONES} alCambiar={(v) => set({ extension: v })} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="label">¿Cuándo debería firmarlo el cliente?</span>
        <Eleccion etiqueta="Momento de la firma" valor={c.momento_firma} opciones={MOMENTOS_FIRMA} alCambiar={(v) => set({ momento_firma: v })} />
      </div>
      <Pregunta etiqueta="¿Hay algo que sí o sí tiene que estar, o algo que no querés que diga?">
        <AreaTexto
          className={claseAreaTexto}
          placeholder="Por ejemplo: que no pueda grabar las llamadas; no quiero hablar de reembolso en la primera página."
          value={c.imprescindible ?? ''}
          onChange={(x) => set({ imprescindible: x.target.value })}
        />
      </Pregunta>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* 4. Material y reunión                                               */
/* ------------------------------------------------------------------ */
type Enlace = { url: string; nota?: string };
type Reunion = NonNullable<Respuestas['reunion']>;

/** Abre la reserva en una ventana sobre el portal, como en Agenda. Si el navegador la bloquea, sigue el enlace. */
function abrirReserva(e: React.MouseEvent<HTMLAnchorElement>, url: string) {
  const ancho = Math.min(1040, window.screen.availWidth - 40);
  const alto = Math.min(800, window.screen.availHeight - 60);
  const v = window.open(url, 'firma-agenda', `popup=yes,width=${ancho},height=${alto},left=${Math.round((window.screen.availWidth - ancho) / 2)},top=${Math.round((window.screen.availHeight - alto) / 2)}`);
  if (v) {
    e.preventDefault();
    v.focus();
  }
}

const SeccionMaterial: React.FC<{
  orgId: string;
  enlaces: Enlace[];
  setEnlaces: (v: Enlace[]) => void;
  archivos: ArchivoFicha[];
  setArchivos: React.Dispatch<React.SetStateAction<ArchivoFicha[]>>;
  reunion: Reunion;
  setReunion: (v: Reunion) => void;
  equipo: PersonaEquipo[];
}> = ({ orgId, enlaces, setEnlaces, archivos, setArchivos, reunion, setReunion, equipo }) => {
  const [nuevo, setNuevo] = useState<Enlace>({ url: '' });
  const [agenda, setAgenda] = useState<Agenda | null | undefined>(undefined);
  const guardados = enlaces.filter((e) => e.url.trim());

  // La agenda marcada para esta reunión en Administración › Agendas (0085).
  useEffect(() => {
    if (!supabase) return;
    void supabase
      .from('agendas')
      .select('*')
      .eq('activa', true)
      .eq('en_ficha', true)
      .or(`organizacion_id.is.null,organizacion_id.eq.${orgId}`)
      .order('organizacion_id', { ascending: true, nullsFirst: false })
      .limit(1)
      .then(({ data }) => setAgenda(((data as Agenda[] | null) ?? [])[0] ?? null));
  }, [orgId]);

  const sumarLink = () => {
    let u = nuevo.url.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    setEnlaces([...guardados, { url: u, nota: nuevo.nota?.trim() || undefined }]);
    setNuevo({ url: '' });
  };

  const material = archivos.filter((a) => a.tipo !== 'sociedad');
  const nombres = equipo.filter((p) => p.nombre.trim()).map((p) => p.nombre.trim());

  return (
    <>
      <p className="text-[14.5px] leading-relaxed">Además de la VSL, todo lo que nos ayude a entender qué vive tu cliente después de pagar. Sirve aunque sea un borrador.</p>

      <div className="flex flex-col gap-2">
        <span className="label">Links</span>
        <span className="text-[13px] text-piedra leading-snug -mt-1">VSL, landing, checkout, términos, redes, un Loom o una carpeta de Drive.</span>
        {guardados.length > 0 && (
          <ul className="flex flex-col gap-2">
            {guardados.map((e, i) => (
              <li key={`${e.url}-${i}`} className="flex items-center gap-3 rounded-[12px] border border-borde-suave bg-papel px-3.5 py-2.5 text-[14px]">
                {e.nota && <span className="font-medium shrink-0">{e.nota}</span>}
                <a href={e.url} target="_blank" rel="noreferrer" className="text-piedra truncate flex-1 min-w-0 hover:underline">
                  {e.url.replace(/^https?:\/\//i, '')}
                </a>
                <button type="button" className="p-1.5 rounded-[8px] text-piedra hover:text-peligro" aria-label="Quitar este link" onClick={() => setEnlaces(guardados.filter((_, j) => j !== i))}>
                  <X size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-1 tab:grid-cols-[1.6fr_1fr] gap-2">
          <input
            className={claseInput}
            type="url"
            inputMode="url"
            aria-label="Link"
            placeholder="Pegá un link: https://"
            value={nuevo.url}
            onChange={(x) => setNuevo({ ...nuevo, url: x.target.value })}
            onKeyDown={(x) => {
              if (x.key === 'Enter') {
                x.preventDefault();
                sumarLink();
              }
            }}
          />
          <input
            className={claseInput}
            aria-label="¿Qué es?"
            placeholder="¿Qué es? VSL, checkout, Loom…"
            value={nuevo.nota ?? ''}
            onChange={(x) => setNuevo({ ...nuevo, nota: x.target.value })}
            onKeyDown={(x) => {
              if (x.key === 'Enter') {
                x.preventDefault();
                sumarLink();
              }
            }}
          />
        </div>
        <div>
          <Button variant="ghost" size="sm" onClick={sumarLink} disabled={!nuevo.url.trim()}>
            <Plus size={15} aria-hidden="true" /> {guardados.length ? 'Sumar otro link' : 'Sumar el link'}
          </Button>
        </div>
      </div>

      <Subida
        orgId={orgId}
        tipo="material"
        titulo="Documentos"
        ayuda="Subí todos los que quieras: temario, presentación, guion de venta, una llamada grabada, el contrato o los términos que usás hoy. PDF, Word, PowerPoint, Excel, fotos, audio o video, de hasta 20 MB cada uno. Si un video pesa más, pegá el link arriba."
        acepta={ACEPTA_MATERIAL}
        archivos={material}
        setArchivos={setArchivos}
        todos
      />

      <div className="border-t border-separador pt-5 flex flex-col gap-3">
        <span className="label">¿Nos reunimos con tu equipo de servicio?</span>
        <p className="text-[13.5px] text-piedra leading-relaxed -mt-1">
          Una llamada con quien atiende a tus clientes (account manager, coach o soporte) para completar lo que falte. Así no tenés que escribir todo vos.
        </p>
        <Eleccion
          etiqueta="Reunión con tu equipo de servicio"
          valor={reunion.quiere}
          opciones={[
            { valor: 'si', texto: 'Sí, coordinemos' },
            { valor: 'no', texto: 'No hace falta' },
          ]}
          alCambiar={(v) => setReunion({ ...reunion, quiere: v })}
        />
        {reunion.quiere === 'si' && (
          <div className="flex flex-col gap-4 rounded-[14px] bg-marfil/60 p-4">
            <div className="grid grid-cols-1 tab:grid-cols-2 gap-4">
              <Campo etiqueta="¿Con quién?">
                <input className={claseInput} list="ficha-equipo" placeholder="Nombre y rol" value={reunion.con ?? ''} onChange={(x) => setReunion({ ...reunion, con: x.target.value })} />
                <datalist id="ficha-equipo">
                  {nombres.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </Campo>
              <Campo etiqueta="WhatsApp o mail">
                <input className={claseInput} value={reunion.contacto ?? ''} onChange={(x) => setReunion({ ...reunion, contacto: x.target.value })} />
              </Campo>
            </div>
            {agenda ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[13.5px] text-piedra leading-snug">Elegí el día y la hora, con al menos 48 horas de anticipación. La invitación les llega por mail.</p>
                <a href={agenda.url} target="_blank" rel="noreferrer" onClick={(e) => abrirReserva(e, agenda.url)} className={claseBotonHero('primary')}>
                  <CalendarDays size={16} aria-hidden="true" /> Agendar la reunión
                </a>
              </div>
            ) : agenda === null ? (
              <p className="text-[13.5px] text-piedra leading-snug">Te escribimos para coordinar el día, con al menos 48 horas de anticipación.</p>
            ) : null}
          </div>
        )}
      </div>
    </>
  );
};

/** Zona para subir archivos de un tipo, con la lista de lo ya subido. */
const Subida: React.FC<{
  orgId: string;
  tipo: TipoArchivo;
  titulo: string;
  ayuda?: string;
  acepta?: string;
  /** Lista todos los archivos recibidos, no solo los de su tipo. */
  todos?: boolean;
  archivos: ArchivoFicha[];
  setArchivos: React.Dispatch<React.SetStateAction<ArchivoFicha[]>>;
}> = ({ orgId, tipo, titulo, ayuda, acepta = ACEPTA_ARCHIVOS, todos, archivos, setArchivos }) => {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const propios = todos ? archivos : archivos.filter((a) => a.tipo === tipo);
  const id = `subida-${tipo}`;

  const subir = async (lista: FileList | null) => {
    if (!lista?.length) return;
    setSubiendo(true);
    setError(null);
    for (const f of Array.from(lista)) {
      const r = await subirArchivo(orgId, tipo, f);
      if (r.error) setError(r.error);
      if (r.archivo) setArchivos((x) => [...x, r.archivo!]);
    }
    setSubiendo(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="label">{titulo}</span>
        <label htmlFor={id} className={`button button--outline button--sm cursor-pointer ${subiendo ? 'opacity-60 pointer-events-none' : ''}`}>
          <Upload size={14} aria-hidden="true" /> {subiendo ? 'Subiendo…' : 'Subir'}
        </label>
        <input id={id} type="file" multiple accept={acepta} className="sr-only" onChange={(e) => void subir(e.target.files).then(() => (e.target.value = ''))} />
      </div>
      {ayuda && <p className="text-[13px] text-piedra leading-snug">{ayuda}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {propios.length > 0 && <ListaArchivos archivos={propios} conTipo={todos} alQuitar={(a) => void borrarArchivo(a).then((e) => (e ? setError(e) : setArchivos((x) => x.filter((y) => y.id !== a.id))))} />}
    </div>
  );
};

const ListaArchivos: React.FC<{ archivos: ArchivoFicha[]; alQuitar?: (a: ArchivoFicha) => void; conTipo?: boolean }> = ({ archivos, alQuitar, conTipo }) => (
  <ul className="flex flex-col divide-y divide-separador rounded-[12px] border border-borde-suave">
    {archivos.map((a) => (
      <li key={a.id} className="flex items-center gap-3 px-3 py-2.5 text-[14px]">
        <FileText size={16} className="text-piedra shrink-0" aria-hidden="true" />
        <span className="flex flex-col min-w-0 flex-1">
          <span className="truncate">{a.nombre}</span>
          <span className="text-[12.5px] text-piedra">
            {conTipo ? `${tituloTipoArchivo(a.tipo)} · ` : ''}
            {pesoLegible(a.bytes)}
          </span>
        </span>
        <button
          type="button"
          className="p-1.5 rounded-[8px] text-piedra hover:text-tinta"
          aria-label={`Descargar ${a.nombre}`}
          onClick={() =>
            void enlaceArchivo(a).then((u) => {
              if (u) window.location.assign(u);
            })
          }
        >
          <Download size={16} aria-hidden="true" />
        </button>
        {alQuitar && (
          <button type="button" className="p-1.5 rounded-[8px] text-piedra hover:text-peligro" aria-label={`Quitar ${a.nombre}`} onClick={() => alQuitar(a)}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </li>
    ))}
  </ul>
);

/* ------------------------------------------------------------------ */
/* 6. Cómo te avisamos                                                 */
/* ------------------------------------------------------------------ */
const SeccionContacto: React.FC<{ contacto: NonNullable<Respuestas['contacto']>; setContacto: (v: NonNullable<Respuestas['contacto']>) => void }> = ({ contacto, setContacto }) => (
  <>
    <p className="text-[14.5px] leading-relaxed">El resumen diario te llega a vos y a los Account Managers de tu equipo. Para lo urgente, decinos a quién llamamos.</p>
    <div className="grid grid-cols-1 tab:grid-cols-2 gap-4">
      <Campo etiqueta="¿A quién llamamos si es urgente?">
        <input className={claseInput} placeholder="Vos u otra persona" value={contacto.nombre ?? ''} onChange={(x) => setContacto({ ...contacto, nombre: x.target.value })} />
      </Campo>
      <Campo etiqueta="Teléfono con código de país">
        <input className={claseInput} type="tel" inputMode="tel" autoComplete="tel" placeholder="+54 9 11 …" value={contacto.telefono ?? ''} onChange={(x) => setContacto({ ...contacto, telefono: x.target.value })} />
      </Campo>
    </div>
    <Campo etiqueta="¿En qué horario preferís que te escribamos? (opcional)">
      <input className={claseInput} placeholder="Por ejemplo: de 10 a 18, hora de Argentina" value={contacto.horario ?? ''} onChange={(x) => setContacto({ ...contacto, horario: x.target.value })} />
    </Campo>
  </>
);

/* ------------------------------------------------------------------ */
/* Enviada o aprobada                                                  */
/* ------------------------------------------------------------------ */
const ESTADO_INVITACION: Record<string, string> = {
  invitado: 'Le llegó la invitación',
  enlace: 'Cuenta creada, FIRMA le manda el enlace',
  ya_invitado: 'Ya estaba en el portal',
  ya_tiene_cuenta: 'Ya tiene cuenta en otra empresa: FIRMA la suma a la tuya',
  demo: 'Empresa demo, sin invitación',
  error: 'No se pudo invitar, FIRMA lo revisa',
};

const FichaEnviada: React.FC<{ ficha: Ficha; archivos: ArchivoFicha[] }> = ({ ficha, archivos }) => {
  const aprobada = ficha.estado === 'aprobada';
  return (
    <div className="flex flex-col gap-6">
      {aprobada ? (
        <Bloque titulo="Tu plan de los primeros 30 días">
          <p className="whitespace-pre-line text-[15px] leading-[1.65]">{ficha.plan_30_dias}</p>
        </Bloque>
      ) : (
        <Aviso tipo="ok">Recibimos tu ficha. La estamos revisando y en pocos días te dejamos acá tu plan de los primeros 30 días.</Aviso>
      )}

      <Bloque titulo="Tus prioridades">
        <ol className="flex flex-col gap-2">
          {ficha.prioridades.map((a, i) => (
            <li key={a} className="flex items-center gap-3 text-[15px]">
              <span className="w-7 h-7 rounded-full bg-tinta text-marfil grid place-items-center font-heading font-extrabold text-[13px]">{i + 1}</span>
              {tituloArea(a)}
            </li>
          ))}
        </ol>
      </Bloque>

      {ficha.equipo_invitado.length > 0 && (
        <Bloque titulo="Tu equipo en el portal">
          <ul className="flex flex-col divide-y divide-separador">
            {ficha.equipo_invitado.map((i) => (
              <li key={i.email} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[14px]">
                <span className="truncate">{i.email}</span>
                <span className="text-piedra text-[13px]">{ESTADO_INVITACION[i.estado] ?? i.estado}</span>
              </li>
            ))}
          </ul>
        </Bloque>
      )}

      {archivos.length > 0 && (
        <Bloque titulo="Lo que nos mandaste">
          <ListaArchivos archivos={archivos} conTipo />
        </Bloque>
      )}

      <div>
        <Button variant="ghost" onClick={() => navegar('/portal')}>
          Ir a Inicio
        </Button>
      </div>
    </div>
  );
};

export { ListaArchivos, ESTADO_INVITACION };
