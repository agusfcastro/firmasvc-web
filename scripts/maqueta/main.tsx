/**
 * Pantallas de la maqueta. Ver vite.config.ts.
 *   ?pantalla=crm            Clientes (?vista=tiempo o lista, ?panel=cerrado oculta el panel)
 *   ?pantalla=documentos     Documentos visto por FIRMA (?seccion=equipo u otros, ?empresa=<id>)
 *   ?pantalla=alta           Alta de un cliente en el CRM, para ver los campos
 *   ?pantalla=firmas         Firmas visto por FIRMA
 *   ?pantalla=admin-documentos  Administración › Documentos
 *   ?pantalla=inicio         Inicio del titular, con el aviso de la ficha de ingreso
 *   ?pantalla=ingreso        Ficha de ingreso «Contanos tu negocio» del titular (?ficha=norte la muestra enviada, ?paso=2 abre ese paso)
 *   ?pantalla=admin-fichas   Administración › Fichas de ingreso (?empresa=org-norte abre una)
 *   ?ruta=/portal/crm/...    cualquier pantalla del CRM como la ve el titular (ficha, casos, reuniones…)
 *   ?ruta=/portal/equipo/... cualquier pantalla de Equipo como la ve el titular (atencion, persona/<id>…)
 */
import React from 'react';
import ReactDOM from 'react-dom/client';
import './maqueta.css';
import '@fontsource-variable/archivo/wdth.css';
import { Marco } from '../../components/portal/ui';
import { Listado } from '../../components/portal/crm/Listado';
import { Documentos } from '../../components/portal/Documentos';
import { AltaCliente } from '../../components/portal/crm/AltaCliente';
import { Firmas } from '../../components/portal/firmas/Firmas';
import { PanelAdmin } from '../../components/portal/admin/PanelAdmin';
import { CrmApp } from '../../components/portal/crm/CrmApp';
import { EquipoApp } from '../../components/portal/equipo/EquipoApp';
import { Inicio } from '../../components/portal/Inicio';
import { FichaIngreso } from '../../components/portal/ingreso/FichaIngreso';
import type { EstadoSesion } from '../../components/portal/useSesion';
import { ORG, PERFIL, PERFIL_FIRMA } from './datos';
import type { Organizacion, Perfil } from '../../components/portal/tipos';

const q = new URLSearchParams(window.location.search);
const pantalla = q.get('pantalla') ?? 'crm';
try {
  window.localStorage.setItem('firma-crm-vista', q.get('vista') === 'lista' ? 'lista' : 'tiempo');
  window.localStorage.setItem('firma-panel-seccion', q.get('panel') === 'cerrado' ? 'cerrado' : 'abierto');
  window.localStorage.setItem('firma-crm-por-pagina', '20');
} catch {
  /* sin almacenamiento */
}

// Recién dada de alta, así Inicio muestra la tarjeta de la ficha de ingreso.
const org = { id: ORG, nombre: 'Empresa Demo', plan: 'eminent', monedas: ['USD'], creado_en: new Date().toISOString() } as unknown as Organizacion;
const firma = PERFIL_FIRMA as unknown as Perfil;
const titular = PERFIL as unknown as Perfil;
const empresa = q.get('empresa');
const seccion = q.get('seccion');

let ruta = '/portal/crm';
let contenido: React.ReactNode = (
  <Marco perfil={titular}>
    <Listado orgId={ORG} orgNombre="Empresa Demo" cobranza verCasos />
  </Marco>
);
const rutaCrm = q.get('ruta');
if (rutaCrm?.startsWith('/portal/crm')) {
  ruta = rutaCrm;
  contenido = <CrmApp perfil={titular} organizacion={org} ruta={ruta} />;
} else if (rutaCrm?.startsWith('/portal/equipo')) {
  // Con ?como=firma, Equipo como lo ve FIRMA (por ejemplo, el análisis de los chats en revisión).
  ruta = rutaCrm;
  const comoFirma = q.get('como') === 'firma';
  contenido = <EquipoApp perfil={comoFirma ? firma : titular} organizacion={comoFirma ? null : org} ruta={ruta} />;
} else if (pantalla === 'documentos') {
  ruta = seccion ? `/portal/documentos/${seccion}` : '/portal/documentos';
  contenido = <Documentos perfil={firma} organizacion={null} ruta={ruta} />;
} else if (pantalla === 'alta') {
  ruta = '/portal/crm/nuevo';
  contenido = (
    <Marco perfil={titular}>
      <AltaCliente orgId={ORG} esAdmin={false} orgNombre="Empresa Demo" cobranza monedas={['USD']} />
    </Marco>
  );
} else if (pantalla === 'firmas') {
  ruta = '/portal/firmas';
  contenido = <Firmas perfil={firma} organizacion={null} ruta={ruta} />;
} else if (pantalla === 'admin-documentos') {
  ruta = '/portal/admin/documentos';
  contenido = <PanelAdmin perfil={firma} ruta={ruta} />;
} else if (pantalla === 'inicio') {
  ruta = '/portal';
  contenido = <Inicio estado={{ perfil: titular, organizacion: org } as unknown as EstadoSesion} />;
} else if (pantalla === 'ingreso') {
  ruta = '/portal/ingreso';
  const norte = q.get('ficha') === 'norte';
  contenido = <FichaIngreso perfil={norte ? { ...titular, organizacion_id: 'org-norte' } : titular} organizacion={norte ? ({ ...org, id: 'org-norte', nombre: 'Estudio Norte' } as Organizacion) : org} />;
} else if (pantalla === 'admin-fichas') {
  ruta = '/portal/admin/fichas';
  contenido = <PanelAdmin perfil={firma} ruta={ruta} />;
}
const paso = q.get('paso');
window.history.replaceState(null, '', `${ruta}${empresa ? `?empresa=${empresa}` : paso ? `?paso=${paso}` : ''}`);
// Las pantallas del CRM se mueven con navegar(): se vuelve a pintar la de la dirección nueva.
if (rutaCrm) window.addEventListener('popstate', () => window.location.replace(`/?ruta=${encodeURIComponent(window.location.pathname)}`));

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>{contenido}</React.StrictMode>);
