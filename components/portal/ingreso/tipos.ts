/**
 * Ficha de ingreso «Contanos tu negocio» (migración 0084). La completa el titular
 * al entrar al portal y la revisa FIRMA. Las respuestas van en fichas_ingreso.respuestas.
 */

export type Area = 'clientes' | 'equipo' | 'servicio' | 'marca' | 'sociedad';
export type TieneSociedad = 'si' | 'no' | 'tramite';
export type EstadoFicha = 'borrador' | 'enviada' | 'aprobada';
export type RolEquipo = 'csm' | 'closer' | 'setter' | 'otro';
export type TipoArchivo = 'sociedad' | 'contrato_clientes' | 'contrato_equipo' | 'reembolso' | 'reclamo' | 'otro';

export interface PersonaEquipo {
  nombre: string;
  email: string;
  rol: RolEquipo | '';
  cargo?: string;
  contratacion?: string;
}

export interface Respuestas {
  empresa?: {
    nombre_comercial?: string;
    rubro?: string;
    que_vende?: string;
    que_vende_otro?: string;
    pais?: string;
    monedas?: string[];
  };
  sociedad?: { tipo?: string; razon_social?: string; numero_fiscal?: string };
  preocupacion?: string;
  equipo?: PersonaEquipo[];
  enlaces?: { url: string; nota?: string }[];
  contacto?: { nombre?: string; telefono?: string; horario?: string };
}

export interface Ficha {
  organizacion_id: string;
  respuestas: Respuestas;
  tiene_sociedad: TieneSociedad | null;
  prioridades: Area[];
  estado: EstadoFicha;
  enviada_en: string | null;
  equipo_invitado: { email: string; estado: string; detalle?: string }[];
  nota_firma: string | null;
  plan_30_dias: string | null;
  revisada_en: string | null;
  actualizado_en: string;
}

export interface ArchivoFicha {
  id: string;
  organizacion_id: string;
  tipo: TipoArchivo;
  ruta: string;
  nombre: string;
  bytes: number | null;
  creado_en: string;
}

export const BUCKET_INGRESO = 'ingreso';

/**
 * La ficha se pide a las empresas dadas de alta desde el 4 de diciembre de 2026 (medianoche de
 * Argentina). Las anteriores no ven la tarjeta en Inicio ni figuran como pendientes en
 * Administración, salvo que hayan empezado la ficha por su cuenta en /portal/ingreso.
 */
export const FICHA_DESDE = '2026-12-04T03:00:00Z';
export const pideFicha = (creadoEn: string | null | undefined): boolean => Boolean(creadoEn) && Date.parse(creadoEn!) >= Date.parse(FICHA_DESDE);
export const MAX_ARCHIVO = 20 * 1024 * 1024;
export const ACEPTA_ARCHIVOS = '.pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,.heic';

/** Las áreas del orden de prioridades, con lo que cubre cada una. */
export const AREAS: { clave: Area; titulo: string; texto: string }[] = [
  { clave: 'clientes', titulo: 'Clientes', texto: 'Contratos, reembolsos, contracargos y reclamos.' },
  { clave: 'equipo', titulo: 'Equipo', texto: 'Contratos con tu gente y riesgo laboral.' },
  { clave: 'servicio', titulo: 'Servicio', texto: 'Términos, garantías y lo que prometés.' },
  { clave: 'marca', titulo: 'Marca', texto: 'Registro y protección de tu nombre.' },
  { clave: 'sociedad', titulo: 'Sociedad', texto: 'Armar la estructura de tu empresa.' },
];

export const tituloArea = (a: Area): string => AREAS.find((x) => x.clave === a)?.titulo ?? a;

/** Las áreas que se ordenan: sin Sociedad si ya la tiene. */
export const areasParaOrdenar = (tiene: TieneSociedad | null): Area[] => AREAS.map((a) => a.clave).filter((a) => tiene !== 'si' || a !== 'sociedad');

export const QUE_VENDE: { valor: string; texto: string }[] = [
  { valor: 'programa', texto: 'Programa o curso' },
  { valor: 'mentoria', texto: 'Mentoría o consultoría' },
  { valor: 'saas', texto: 'Software (SaaS)' },
  { valor: 'agencia', texto: 'Agencia o servicios' },
  { valor: 'otro', texto: 'Otra cosa' },
];

export const PAISES_FICHA: { valor: string; texto: string }[] = [
  { valor: 'AR', texto: 'Argentina' },
  { valor: 'US', texto: 'Estados Unidos' },
  { valor: 'PE', texto: 'Perú' },
  { valor: 'otro', texto: 'Otro país' },
];

export const MONEDAS_FICHA = ['USD', 'ARS', 'PEN', 'EUR', 'Cripto'];

export const TIPOS_SOCIEDAD = ['LLC', 'Corporation (Inc.)', 'SAS', 'SRL', 'SA', 'SAC', 'Otra'];

export const ROLES_EQUIPO: { valor: RolEquipo; texto: string }[] = [
  { valor: 'csm', texto: 'Account Manager' },
  { valor: 'closer', texto: 'Closer' },
  { valor: 'setter', texto: 'Setter' },
  { valor: 'otro', texto: 'Otro rol' },
];

export const CONTRATACION: { valor: string; texto: string }[] = [
  { valor: '', texto: 'Prefiero no decirlo' },
  { valor: 'monotributo', texto: 'Factura (monotributo o contractor)' },
  { valor: 'dependencia', texto: 'En relación de dependencia' },
  { valor: 'sin_contrato', texto: 'Sin contrato' },
  { valor: 'socio', texto: 'Es socio' },
];

export const TIPOS_ARCHIVO: { valor: TipoArchivo; texto: string }[] = [
  { valor: 'sociedad', texto: 'Papeles de la sociedad' },
  { valor: 'contrato_clientes', texto: 'Contrato con clientes' },
  { valor: 'contrato_equipo', texto: 'Contrato con el equipo' },
  { valor: 'reembolso', texto: 'Política de reembolso o términos' },
  { valor: 'reclamo', texto: 'Reclamo o carta documento' },
  { valor: 'otro', texto: 'Otro documento' },
];

export const tituloTipoArchivo = (t: TipoArchivo): string => TIPOS_ARCHIVO.find((x) => x.valor === t)?.texto ?? t;

/** Qué papeles pedir según el tipo de sociedad. */
export function papelesDe(tipo: string | undefined): string {
  if (tipo === 'LLC') return 'Articles of Organization, la carta del EIN y el Operating Agreement.';
  if (tipo === 'Corporation (Inc.)') return 'Certificate of Incorporation, la carta del EIN y los Bylaws.';
  if (tipo === 'SAC') return 'La escritura de constitución, la ficha de SUNARP y la ficha RUC.';
  if (tipo === 'SAS' || tipo === 'SRL' || tipo === 'SA') return 'El estatuto o contrato social, la inscripción y la constancia de CUIT.';
  return 'El acta o estatuto de constitución y la constancia fiscal.';
}

export const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Las secciones del formulario, en orden. */
export const SECCIONES = [
  { clave: 'empresa', titulo: 'Tu empresa' },
  { clave: 'prioridades', titulo: 'Tus prioridades' },
  { clave: 'equipo', titulo: 'Tu equipo' },
  { clave: 'ventas', titulo: 'Cómo vendés' },
  { clave: 'papeles', titulo: 'Lo que ya tenés' },
  { clave: 'contacto', titulo: 'Cómo te avisamos' },
] as const;

export type ClaveSeccion = (typeof SECCIONES)[number]['clave'];

/** Lo que falta para poder enviar. Lo mismo valida la base al enviar. */
export function faltantes(f: Pick<Ficha, 'respuestas' | 'tiene_sociedad' | 'prioridades'>): { seccion: ClaveSeccion; texto: string }[] {
  const r = f.respuestas;
  const lista: { seccion: ClaveSeccion; texto: string }[] = [];
  if ((r.empresa?.nombre_comercial ?? '').trim().length < 2) lista.push({ seccion: 'empresa', texto: 'El nombre de tu empresa.' });
  if (!f.tiene_sociedad) lista.push({ seccion: 'empresa', texto: 'Si ya tenés una sociedad constituida.' });
  const esperadas = areasParaOrdenar(f.tiene_sociedad);
  if (f.prioridades.length !== esperadas.length || !esperadas.every((a) => f.prioridades.includes(a))) lista.push({ seccion: 'prioridades', texto: 'El orden de todas las áreas.' });
  const mails = new Set<string>();
  for (const p of r.equipo ?? []) {
    const mail = p.email.trim().toLowerCase();
    if (p.nombre.trim().length < 2 || !EMAIL_VALIDO.test(mail) || !p.rol || (p.rol === 'otro' && (p.cargo ?? '').trim().length < 2) || mails.has(mail)) {
      lista.push({ seccion: 'equipo', texto: 'Completá nombre, mail y rol de cada persona del equipo, sin repetir mails.' });
      break;
    }
    mails.add(mail);
  }
  return lista;
}

/** Secciones con algo cargado, para la barra de avance. */
export function seccionesCompletas(f: Pick<Ficha, 'respuestas' | 'tiene_sociedad' | 'prioridades'>, archivos: number): Set<ClaveSeccion> {
  const r = f.respuestas;
  const hechas = new Set<ClaveSeccion>();
  const falta = new Set(faltantes(f).map((x) => x.seccion));
  if (!falta.has('empresa')) hechas.add('empresa');
  if (!falta.has('prioridades')) hechas.add('prioridades');
  if ((r.equipo ?? []).length > 0 && !falta.has('equipo')) hechas.add('equipo');
  if ((r.enlaces ?? []).some((e) => e.url.trim())) hechas.add('ventas');
  if (archivos > 0) hechas.add('papeles');
  if ((r.contacto?.telefono ?? '').trim()) hechas.add('contacto');
  return hechas;
}
