import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { supabase } from '../supabase';
import { Enlace } from '../ui';
import { llamarSobres } from '../firmas/api';
import { BotonCopiar } from './firma';
import { hoyISO, type ClienteCrm, type IntegranteEquipo } from './tipos';
import { Opciones } from '../campos';
import { claseBotonHero } from '../../Button';

/**
 * Onboardings de la empresa en el inicio. Por defecto, los del día ordenados
 * por hora; con la vista de calendario se ve el mes y se elige otro día.
 * El cliente lleva a su ficha del CRM y, al lado, se copia el enlace del
 * contrato: el de firma del cliente si está en firma, o el contrato firmado.
 * Sin `orgId` (el inicio de FIRMA) junta los de todas las empresas, sin las
 * demo, y cada cliente dice a qué cuenta pertenece.
 */

type Fila = Pick<ClienteCrm, 'id' | 'nombre' | 'email' | 'servicio' | 'fecha_onboarding' | 'estado_firma' | 'link_contrato_servicio' | 'responsable' | 'responsable_id' | 'closer_id' | 'organizacion_id'>;

/** Día en la hora del navegador, igual que el campo de la ficha. */
const diaDe = (iso: string): string => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

function sumarDias(dia: string, n: number): string {
  const [y, m, d] = dia.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

const inicioLocal = (dia: string): Date => {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });

function rotuloDia(dia: string, hoy: string): string {
  if (dia === hoy) return 'Hoy';
  if (dia === sumarDias(hoy, 1)) return 'Mañana';
  if (dia === sumarDias(hoy, -1)) return 'Ayer';
  const t = inicioLocal(dia).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const DIAS_SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const claseFlecha = claseBotonHero('ghost', 'md', false, true);

export const OnboardingsDia: React.FC<{ orgId?: string }> = ({ orgId }) => {
  const todas = !orgId;
  const hoy = hoyISO();
  const [dia, setDia] = useState(hoy);
  const [vista, setVista] = useState<'dia' | 'calendario'>('dia');
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [equipo, setEquipo] = useState<IntegranteEquipo[]>([]);
  const [enlaces, setEnlaces] = useState<Record<string, string>>({});
  const [cuentas, setCuentas] = useState<Record<string, string> | null>(todas ? null : {});

  // Con todas las empresas: el nombre de cada cuenta, sin las demo.
  useEffect(() => {
    if (!supabase || !todas) return;
    supabase
      .from('organizaciones')
      .select('id, nombre, demo')
      .then(({ data }) =>
        setCuentas(Object.fromEntries(((data ?? []) as { id: string; nombre: string; demo: boolean | null }[]).filter((o) => !o.demo).map((o) => [o.id, o.nombre]))),
      );
  }, [todas]);

  // Se trae el mes visible entero: alcanza para el día y para el calendario.
  const mesConsulta = vista === 'calendario' ? mes : dia.slice(0, 7);
  useEffect(() => {
    if (!supabase) return;
    let vivo = true;
    const desde = inicioLocal(`${mesConsulta}-01`);
    const hasta = new Date(desde.getFullYear(), desde.getMonth() + 1, 1);
    let consulta = supabase
      .from('crm_clientes')
      .select('id, nombre, email, servicio, fecha_onboarding, estado_firma, link_contrato_servicio, responsable, responsable_id, closer_id, organizacion_id');
    if (orgId) consulta = consulta.eq('organizacion_id', orgId);
    consulta
      .neq('estado_firma', 'Baja')
      .gte('fecha_onboarding', desde.toISOString())
      .lt('fecha_onboarding', hasta.toISOString())
      .order('fecha_onboarding')
      .then(({ data }) => vivo && setFilas((data ?? []) as Fila[]));
    return () => {
      vivo = false;
    };
  }, [orgId, mesConsulta]);

  useEffect(() => {
    if (!supabase) return;
    let consulta = supabase.from('equipo_miembros').select('*');
    if (orgId) consulta = consulta.eq('organizacion_id', orgId);
    consulta.then(({ data }) => setEquipo((data ?? []) as IntegranteEquipo[]));
  }, [orgId]);

  // Con todas las empresas, solo las de cuentas conocidas (así quedan afuera las demo).
  const visibles = useMemo(() => (filas && cuentas ? (todas ? filas.filter((f) => f.organizacion_id in cuentas) : filas) : null), [filas, cuentas, todas]);
  const delDia = useMemo(() => (visibles ?? []).filter((f) => f.fecha_onboarding && diaDe(f.fecha_onboarding) === dia), [visibles, dia]);

  // Enlace de firma de cada cliente del día con el contrato en firma. No se guarda: lo calcula el servidor.
  // Se vuelve a pedir al volver a la pestaña o a la ventana, así un contrato anulado y vuelto a mandar
  // desde la ficha (u otra pestaña) muestra el enlace nuevo sin recargar, y el viejo deja de copiarse.
  const clavesDia = delDia.map((f) => `${f.id}:${f.email ?? ''}:${f.estado_firma ?? ''}`).join(',');
  const [refresco, setRefresco] = useState(0);
  useEffect(() => {
    const volver = () => {
      if (document.visibilityState === 'visible') setRefresco((n) => n + 1);
    };
    window.addEventListener('focus', volver);
    document.addEventListener('visibilitychange', volver);
    return () => {
      window.removeEventListener('focus', volver);
      document.removeEventListener('visibilitychange', volver);
    };
  }, []);
  useEffect(() => {
    if (!supabase) return;
    if (!delDia.length) {
      setEnlaces({});
      return;
    }
    let vivo = true;
    const sb = supabase;
    void (async () => {
      const { data: contratos } = await sb.from('crm_contratos_firma').select('cliente_id, sobre_id').in('cliente_id', delDia.map((f) => f.id)).not('sobre_id', 'is', null);
      const lista = (contratos ?? []) as { cliente_id: string; sobre_id: string }[];
      const { data: sobres } = lista.length ? await sb.from('firma_sobres').select('id, estado').in('id', lista.map((c) => c.sobre_id)) : { data: [] };
      const enCurso = new Set(((sobres ?? []) as { id: string; estado: string }[]).filter((s) => s.estado === 'en_curso').map((s) => s.id));
      const nuevos: Record<string, string> = {};
      await Promise.all(
        lista
          .filter((c) => enCurso.has(c.sobre_id))
          .map(async (c) => {
            const r = await llamarSobres<{ enlaces: { email: string; url: string; pedir_documento?: boolean }[] }>({ accion: 'enlaces', sobre_id: c.sobre_id });
            if (!r.ok) return;
            const mail = (delDia.find((f) => f.id === c.cliente_id)?.email ?? '').trim().toLowerCase();
            // Por mail; si el mail se corrigió solo en el envío, el del cliente es el único que pide documento
            // (quien firma por la empresa no lo pide). Nunca se toma otro: sería el enlace de la empresa.
            const propio =
              r.datos.enlaces.find((x) => x.email.toLowerCase() === mail) ??
              (r.datos.enlaces.filter((x) => x.pedir_documento).length === 1 ? r.datos.enlaces.find((x) => x.pedir_documento) : undefined);
            if (propio) nuevos[c.cliente_id] = propio.url;
          }),
      );
      // Se reemplaza entero: el enlace de un envío anulado no queda colgado.
      if (vivo) setEnlaces(nuevos);
    })();
    return () => {
      vivo = false;
    };
  }, [clavesDia, refresco]); // eslint-disable-line react-hooks/exhaustive-deps

  const nombreDe = (id: string | null | undefined) => (id ? equipo.find((m) => m.id === id)?.nombre ?? null : null);

  function irAlDia(d: string) {
    setDia(d);
    setVista('dia');
  }

  const cabeza = (
    <div className="p-tarjeta-cabeza">
      <h2>Onboardings</h2>
      {vista === 'dia' && delDia.length > 0 && (
        <span className="min-w-[22px] h-[22px] px-1.5 grid place-items-center rounded-pastilla bg-tinta text-marfil text-[12px] font-bold tabular-nums">{delDia.length}</span>
      )}
      <Opciones
        etiqueta="Vista"
        className="ml-auto"
        valor={vista}
        alCambiar={(v) => {
          if (v === 'calendario') setMes(dia.slice(0, 7));
          setVista(v);
        }}
        opciones={[
          { valor: 'dia', texto: <><List size={14} aria-hidden="true" /> <span className="max-[419px]:sr-only">Día</span></> },
          { valor: 'calendario', texto: <><CalendarDays size={14} aria-hidden="true" /> <span className="max-[419px]:sr-only">Calendario</span></> },
        ]}
      />
    </div>
  );

  if (vista === 'calendario') {
    const primero = inicioLocal(`${mes}-01`);
    const ultimo = new Date(primero.getFullYear(), primero.getMonth() + 1, 0).getDate();
    const corrimiento = (primero.getDay() + 6) % 7; // la semana arranca el lunes
    const porDia: Record<string, number> = {};
    for (const f of visibles ?? []) if (f.fecha_onboarding) porDia[diaDe(f.fecha_onboarding)] = (porDia[diaDe(f.fecha_onboarding)] ?? 0) + 1;
    const moverMes = (n: number) => {
      const x = new Date(primero.getFullYear(), primero.getMonth() + n, 1);
      setMes(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`);
    };
    const nombreMes = primero.toLocaleDateString('es-AR', { month: 'long' });
    const tituloMes = `${nombreMes.charAt(0).toUpperCase()}${nombreMes.slice(1)} ${primero.getFullYear()}`;
    return (
      <section className="p-tarjeta">
        {cabeza}
        <div className="px-5 desk:px-6 py-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <button type="button" className={claseFlecha} aria-label="Mes anterior" onClick={() => moverMes(-1)}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="font-medium">{tituloMes}</span>
            <button type="button" className={claseFlecha} aria-label="Mes siguiente" onClick={() => moverMes(1)}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {DIAS_SEMANA.map((d, i) => (
              <span key={i} className="text-[12px] text-piedra py-1" aria-hidden="true">
                {d}
              </span>
            ))}
            {Array.from({ length: corrimiento }, (_, i) => (
              <span key={`v${i}`} />
            ))}
            {Array.from({ length: ultimo }, (_, i) => {
              const d = `${mes}-${String(i + 1).padStart(2, '0')}`;
              const n = porDia[d] ?? 0;
              const esHoy = d === hoy;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => irAlDia(d)}
                  aria-label={`${rotuloDia(d, hoy)}: ${n === 0 ? 'sin onboardings' : n === 1 ? '1 onboarding' : `${n} onboardings`}`}
                  className={`relative h-11 flex flex-col items-center justify-center text-[14px] tabular-nums border transition-colors duration-150 hover:border-tinta ${
                    d === dia ? 'border-tinta' : 'border-transparent'
                  } ${n ? 'bg-bosque-suave text-bosque font-semibold' : ''} ${esHoy ? 'underline underline-offset-4' : ''}`}
                >
                  {i + 1}
                  {n > 0 && <span className="text-[10.5px] leading-none mt-0.5">{n}</span>}
                </button>
              );
            })}
          </div>
          <p className="text-[13px] text-piedra">Elegí un día para ver sus onboardings.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="p-tarjeta">
      {cabeza}
      <div className="px-5 desk:px-6 pt-4 flex items-center gap-2">
        <button type="button" className={claseFlecha} aria-label="Día anterior" onClick={() => setDia(sumarDias(dia, -1))}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <button type="button" className={claseFlecha} aria-label="Día siguiente" onClick={() => setDia(sumarDias(dia, 1))}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <span className="font-medium ml-1">{rotuloDia(dia, hoy)}</span>
        {dia !== hoy && (
          <button type="button" className="ml-auto text-[13.5px] text-piedra underline underline-offset-4 hover:text-bosque" onClick={() => setDia(hoy)}>
            Volver a hoy
          </button>
        )}
      </div>
      {visibles === null ? (
        <p className="px-5 desk:px-6 py-6 text-[14px] text-piedra">Cargando los onboardings…</p>
      ) : !delDia.length ? (
        <p className="px-5 desk:px-6 py-6 text-[14px] text-piedra">{dia === hoy ? 'No hay onboardings para hoy.' : 'No hay onboardings ese día.'}</p>
      ) : (
        <ul className="mt-2">
          {delDia.map((f) => {
            const responsable = nombreDe(f.responsable_id) ?? f.responsable;
            const closer = nombreDe(f.closer_id);
            const enlace = enlaces[f.id] ?? (f.estado_firma === 'Firmado' ? f.link_contrato_servicio : null);
            return (
              <li key={f.id} className="border-b border-separador last:border-b-0 px-5 desk:px-6 py-3.5 flex items-center gap-4">
                <span className="w-14 shrink-0 font-heading font-bold text-[16px] tabular-nums">{hora(f.fecha_onboarding!)}</span>
                <span className="flex flex-col min-w-0 flex-1">
                  <Enlace a={todas ? `/portal/crm/${f.id}?org=${f.organizacion_id}` : `/portal/crm/${f.id}`} className="font-medium text-[15px] truncate hover:text-bosque underline-offset-4 hover:underline">
                    {f.nombre}
                  </Enlace>
                  <span className="text-[13px] text-piedra truncate">
                    {todas && <span className="font-semibold text-tinta">{cuentas?.[f.organizacion_id]} · </span>}
                    {[f.servicio, responsable && `Account Manager ${responsable}`, closer && `Closer ${closer}`].filter(Boolean).join(' · ') || 'Sin responsable asignado'}
                  </span>
                </span>
                {enlace ? (
                  <BotonCopiar texto={enlace} descripcion={f.estado_firma === 'Firmado' ? `Copiar el contrato firmado de ${f.nombre}` : `Copiar el enlace de firma de ${f.nombre}`} />
                ) : (
                  <span
                    className="inline-flex items-center justify-center w-9 h-9 border border-tinta/10 text-piedra/50 shrink-0"
                    title={f.estado_firma === 'Firmado' ? 'El contrato firmado no tiene enlace cargado' : 'El contrato todavía no se mandó a firmar'}
                    aria-label={`Sin enlace de contrato para ${f.nombre}`}
                  >
                    —
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
