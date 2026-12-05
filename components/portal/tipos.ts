/** El rol viejo «miembro» se retiró en la migración 0066: esas cuentas pasaron a csm. */
export type Rol = 'admin' | 'titular' | 'csm' | 'closer' | 'setter';
export type RolCliente = Exclude<Rol, 'admin'>;

/** Roles que se asignan hoy a la gente de un cliente, en el orden del panel. */
export const ROLES_CLIENTE: RolCliente[] = ['titular', 'csm', 'closer', 'setter'];

export interface Permisos {
  crm: boolean;
  casos: boolean;
  /** Contratos y documentos legales. Sin esto, solo protocolos y formación. */
  documentosLegales: boolean;
  agenda: boolean;
  /** Administración de la empresa: pagos, equipo y servicios */
  gestion: boolean;
}

/**
 * Genera contratos y ve los del equipo: FIRMA, el titular y quien tiene el área
 * Legales u Operaciones (CLAUDE.md, regla 1). La base aplica lo mismo (migración 0064).
 */
export const generaContratos = (perfil: Pick<Perfil, 'rol' | 'areas'>): boolean =>
  perfil.rol === 'admin' || perfil.rol === 'titular' || (perfil.areas ?? []).some((a) => a === 'legales' || a === 'operaciones');

/** Ve la sección Asuntos: por su rol o, solo con los de sus clientes, por su cartera (migración 0057). */
export const veAsuntos = (perfil: Pick<Perfil, 'rol' | 'cartera'>): boolean => permisosDe(perfil.rol).casos || perfil.cartera === true;

/** Lo que ve cada rol. La base de datos aplica las mismas reglas (migración 0012). */
export function permisosDe(rol: Rol): Permisos {
  switch (rol) {
    case 'admin':
    case 'titular':
      return { crm: true, casos: true, documentosLegales: true, agenda: true, gestion: true };
    case 'csm':
      return { crm: true, casos: true, documentosLegales: true, agenda: true, gestion: false };
    case 'closer':
      return { crm: true, casos: false, documentosLegales: false, agenda: true, gestion: false };
    case 'setter':
      return { crm: false, casos: false, documentosLegales: false, agenda: false, gestion: false };
    // Un rol que el portal no conoce no ve nada sensible: solo protocolos.
    default:
      return { crm: false, casos: false, documentosLegales: false, agenda: false, gestion: false };
  }
}

export interface Organizacion {
  id: string;
  nombre: string;
  razon_social: string | null;
  pais: string;
  activa: boolean;
  notas: string | null;
  creado_en: string;
  prefijo_crm?: string | null;
  seguimiento_cobranza?: boolean;
  logo_url?: string | null;
  drive_carpeta_revision?: string | null;
  /** starter o eminent (0059). Obligatorio desde la migración 0054; lo que sale de la norma es el monto del abono. */
  plan?: 'starter' | 'eminent' | null;
  /** Empresa ficticia para grabar procesos (migración 0029). No manda mails. */
  demo?: boolean;
  /** Monedas en que cobra la empresa, la primera es la propuesta (migración 0072). */
  monedas?: string[];
}

export interface Perfil {
  id: string;
  email: string;
  nombre: string | null;
  rol: Rol;
  organizacion_id: string | null;
  areas: string[];
  activo: boolean;
  creado_en: string;
  ultimo_ingreso: string | null;
  /** Cargo que se muestra en lugar del rol, por ejemplo CEO & Founder. No cambia los permisos. */
  cargo?: string | null;
  /** Es responsable de clientes con asuntos: ve esos asuntos aunque su rol no vea Asuntos. Lo calcula el portal. */
  cartera?: boolean;
}

export interface Area {
  clave: string;
  nombre: string;
  orden: number;
}

export interface EntradaRegistro {
  id: number;
  usuario_id: string | null;
  actor_id: string | null;
  accion: string;
  detalle: Record<string, unknown>;
  creado_en: string;
  organizacion_id?: string | null;
  /** Lo hizo alguien de FIRMA. */
  actor_es_staff?: boolean;
}

export interface Agenda {
  id: string;
  organizacion_id: string | null;
  titulo: string;
  descripcion: string | null;
  duracion_min: number | null;
  url: string;
  orden: number;
  activa: boolean;
  /** La agenda de la reunión con el equipo de servicio del cliente, que se reserva desde la ficha de ingreso (0085). No se lista en Agenda. */
  en_ficha?: boolean;
}

export type SeccionDocumento = 'servicio' | 'equipo' | 'otros';

export interface Documento {
  id: string;
  seccion: SeccionDocumento;
  organizacion_id: string | null;
  titulo: string;
  descripcion: string | null;
  version: string | null;
  areas: string[];
  archivo_ruta: string | null;
  archivo_nombre: string | null;
  archivo_bytes: number | null;
  url: string | null;
  es_protocolo?: boolean;
  /** Contrato modelo de closer o setter de la empresa (0063). */
  modelo_contrato?: 'closer' | 'setter' | null;
  /** Persona del equipo a la que corresponde el contrato (0068). Lo ven solo el titular, Legales y Operaciones. */
  equipo_miembro_id?: string | null;
  /** Fecha en que termina el contrato de esa persona, AAAA-MM-DD (0068). */
  contrato_vence_el?: string | null;
  orden: number;
  activo: boolean;
  creado_en: string;
  actualizado_en: string;
}

export const ROTULO_ROL: Record<Rol, string> = {
  admin: 'Admin FIRMA',
  titular: 'Titular',
  csm: 'Account Manager',
  closer: 'Closer',
  setter: 'Setter',
};

/** Lo que se lee debajo del nombre: el cargo si tiene uno, si no el rol. */
export const cargoDe = (perfil: Pick<Perfil, 'rol' | 'cargo'>): string => perfil.cargo?.trim() || ROTULO_ROL[perfil.rol] || 'Equipo';

export const AYUDA_ROL: Record<RolCliente, string> = {
  titular: 'Todo lo de su empresa, incluidos el equipo, los pagos y los servicios.',
  csm: 'Todo menos la administración de la empresa (equipo, pagos y servicios).',
  closer: 'CRM y agenda, sin casos de conflicto. De documentos, solo protocolos y formación.',
  setter: 'Solo protocolos y formación.',
};

export const PAISES: Record<string, string> = {
  AR: 'Argentina',
  ES: 'España',
  US: 'Estados Unidos',
  UY: 'Uruguay',
  MX: 'México',
  OTRO: 'Otro',
};

export function fechaCorta(iso: string | null): string {
  if (!iso) return 'Nunca';
  return new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
}
