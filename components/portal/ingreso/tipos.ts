/**
 * Ficha de ingreso «Contanos tu negocio» (migración 0084). La completa el titular
 * al entrar al portal y la revisa FIRMA. Las respuestas van en fichas_ingreso.respuestas.
 */

export type Area = 'clientes' | 'equipo' | 'servicio' | 'marca' | 'sociedad';
export type TieneSociedad = 'si' | 'no' | 'tramite';
export type EstadoFicha = 'borrador' | 'enviada' | 'aprobada';
export type RolEquipo = 'csm' | 'closer' | 'setter' | 'otro';
export type TipoArchivo = 'sociedad' | 'contrato_clientes' | 'contrato_equipo' | 'reembolso' | 'reclamo' | 'material' | 'otro';
/** Lo que el cliente busca de su contrato de servicio (0085). */
export type Objetivo = 'reembolsos' | 'cobros' | 'venta' | 'documentado';
export type Extension = 'corto' | 'completo' | 'firma';
export type MomentoFirma = 'antes' | 'al_pagar' | 'recomendar';
export type Rango = 'ninguno' | '1_3' | '4_10' | 'mas_10' | 'no_se';

export interface PersonaEquipo {
  nombre: string;
  email: string;
  rol: RolEquipo | '';
  cargo?: string;
  contratacion?: string;
  /** WhatsApp, opcional. Al invitarla queda en equipo_miembros.telefono. */
  whatsapp?: string;
}

export interface Respuestas {
  empresa?: {
    nombre_comercial?: string;
    rubro?: string;
    /** Tipo de negocio (TIPOS_NEGOCIO). Las fichas del primer día pueden traer que_vende. */
    tipo_negocio?: string;
    tipo_negocio_otro?: string;
    que_vende?: string;
    que_vende_otro?: string;
    /** Sin sociedad o con la sociedad en trámite: el país donde vive el titular (código ISO). */
    pais?: string;
    monedas?: string[];
  };
  /** pais: dónde está constituida (código ISO). */
  sociedad?: { tipo?: string; razon_social?: string; numero_fiscal?: string; pais?: string };
  preocupacion?: string;
  /** Tu servicio (0085): con esto se arma el contrato con sus clientes. */
  servicio?: {
    que_vende?: string;
    incluye?: string;
    promesas?: string;
    no_incluye?: string;
    precios?: string;
    pasarelas?: string[];
    aceptacion?: string;
    ultimo_problema?: string;
    /** Reembolsos o contracargos del último año. */
    reembolsos?: Rango;
    /** Clientes que hoy deben cuotas. */
    morosos?: Rango;
  };
  /** Tu contrato (0085): lo que busca, en orden. */
  contrato?: { objetivos?: Objetivo[]; extension?: Extension; momento_firma?: MomentoFirma; imprescindible?: string };
  /** Reunión con su equipo de servicio (0085). La reserva en la agenda marcada en_ficha. */
  reunion?: { quiere?: 'si' | 'no'; con?: string; contacto?: string };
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
/** Material del servicio (0085): además, presentaciones, planillas, texto, audio y video. */
export const ACEPTA_MATERIAL = `${ACEPTA_ARCHIVOS},.ppt,.pptx,.xls,.xlsx,.txt,.mp3,.m4a,.wav,.ogg,.mp4,.mov,.webm`;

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

export const TIPOS_NEGOCIO: { valor: string; texto: string }[] = [
  { valor: 'infoproducto', texto: 'Infoproducto' },
  { valor: 'agencia', texto: 'Agencia' },
  { valor: 'consultoria', texto: 'Consultoría' },
  { valor: 'hibrido', texto: 'Híbrido' },
  { valor: 'growth', texto: 'Growth' },
  { valor: 'saas', texto: 'Software (SaaS)' },
  { valor: 'otro', texto: 'Otro' },
];

/** Lo que vendía con la pregunta del primer día, para leer esas fichas. */
const QUE_VENDE_VIEJO: Record<string, string> = { programa: 'Programa o curso', mentoria: 'Mentoría o consultoría', saas: 'Software (SaaS)', agencia: 'Agencia o servicios' };

export function textoTipoNegocio(e: Respuestas['empresa']): string {
  if (!e) return '';
  if (e.tipo_negocio) return e.tipo_negocio === 'otro' ? `Otro: ${e.tipo_negocio_otro ?? ''}`.trim() : (TIPOS_NEGOCIO.find((t) => t.valor === e.tipo_negocio)?.texto ?? e.tipo_negocio);
  if (e.que_vende) return e.que_vende === 'otro' ? (e.que_vende_otro ?? '') : (QUE_VENDE_VIEJO[e.que_vende] ?? e.que_vende);
  return '';
}

/** Códigos ISO 3166-1 alfa-2 de todos los países. El nombre lo pone el navegador, en español. */
const CODIGOS_PAISES =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');

/** Los países de los clientes de FIRMA, arriba de la lista. */
export const PAISES_PRIMEROS = ['AR', 'US', 'PE'];

let nombres: Intl.DisplayNames | null = null;
export function nombrePais(codigo: string | undefined): string {
  if (!codigo) return '';
  // Las fichas del primer día pueden traer «otro».
  if (codigo === 'otro') return 'Otro país';
  try {
    nombres ??= new Intl.DisplayNames(['es'], { type: 'region' });
    return nombres.of(codigo) ?? codigo;
  } catch {
    return codigo;
  }
}

/** Todos los países, ordenados por nombre en español. */
export const listaPaises = (): { valor: string; texto: string }[] =>
  CODIGOS_PAISES.map((c) => ({ valor: c, texto: nombrePais(c) })).sort((a, b) => a.texto.localeCompare(b.texto, 'es'));

export const MONEDAS_FICHA = ['USD', 'ARS', 'PEN', 'EUR', 'Cripto'];

export const TIPOS_SOCIEDAD = ['LLC', 'Corporation (Inc.)', 'SAS', 'SRL', 'SA', 'SAC', 'Otra'];

/** El mismo formato que acepta equipo_miembros.telefono (0082). */
export const WHATSAPP_VALIDO = /^\+?[0-9 ()-]{6,24}$/;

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
  { valor: 'material', texto: 'Material del servicio' },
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
  { clave: 'servicio', titulo: 'Tu servicio' },
  { clave: 'contrato', titulo: 'Tu contrato' },
  { clave: 'material', titulo: 'Material y reunión' },
  { clave: 'equipo', titulo: 'Tu equipo' },
  { clave: 'prioridades', titulo: 'Tus prioridades' },
  { clave: 'contacto', titulo: 'Cómo te avisamos' },
] as const;

export const OBJETIVOS: { clave: Objetivo; titulo: string; texto: string }[] = [
  { clave: 'reembolsos', titulo: 'Evitar reembolsos', texto: 'Garantía de proceso, plazos y condiciones claras para pedir la devolución.' },
  { clave: 'cobros', titulo: 'Asegurar los cobros', texto: 'Cuotas, morosos, contracargos y qué pasa si deja de pagar.' },
  { clave: 'venta', titulo: 'Que no frene la venta', texto: 'Que el cliente lo lea y lo firme rápido, sin asustarse.' },
  { clave: 'documentado', titulo: 'Tener todo documentado', texto: 'Que cada situación quede cubierta, aunque el documento sea más largo.' },
];
export const tituloObjetivo = (o: Objetivo): string => OBJETIVOS.find((x) => x.clave === o)?.titulo ?? o;

export const EXTENSIONES: { valor: Extension; texto: string }[] = [
  { valor: 'corto', texto: 'Corto y claro, de 2 a 4 páginas' },
  { valor: 'completo', texto: 'Completo y detallado' },
  { valor: 'firma', texto: 'Que lo decida FIRMA' },
];

export const MOMENTOS_FIRMA: { valor: MomentoFirma; texto: string }[] = [
  { valor: 'antes', texto: 'Antes de pagar' },
  { valor: 'al_pagar', texto: 'Apenas paga, en el onboarding' },
  { valor: 'recomendar', texto: 'No sé, recomendame' },
];

export const RANGOS: { valor: Rango; texto: string }[] = [
  { valor: 'ninguno', texto: 'Ninguno' },
  { valor: '1_3', texto: '1 a 3' },
  { valor: '4_10', texto: '4 a 10' },
  { valor: 'mas_10', texto: 'Más de 10' },
  { valor: 'no_se', texto: 'No sé' },
];

export const textoDe = <T extends string>(lista: { valor: T; texto: string }[], v: T | undefined): string => (v ? (lista.find((x) => x.valor === v)?.texto ?? v) : '');

export type ClaveSeccion = (typeof SECCIONES)[number]['clave'];

/** Lo que falta para poder enviar. Lo mismo valida la base al enviar. */
export function faltantes(f: Pick<Ficha, 'respuestas' | 'tiene_sociedad' | 'prioridades'>): { seccion: ClaveSeccion; texto: string }[] {
  const r = f.respuestas;
  const lista: { seccion: ClaveSeccion; texto: string }[] = [];
  if ((r.empresa?.nombre_comercial ?? '').trim().length < 2) lista.push({ seccion: 'empresa', texto: 'El nombre de tu empresa.' });
  if (!f.tiene_sociedad) lista.push({ seccion: 'empresa', texto: 'Si ya tenés una sociedad constituida.' });
  if ((r.servicio?.que_vende ?? '').trim().length < 2) lista.push({ seccion: 'servicio', texto: 'Qué vendés y a quién.' });
  if ((r.servicio?.incluye ?? '').trim().length < 2) lista.push({ seccion: 'servicio', texto: 'Qué incluye tu servicio.' });
  const esperadas = areasParaOrdenar(f.tiene_sociedad);
  if (f.prioridades.length !== esperadas.length || !esperadas.every((a) => f.prioridades.includes(a))) lista.push({ seccion: 'prioridades', texto: 'El orden de todas las áreas.' });
  const mails = new Set<string>();
  for (const p of r.equipo ?? []) {
    const mail = p.email.trim().toLowerCase();
    if (p.nombre.trim().length < 2 || !EMAIL_VALIDO.test(mail) || !p.rol || (p.rol === 'otro' && (p.cargo ?? '').trim().length < 2) || mails.has(mail)) {
      lista.push({ seccion: 'equipo', texto: 'Completá nombre, mail y rol de cada persona del equipo, sin repetir mails.' });
      break;
    }
    const wsp = (p.whatsapp ?? '').trim();
    if (wsp && !WHATSAPP_VALIDO.test(wsp)) {
      lista.push({ seccion: 'equipo', texto: 'Revisá el WhatsApp de cada persona: solo números, con el código de país.' });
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
  if (!falta.has('servicio')) hechas.add('servicio');
  const c = r.contrato ?? {};
  if ((c.objetivos ?? []).length === OBJETIVOS.length && c.extension && c.momento_firma) hechas.add('contrato');
  if ((r.enlaces ?? []).some((e) => e.url.trim()) || archivos > 0 || r.reunion?.quiere) hechas.add('material');
  if ((r.equipo ?? []).length > 0 && !falta.has('equipo')) hechas.add('equipo');
  if ((r.contacto?.telefono ?? '').trim()) hechas.add('contacto');
  return hechas;
}
