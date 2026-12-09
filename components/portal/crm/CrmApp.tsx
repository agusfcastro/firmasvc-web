import React, { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { Encabezado, Interruptor, Marco } from '../ui';
import { generaContratos, permisosDe, type Organizacion, type Perfil } from '../tipos';
import { Listado } from './Listado';
import { Ficha } from './Ficha';
import { AltaCliente } from './AltaCliente';
import { Casos } from './Casos';
import { Servicios } from './Servicios';
import { Equipo } from './Equipo';
import { Variables } from './Variables';
import { Llamadas } from './Llamadas';
import { Comprobantes } from './Comprobantes';
import { Reuniones } from './Reuniones';
import { registrarLectura } from '../lecturas';
import { Selector } from '../campos';

/**
 * CRM legal de cada cliente de FIRMA.
 *   /portal/crm                lista (el admin elige la organización)
 *   /portal/crm/nuevo          alta
 *   /portal/crm/casos          casos de conflicto e indicadores del protocolo
 *   /portal/crm/servicios      servicios que vende la empresa, con ticket opcional y modelo de contrato
 *   /portal/crm/equipo         closers, setters y Account Managers de la empresa
 *   /portal/crm/variables      variables propias de la empresa para los contratos modelo
 *   /portal/crm/llamadas       Fathom de cada integrante y llamadas recibidas (un closer ve solo las suyas)
 *   /portal/crm/comprobantes   invoices y recibos a los clientes, con numeración correlativa
 *   /portal/crm/reuniones      reuniones del equipo con clientes y prospectos, con las llamadas de Fathom (?cliente= filtra uno)
 *   /portal/crm/<id>           ficha del cliente final
 */
export const CrmApp: React.FC<{ perfil: Perfil; organizacion: Organizacion | null; ruta: string }> = ({ perfil, organizacion, ruta }) => {
  const esAdmin = perfil.rol === 'admin';
  const [orgs, setOrgs] = useState<Organizacion[]>([]);
  const [orgId, setOrgId] = useState<string | null>(() => {
    if (!esAdmin) return organizacion?.id ?? null;
    const q = new URLSearchParams(window.location.search).get('org');
    try {
      return q || window.localStorage.getItem('firma-crm-org');
    } catch {
      return q;
    }
  });

  useEffect(() => {
    if (!esAdmin || !supabase) return;
    supabase
      .from('organizaciones')
      .select('*')
      .order('nombre')
      .then(({ data }) => {
        const lista = (data as Organizacion[]) ?? [];
        setOrgs(lista);
        if (!orgId || !lista.some((o) => o.id === orgId)) setOrgId(lista[0]?.id ?? null);
      });
  }, [esAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!esAdmin || !orgId) return;
    // Que FIRMA entró a un negocio queda en la bitácora de ese negocio.
    registrarLectura('negocio', orgId);
    try {
      window.localStorage.setItem('firma-crm-org', orgId);
    } catch {
      /* sin almacenamiento */
    }
  }, [esAdmin, orgId]);

  // La configuración de la empresa (por ejemplo si se sigue la cobranza) se lee siempre de la base.
  const [orgDatos, setOrgDatos] = useState<Organizacion | null>(null);
  useEffect(() => {
    if (!supabase || !orgId) return;
    supabase
      .from('organizaciones')
      .select('*')
      .eq('id', orgId)
      .maybeSingle()
      .then(({ data }) => setOrgDatos((data as Organizacion) ?? null));
  }, [orgId]);

  async function alternarCobranza(valor: boolean) {
    if (!supabase || !orgId) return;
    const { error } = await supabase.from('organizaciones').update({ seguimiento_cobranza: valor }).eq('id', orgId);
    if (!error) setOrgDatos((o) => (o ? { ...o, seguimiento_cobranza: valor } : o));
  }

  const pedido = ruta.replace(/^\/portal\/crm\/?/, '');
  const orgActual = orgDatos ?? (esAdmin ? orgs.find((o) => o.id === orgId) ?? null : organizacion);
  const cobranza = Boolean(orgDatos?.seguimiento_cobranza);
  const interruptor = esAdmin ? (
    <Interruptor
      activo={cobranza}
      alCambiar={alternarCobranza}
      etiqueta="Seguimiento de cobranza"
      ayuda={cobranza ? 'Se marcan las cuotas pagadas y hay alertas de vencidas.' : 'Solo se registra el plan pactado para el contrato.'}
    />
  ) : null;
  const permisos = permisosDe(perfil.rol);
  const puedeGestionar = permisos.gestion;
  const verCasos = permisos.casos;
  // Sin acceso a casos, esa ruta muestra el listado.
  const sub = pedido === 'casos' && !verCasos ? '' : pedido;

  const selector =
    esAdmin && orgs.length > 1 ? (
      <label className="flex flex-col gap-2">
        <span className="text-[12.5px] font-medium text-piedra">Cliente de FIRMA</span>
        <Selector
          className="h-12 pl-3.5 pr-10 bg-white border border-tinta font-medium text-[15px] focus:outline-none focus:ring-1 focus:ring-bosque"
          value={orgId ?? ''}
          onChange={(e) => setOrgId(e.target.value)}
        >
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </Selector>
      </label>
    ) : null;

  return (
    <Marco perfil={perfil} orgId={orgId}>
      {!orgId ? (
        <Encabezado eyebrow="CRM legal" titulo="Sin clientes todavía" bajada="Cuando des de alta una empresa en Administración, su CRM aparece acá." />
      ) : sub === 'nuevo' ? (
        <AltaCliente orgId={orgId} esAdmin={esAdmin} orgNombre={orgActual?.nombre ?? ''} cobranza={cobranza} monedas={orgActual?.monedas?.length ? orgActual.monedas : ['USD']} />
      ) : sub === 'servicios' ? (
        <Servicios orgId={orgId} orgNombre={orgActual?.nombre ?? ''} esAdmin={esAdmin} puedeGestionar={puedeGestionar} />
      ) : sub === 'equipo' ? (
        <Equipo orgId={orgId} orgNombre={orgActual?.nombre ?? ''} puedeGestionar={puedeGestionar} />
      ) : sub === 'variables' ? (
        <Variables orgId={orgId} orgNombre={orgActual?.nombre ?? ''} puedeGestionar={puedeGestionar} />
      ) : sub === 'llamadas' ? (
        <Llamadas orgId={orgId} orgNombre={orgActual?.nombre ?? ''} puedeGestionar={puedeGestionar} verTodo={verCasos} />
      ) : sub === 'reuniones' ? (
        <Reuniones orgId={orgId} orgNombre={orgActual?.nombre ?? ''} puedeGestionar={puedeGestionar} />
      ) : sub === 'comprobantes' || sub.startsWith('comprobantes/') ? (
        <Comprobantes orgId={orgId} orgNombre={orgActual?.nombre ?? ''} ruta={ruta} puedeGestionar={puedeGestionar} selector={selector} />
      ) : sub === 'casos' ? (
        <Casos orgId={orgId} orgNombre={orgActual?.nombre ?? ''} puedeGestionar={puedeGestionar} selector={selector} cambiarOrg={esAdmin ? setOrgId : undefined} />
      ) : sub ? (
        <Ficha id={sub} esAdmin={esAdmin} puedeGestionar={puedeGestionar} editaContrato={generaContratos(perfil)} verCasos={verCasos} orgNombre={orgActual?.nombre ?? ''} cobranza={cobranza} />
      ) : (
        <Listado orgId={orgId} orgNombre={orgActual?.nombre ?? ''} selector={selector} cobranza={cobranza} interruptor={interruptor} verCasos={verCasos} />
      )}
    </Marco>
  );
};

export default CrmApp;
