/**
 * Datos de prueba de la maqueta: una empresa inventada con 34 clientes, su equipo,
 * reuniones, cuotas y casos. Las fechas se arman desde hoy, así la captura siempre
 * se ve al día. Ningún dato es de un cliente real.
 */
type Fila = Record<string, unknown>;

const DIA = 86_400_000;
const hoy = new Date(new Date().toDateString()).getTime();
const iso = (t: number) => new Date(t).toISOString();
const dia = (t: number) => new Date(t).toISOString().slice(0, 10);
const sumarMeses = (t: number, n: number) => {
  const d = new Date(t);
  d.setMonth(d.getMonth() + n);
  return d.getTime();
};

export const ORG = 'org-demo';

export const PERFIL = {
  id: 'usuario-demo',
  email: 'paula@empresademo.com',
  nombre: 'Paula Demo',
  rol: 'titular' as const,
  organizacion_id: ORG,
  areas: [] as string[],
  activo: true,
  creado_en: iso(hoy - 200 * DIA),
  ultimo_ingreso: iso(hoy),
};

/** FIRMA mirando todos los clientes (?como=firma). */
export const PERFIL_FIRMA = {
  ...PERFIL,
  id: 'usuario-firma',
  email: 'equipo@firma.test',
  nombre: 'Equipo FIRMA',
  rol: 'admin' as const,
  organizacion_id: null,
};

const equipo = [
  { id: 'am-1', nombre: 'Martina Rossi', rol_comercial: 'account_manager' },
  { id: 'am-2', nombre: 'Tomás Ibarra', rol_comercial: 'account_manager' },
  { id: 'cl-1', nombre: 'Lucas Ferreyra', rol_comercial: 'closer' },
  { id: 'cl-2', nombre: 'Julieta Paz', rol_comercial: 'closer' },
  { id: 'se-1', nombre: 'Bruno Sosa', rol_comercial: 'setter' },
].map((m) => ({ ...m, organizacion_id: ORG, activo: true, email: null, usuario_id: null, cargo: null, creado_en: iso(hoy - 300 * DIA), chats_aviso_en: m.id === 'se-1' ? null : iso(hoy - 40 * DIA) }));

const servicios = [
  { clave: '3M', nombre: 'Programa 3 meses', duracion_meses: 3, monto: 1500 },
  { clave: '6M', nombre: 'Programa 6 meses', duracion_meses: 6, monto: 3000 },
  { clave: 'MENTORIA', nombre: 'Mentoría anual', duracion_meses: 12, monto: 6000 },
];

const NOMBRES = [
  'Valentina Castro', 'Martín Gómez', 'Lucía Fernández', 'Joaquín Morales', 'Sofía Ramírez', 'Diego Herrera', 'Camila Ortiz', 'Mateo Navarro',
  'Florencia Ruiz', 'Santiago Medina', 'Agustina Rojas', 'Nicolás Vega', 'Paula Sánchez', 'Federico Luna', 'Micaela Torres', 'Ignacio Díaz',
  'Rocío Álvarez', 'Facundo Molina', 'Julieta Romero', 'Tomás Acosta', 'Carolina Silva', 'Gonzalo Peralta', 'Victoria Suárez', 'Ezequiel Ríos',
  'Antonella Benítez', 'Leandro Cabrera', 'Milagros Sosa', 'Franco Giménez', 'Abril Herrera', 'Matías Paz', 'Delfina Castro', 'Emiliano Vera',
  'Catalina Muñoz', 'Lautaro Ponce',
];

const clientes: Fila[] = [];
const resumen: Fila[] = [];
const pagos: Fila[] = [];
const reuniones: Fila[] = [];
const casos: Fila[] = [];

NOMBRES.forEach((nombre, i) => {
  const id = `cli-${String(i + 1).padStart(2, '0')}`;
  const s = servicios[i % 5 === 4 ? 2 : i % 2 === 0 ? 0 : 1];
  const onboarding = hoy - (6 + i * 8) * DIA + 15 * 3600_000;
  const estado = i % 11 === 5 ? 'Baja' : i % 9 === 3 && i < 20 ? 'Pendiente' : i === 1 || i === 6 ? 'En firma' : 'Firmado';
  const cuotas = i % 3 === 0 ? 1 : s.duracion_meses >= 6 ? 3 : 2;
  const monto = s.monto;
  let cobrado = 0;
  let vencidas = 0;
  let proximo: string | null = null;
  let proximoMonto: number | null = null;
  let en30 = 0;
  for (let k = 0; k < cuotas; k++) {
    const vence = sumarMeses(onboarding, k);
    const valor = Math.round(monto / cuotas);
    const pasada = vence < hoy;
    const impaga = pasada && k > 0 && i % 5 === 2;
    const pagada = pasada && !impaga && estado !== 'Pendiente';
    if (pagada) cobrado += valor;
    if (impaga) vencidas++;
    if (!pagada && !pasada) {
      if (!proximo) {
        proximo = dia(vence);
        proximoMonto = valor;
      }
      if (vence - hoy < 30 * DIA) en30 += valor;
    }
    pagos.push({ id: `${id}-p${k}`, cliente_id: id, organizacion_id: ORG, monto: valor, vencimiento: dia(vence), estado: pagada ? 'pagado' : 'pendiente', fecha_pago: pagada ? dia(vence + (k ? 2 : 0) * DIA) : null, nota: null });
  }
  const am = i % 4 === 3 ? null : equipo[i % 2].id;
  const base = {
    id,
    organizacion_id: ORG,
    codigo: `ED-${String(i + 1).padStart(3, '0')}`,
    tipo: 'persona',
    nombre,
    dni: String(30_000_000 + i * 137_911),
    email: `${nombre.split(' ')[0].toLowerCase()}@ejemplo.com`,
    telefono: null,
    servicio: s.clave,
    monto_total: monto,
    moneda: 'USD',
    modalidad: cuotas === 1 ? 'PIF' : 'Cuotas',
    fecha_onboarding: iso(onboarding),
    estado_firma: estado,
    link_contrato_servicio: null,
    responsable: am ? null : i % 8 === 7 ? 'Martina' : null,
    responsable_id: am,
    closer_id: equipo[2 + (i % 2)].id,
    setter_id: i % 3 === 1 ? 'se-1' : null,
    notas: null,
    plan_pagos_original: null,
    revisar_pagos: i === 13,
    creado_en: iso(onboarding - 2 * DIA),
    actualizado_en: iso(hoy - (i % 6) * DIA),
  };
  clientes.push(base);
  resumen.push({
    ...base,
    cobrado,
    pendiente: monto - cobrado,
    proximo_vencimiento: proximo,
    cuotas_vencidas: vencidas,
    cuotas_pactadas: cuotas,
    proxima_cuota_monto: proximoMonto,
    por_cobrar_30_dias: en30,
  });

  // Reuniones: la de onboarding y un seguimiento por mes; la próxima queda agendada.
  if (estado !== 'Pendiente') {
    const fin = sumarMeses(onboarding, s.duracion_meses);
    for (let n = 0; n < 8; n++) {
      const cuando = onboarding + (n === 0 ? 1 : n * 30) * DIA - 4 * 3600_000;
      if (cuando > fin) break;
      const pasada = cuando < Date.now();
      if (!pasada && (estado === 'Baja' || n > 0 && cuando - Date.now() > 40 * DIA)) break;
      reuniones.push({
        id: `${id}-r${n}`,
        organizacion_id: ORG,
        cliente_id: id,
        prospecto: null,
        titulo: null,
        tipo: n === 0 ? 'onboarding' : 'seguimiento',
        inicio: iso(cuando),
        duracion_min: 45,
        miembro_id: am,
        agendada_por: null,
        estado: pasada ? (i % 7 === 4 && n === 1 ? 'no_asistio' : 'realizada') : 'agendada',
        resultado: null,
        enlace: null,
        interaccion_id: null,
        notas: null,
        creado_por: null,
        creado_en: iso(cuando - 7 * DIA),
        actualizado_en: iso(cuando),
      });
      if (!pasada) break;
    }
  }

  // Casos de conflicto en algunos clientes, abiertos o ya cerrados.
  if ([0, 6, 12, 19, 25].includes(i) && onboarding + 35 * DIA < hoy) {
    const abierto = onboarding + (i === 0 ? 49 : 35 + (i % 9) * 3) * DIA;
    const cerrado = i === 12 || i === 25 ? abierto + 12 * DIA : null;
    casos.push({
      id: `${id}-c`,
      organizacion_id: ORG,
      cliente_id: id,
      abierto_en: iso(abierto),
      cerrado_en: cerrado ? iso(cerrado) : null,
      etapa: cerrado ? 'cerrado' : i === 19 ? 'legales' : 'disconformidad',
      semaforo: cerrado ? 'verde' : i === 19 ? 'rojo' : 'ambar',
      causa: (['expectativa', 'demora', 'promesa', 'cobro', 'encaje'] as const)[i % 5],
      canal: 'WhatsApp',
      monto_reclamado: null,
      contracargo: false,
      contracargo_resultado: null,
      derivado_legales: i === 19,
      decision: null,
      monto_concedido: 0,
      responsable: null,
      notas: null,
      creado_por: null,
      creado_en: iso(abierto),
      actualizado_en: iso(cerrado ?? abierto),
    });
  }
});


/** Otras empresas inventadas, para el filtro por cliente de Documentos. */
const otrasEmpresas = [
  { id: 'org-norte', nombre: 'Estudio Norte', plan: 'eminent', logo_url: null, monedas: ['USD'] },
  { id: 'org-lumen', nombre: 'Tienda Lumen', plan: 'starter', logo_url: null, monedas: ['USD', 'PEN'] },
  { id: 'org-delta', nombre: 'Academia Delta', plan: 'eminent', logo_url: null, monedas: ['USD'] },
];

const documento = (id: string, organizacion_id: string | null, seccion: string, titulo: string, descripcion: string, dias: number, extra: Fila = {}): Fila => ({
  id,
  organizacion_id,
  seccion,
  titulo,
  descripcion,
  version: null,
  areas: [],
  archivo_ruta: `docs/${id}.docx`,
  archivo_nombre: `${id}.docx`,
  archivo_bytes: 38_000 + dias * 900,
  url: null,
  es_protocolo: false,
  modelo_contrato: null,
  equipo_miembro_id: null,
  contrato_vence_el: null,
  orden: 0,
  activo: true,
  creado_en: iso(hoy - (dias + 30) * DIA),
  actualizado_en: iso(hoy - dias * DIA),
  ...extra,
});

const documentos: Fila[] = [
  documento('base-servicios', null, 'servicio', 'Contrato de servicios (modelo base)', 'La base para los clientes que todavía no tienen un modelo propio.', 15),
  documento('base-terminos', null, 'otros', 'Términos y condiciones', 'Para la web y el checkout, con la política de reembolsos.', 22),
  documento('base-nda', null, 'equipo', 'Acuerdo de confidencialidad del equipo', 'Para cualquier persona que entra al equipo, antes de darle accesos.', 30),
  documento('demo-servicios', ORG, 'servicio', 'Contrato de servicios (modelo demo)', 'Modelo con las variables del CRM. Se genera desde la ficha de cada cliente.', 2, { version: '3' }),
  documento('demo-closer', ORG, 'equipo', 'Contrato de closer de Lucas Ferreyra', 'Comisión por cierre y objetivos mensuales.', 9, { equipo_miembro_id: 'cl-1', contrato_vence_el: dia(hoy + 20 * DIA) }),
  documento('norte-mentoria', 'org-norte', 'servicio', 'Contrato de mentoría grupal', 'Programa de 12 semanas con sesiones en vivo y comunidad.', 4),
  documento('norte-privacidad', 'org-norte', 'otros', 'Política de privacidad', 'Con el tratamiento de datos de la comunidad y los formularios.', 11),
  documento('lumen-servicios', 'org-lumen', 'servicio', 'Contrato de servicios con anexo de alcance', 'Para vender la tienda llave en mano, con entregables por etapa.', 1, { version: '2' }),
  documento('delta-setter', 'org-delta', 'equipo', 'Contrato de setter', 'Agenda, objetivos y pago por reunión calificada.', 6, { equipo_miembro_id: 'se-delta', contrato_vence_el: dia(hoy + 120 * DIA) }),
];

/* Atención por WhatsApp (0082): chats medidos y lo que devuelven sus funciones. */
const chats: Fila[] = [];
const chatsInteracciones: Fila[] = [];
const ESPERAS: Record<string, number[]> = { 'cl-1': [240, 600, 1500, 900], 'cl-2': [1800, 5400, 9000], 'am-1': [300, 420, 660, 180, 1200] };
Object.entries(ESPERAS).forEach(([miembro, base], j) => {
  for (let k = 0; k < 6 + j * 2; k++) {
    const id = `chat-${miembro}-${k}`;
    const desde = hoy - (k * 3 + j) * DIA - 5 * 3600_000;
    const esperas = base.map((e, i) => e + ((k * 7 + i * 13) % 5) * 120);
    const sin = (k + j) % 4 === 0 ? 1 : 0;
    chats.push({
      interaccion_id: id, organizacion_id: ORG, equipo_miembro_id: miembro, desde: iso(desde), hasta: iso(desde + (k % 3 + 1) * DIA),
      mensajes_equipo: 6 + k, mensajes_cliente: 5 + ((k * 3) % 7), turnos_cliente_en_horario: esperas.length + sin,
      en_meta: esperas.filter((e) => e <= 3600).length, esperas_seg: esperas, primera_respuesta_seg: esperas[0],
      sin_respuesta: sin, seguimientos: k % 3 === 1 ? 1 : 0, termina_en: sin ? 'cliente' : k % 2 ? 'equipo' : 'cliente',
    });
    chatsInteracciones.push({ id, organizacion_id: ORG, canal: 'whatsapp', titulo: `WhatsApp con ${NOMBRES[(k * 5 + j * 3) % NOMBRES.length]}`, cliente_id: null, ocurrida_en: iso(desde) });
  }
});
chats.sort((a, b) => String(b.desde).localeCompare(String(a.desde)));
const medianaDe = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b);
  return o.length ? Math.round((o[Math.floor((o.length - 1) / 2)] + o[Math.ceil((o.length - 1) / 2)]) / 2) : null;
};
/* Análisis de los chats con Claude (0083). ?como=firma muestra lo que ve FIRMA, con lo legal en revisión. */
const COMO_FIRMA = new URLSearchParams(window.location.search).get('como') === 'firma';
const CODIGOS_CHAT: [string, string, string, string, string, number][] = [
  ['AT1', 'atencion', 'falla', 'equipo', 'Trato descortés o cortante', 2],
  ['AT2', 'atencion', 'falla', 'equipo', 'No responde lo que preguntó el cliente', 2],
  ['AT3', 'atencion', 'falla', 'equipo', 'Información confusa o contradictoria', 1],
  ['AT4', 'atencion', 'falla', 'equipo', 'Posterga o deriva sin decir quién ni cuándo', 1],
  ['AF1', 'atencion', 'fortaleza', 'equipo', 'Resuelve lo que pidió el cliente', 1],
  ['AF2', 'atencion', 'fortaleza', 'equipo', 'Explica el próximo paso con un plazo', 1],
  ['AF3', 'atencion', 'fortaleza', 'equipo', 'Contiene una queja con empatía', 1],
  ['CO1', 'compromiso', 'falla', 'equipo', 'Prometió algo con plazo y no aparece cumplido', 2],
  ['CO2', 'compromiso', 'falla', 'cliente', 'El cliente reclama algo que se le prometió', 2],
  ['PR1', 'promesa', 'riesgo', 'equipo', 'Promete o garantiza un resultado', 3],
  ['PR3', 'promesa', 'riesgo', 'equipo', 'Afirma algo absoluto sobre el servicio', 2],
  ['CF1', 'conflicto', 'riesgo', 'cliente', 'Enojo o insatisfacción', 1],
  ['CF2', 'conflicto', 'riesgo', 'cliente', 'Pide reembolso, cancelar o la baja', 2],
];
const catalogoChat = new Map(CODIGOS_CHAT.map(([codigo, grupo, tipo, de, nombre, peso], orden) => [codigo, { version: 'chat-1.0', codigo, grupo, tipo, de, nombre, peso, orden }]));
type HallazgoMaqueta = [codigo: string, intensidad: number, cita: string, justificacion: string, dias: number, hora: string];
interface AnalisisMaqueta {
  id: string;
  estado: 'pendiente' | 'listo' | 'error';
  banda_atencion: string | null;
  estado_legal: string | null;
  banda_legal: string | null;
  reglas: string[];
  lectura: string;
  lectura_legal: string;
  pautas: string[];
  pautas_legales?: string[];
  hallazgos: HallazgoMaqueta[];
}
const cuandoMaqueta = (dias: number, hora: string) => {
  const d = new Date(hoy - dias * DIA);
  const dd = (n: number) => String(n).padStart(2, '0');
  return `${['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getDay()]} ${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} ${hora}`;
};
const BUENO: Omit<AnalisisMaqueta, 'id'> = {
  estado: 'listo', banda_atencion: 'buena', estado_legal: 'sin_alertas', banda_legal: null, reglas: [],
  lectura: 'El equipo resolvió lo que pidió el cliente y le explicó el próximo paso con día y hora.',
  lectura_legal: '', pautas: [],
  hallazgos: [
    ['AF1', 1, 'Listo, ya te cargué el acceso con tu mail nuevo', 'Resuelve el cambio de mail que pidió.', 6, '11:20'],
    ['AF2', 1, 'Mañana a las 10 te llega la invitación a la sesión', 'Dice qué va a pasar y cuándo.', 6, '11:21'],
  ],
};
const ANALISIS_CHATS: AnalisisMaqueta[] = [
  {
    id: 'an-0', estado: 'listo', banda_atencion: 'a_mejorar', estado_legal: 'en_revision', banda_legal: 'alto', reglas: ['A2', 'L2'],
    lectura: 'El equipo respondió la primera consulta y explicó cómo entrar a la plataforma. Prometió mandar el acceso a la clase grabada el martes y en el chat no aparece enviado: el cliente lo tuvo que pedir dos veces. Cuando se quejó, la respuesta postergó sin decir quién ni cuándo.',
    lectura_legal: 'Para cerrar la venta, el equipo aseguró que con el programa el cliente recuperaba la inversión en 60 días. Días después el cliente está molesto y pregunta cómo pedir la devolución: es el camino típico de un reclamo por publicidad engañosa.',
    pautas: [
      'Cuando prometas un envío, decí el día y la hora, y avisá cuando ya salió.',
      'Ante una queja, contestar en el día con quién se ocupa y cuándo.',
    ],
    pautas_legales: ['Contar qué incluye el programa en lugar de prometer cuánto tiempo tarda en recuperarse la inversión.'],
    hallazgos: [
      ['AF1', 1, 'Te paso el link de la plataforma: entrás con tu mail y la clave que te llegó', 'Resuelve la consulta de cómo entrar.', 9, '10:12'],
      ['AT4', 1, 'Lo veo y te aviso', 'Frente a un reclamo, posterga sin decir quién se ocupa ni cuándo.', 2, '18:40'],
      ['CO1', 2, 'El martes te mando el acceso a la clase grabada', 'El plazo pasó, el cliente lo reclamó dos veces y no aparece enviado.', 9, '10:15'],
      ['PR1', 2, 'Con el programa recuperás la inversión en 60 días, te lo garantizo', 'Garantiza un resultado económico con un plazo.', 12, '19:02'],
      ['CF1', 1, 'Estoy bastante decepcionado, no es lo que me dijeron', 'Expresa insatisfacción con lo que le prometieron.', 2, '18:31'],
      ['CF2', 1, '¿Cómo hago para pedir la devolución?', 'Pregunta cómo pedir el reembolso.', 1, '09:05'],
    ],
  },
  { id: 'an-1', ...BUENO },
  {
    id: 'an-2', estado: 'listo', banda_atencion: 'mala', estado_legal: 'aprobado', banda_legal: 'medio', reglas: ['A1'],
    lectura: 'La respuesta a la consulta por el precio fue cortante y le reprochó al cliente no haber leído la propuesta. Después no hubo seguimiento.',
    lectura_legal: 'El equipo afirmó que el programa le funciona a todos, una afirmación absoluta que se puede leer como promesa.',
    pautas: ['Contestar la consulta del precio con el número y el link a la propuesta, sin reprochar.'],
    pautas_legales: ['Describir lo que incluye el programa sin decir que le funciona a todos.'],
    hallazgos: [
      ['AT1', 2, 'Si hubieras leído la propuesta no me preguntarías esto', 'Le reprocha al cliente su pregunta.', 4, '15:47'],
      ['PR3', 1, 'Esto le funciona a todos, no falla', 'Afirma algo absoluto sobre el resultado.', 4, '15:49'],
      ['CF1', 1, 'Me parece un mal trato', 'Expresa insatisfacción con la respuesta.', 4, '16:10'],
    ],
  },
  { id: 'an-3', ...BUENO, estado: 'pendiente', banda_atencion: null, estado_legal: null },
  { id: 'an-4', ...BUENO, estado: 'error', banda_atencion: null, estado_legal: null },
];
for (let i = 6; i < 20; i++) ANALISIS_CHATS[i] = { id: `an-${i}`, ...BUENO, ...(i % 3 === 0 ? { banda_atencion: 'a_mejorar', reglas: ['A2'] } : {}) };
const conChat = (i: number) => (ANALISIS_CHATS[i] && chats[i] ? { a: ANALISIS_CHATS[i], chat: chats[i] } : null);
const puntosDe = (codigo: string, intensidad: number) => (catalogoChat.get(codigo)?.peso ?? 1) * intensidad;
function analisisLeer(id: string) {
  const i = ANALISIS_CHATS.findIndex((x) => x?.id === id);
  const par = conChat(i);
  if (!par) return null;
  const { a, chat } = par;
  const veLegal = COMO_FIRMA || a.estado_legal === 'aprobado';
  const delGrupo = (codigo: string) => catalogoChat.get(codigo)?.grupo ?? 'atencion';
  const visible = (codigo: string) => veLegal || ['atencion', 'compromiso'].includes(delGrupo(codigo));
  const codigos = a.hallazgos.filter(([c]) => visible(c)).map(([codigo, intensidad]) => {
    const k = catalogoChat.get(codigo)!;
    return { codigo, grupo: k.grupo, tipo: k.tipo, intensidad, peso: k.peso, puntos: puntosDe(codigo, intensidad), descartado: false };
  });
  return {
    id: a.id, interaccion_id: chat.interaccion_id, equipo_miembro_id: chat.equipo_miembro_id, es_staff: COMO_FIRMA,
    estado: a.estado, version: 'chat-1.0', estado_legal: a.estado_legal, ve_legal: veLegal, codigos,
    puntos_atencion: 4, banda_atencion: a.banda_atencion, puntos_legal: veLegal ? 9 : null, banda_legal: veLegal ? a.banda_legal : null,
    reglas: a.reglas.filter((r) => veLegal || r.startsWith('A')),
    detalle: {
      lectura: a.lectura,
      ...(veLegal ? { lectura_legal: a.lectura_legal, pautas_legales: a.pautas_legales ?? [] } : {}),
      pautas: a.pautas,
      hallazgos: a.hallazgos.filter(([c]) => visible(c)).map(([codigo, intensidad, cita, justificacion, dias, hora]) => ({
        codigo, grupo: delGrupo(codigo), de: catalogoChat.get(codigo)?.de, intensidad, cita, justificacion, cuando: cuandoMaqueta(dias, hora),
      })),
      ...(COMO_FIRMA
        ? {
            descartes: [
              { fragmento: 'Ok, gracias', codigo_evaluado: 'AF3', motivo: 'No había una queja que contener.', origen: 'modelo' },
              { fragmento: 'te mando todo hoy sin falta', codigo_evaluado: 'CO1', motivo: 'La cita no aparece textual en lo que escribió el equipo. El sistema no la tomó.', origen: 'verificacion' },
            ],
            verificacion: { citas_verificadas: a.hallazgos.length, citas_rechazadas: 1 },
          }
        : {}),
    },
    detalle_vencido: false, correcciones: [], modelo: COMO_FIRMA ? 'claude-opus-5-5' : null, error: COMO_FIRMA && a.estado === 'error' ? 'La API no respondió a tiempo.' : null,
    motivo_legal: null, creado_en: chat.hasta, analizado_en: chat.hasta, revisado_en: null, titulo: null, ocurrida_en: chat.desde,
  };
}

/** Lo que devuelven las funciones de la base en la maqueta (supabase.rpc). Una función recibe los argumentos. */
export const RPC: Record<string, unknown> = {
  chat_registrar: { interaccion_id: 'chat-nuevo', mensajes: 4, omitidos: 0, cliente_id: 'cli-01' },
  chat_ajustes_de: { zona: 'America/Argentina/Buenos_Aires', hora_desde: 9, hora_hasta: 19, dias: [1, 2, 3, 4, 5], meta_respuesta_min: 60, sin_respuesta_horas: 24, seguimiento_horas: 48 },
  chat_resumen: Object.keys(ESPERAS).map((m) => {
    const cs = chats.filter((c) => c.equipo_miembro_id === m);
    const es = cs.flatMap((c) => c.esperas_seg as number[]).sort((a, b) => a - b);
    const suma = (k: string) => cs.reduce((t, c) => t + (c[k] as number), 0);
    return {
      equipo_miembro_id: m, chats: cs.length, clientes: cs.length, mensajes_equipo: suma('mensajes_equipo'), mensajes_cliente: suma('mensajes_cliente'),
      audios_equipo: 0, turnos_cliente: suma('turnos_cliente_en_horario'), turnos_en_horario: suma('turnos_cliente_en_horario'), respondidos: es.length,
      en_meta: suma('en_meta'), sin_respuesta: suma('sin_respuesta'), respondidos_tarde: 0, seguimientos: suma('seguimientos'), iniciados_por_equipo: 2,
      mediana_seg: medianaDe(es), p90_seg: es[Math.floor(es.length * 0.9)] ?? null,
    };
  }),
  tiene_funcionalidad: ({ clave }: { clave?: string }) => clave === 'analisis_chats',
  chat_analisis_listado: () =>
    ANALISIS_CHATS.flatMap((a, i) => {
      const par = conChat(i);
      if (!par) return [];
      const visibles = a.hallazgos.filter(([c]) => !['promesa', 'conflicto'].includes(catalogoChat.get(c)?.grupo ?? ''));
      return [{
        interaccion_id: par.chat.interaccion_id, analisis_id: a.id, estado: a.estado, banda_atencion: a.banda_atencion,
        fallas: visibles.filter(([c]) => catalogoChat.get(c)?.tipo === 'falla').length, fortalezas: visibles.filter(([c]) => catalogoChat.get(c)?.tipo === 'fortaleza').length,
        estado_legal: a.estado_legal, banda_legal: COMO_FIRMA || a.estado_legal === 'aprobado' ? a.banda_legal : null, analizado_en: par.chat.hasta,
      }];
    }),
  chat_analisis_pendientes: () =>
    COMO_FIRMA
      ? [
          { organizacion_id: ORG, nombre: 'Empresa Demo', pendientes: 1, primero: 'an-0' },
          { organizacion_id: 'org-norte', nombre: 'Estudio Norte', pendientes: 2, primero: 'an-2' },
        ]
      : [],
  chat_analisis_leer: ({ p_analisis }: { p_analisis?: string }) => analisisLeer(String(p_analisis)),
};

/** Fichas de ingreso (0084): Norte la envió y espera revisión, Delta ya está aprobada y la demo no la empezó. */
const fichaNorte: Fila = {
  organizacion_id: 'org-norte',
  estado: 'enviada',
  tiene_sociedad: 'si',
  prioridades: ['equipo', 'clientes', 'servicio', 'marca'],
  enviada_en: iso(hoy - 5 * 3600_000),
  nota_firma: null,
  plan_30_dias: null,
  revisada_en: null,
  actualizado_en: iso(hoy - 5 * 3600_000),
  respuestas: {
    empresa: { nombre_comercial: 'Estudio Norte', rubro: 'Marketing para médicos', tipo_negocio: 'consultoria', monedas: ['USD'] },
    sociedad: { tipo: 'LLC', razon_social: 'Estudio Norte LLC', numero_fiscal: '88-1234567', pais: 'US' },
    servicio: {
      que_vende: 'Programa Escala: mentoría de 12 semanas para médicos que quieren llenar la agenda con pacientes particulares. También vendemos Escala VIP, con dos llamadas 1 a 1 por mes, a USD 6.000.',
      incluye: 'Son 12 semanas. Una llamada grupal por semana los martes, acceso a la plataforma con los módulos grabados, la comunidad en Skool y soporte por WhatsApp de lunes a viernes de 9 a 18.\nAdemás, dos llamadas 1 a 1 con un coach: una al arrancar y otra en la semana 6 para revisar los números.',
      promesas: 'En la VSL decimos que en 90 días tenés 20 pacientes nuevos por mes o seguimos trabajando con vos sin costo.',
      precios: 'Escala: USD 3.000 en un pago o 3 cuotas de USD 1.100.\nEscala VIP: USD 6.000 en un pago.',
      pasarelas: ['Stripe', 'Transferencia', 'dLocal Go'],
      aceptacion: 'Marca una casilla en el checkout de Stripe que linkea a los términos.',
      reembolsos: '1_3',
      morosos: '4_10',
    },
    contrato: { objetivos: ['reembolsos', 'cobros'], extension: 'corto', momento_firma: 'al_pagar' },
    reunion: { quiere: 'si', con: 'Sofía Herrera · Account Manager', contacto: '+1 305 555 0102' },
    preocupacion: 'Un closer se fue la semana pasada y se llevó dos clientes. No tenía contrato firmado.',
    equipo: [
      { nombre: 'Sofía Herrera', email: 'sofia@estudionorte.test', rol: 'csm', contratacion: 'monotributo' },
      { nombre: 'Bruno Díaz', email: 'bruno@estudionorte.test', rol: 'closer', contratacion: 'sin_contrato' },
      { nombre: 'Lucía Paz', email: 'lucia@estudionorte.test', rol: 'otro', cargo: 'Editora de video' },
    ],
    enlaces: [{ url: 'https://estudionorte.test', nota: 'Landing' }, { url: 'https://estudionorte.test/checkout', nota: 'Página de pago' }],
    contacto: { nombre: 'Martina Norte', telefono: '+1 305 555 0101', horario: 'De 9 a 17, hora de Miami' },
  },
  equipo_invitado: [
    { email: 'sofia@estudionorte.test', estado: 'invitado' },
    { email: 'bruno@estudionorte.test', estado: 'invitado' },
    { email: 'lucia@estudionorte.test', estado: 'ya_tiene_cuenta', detalle: 'Tiene cuenta en otra empresa. FIRMA la suma a mano.' },
  ],
};
const fichasIngreso: Fila[] = [
  fichaNorte,
  // La ficha de Empresa Demo, a medio completar, para ver el formulario con respuestas (?pantalla=ingreso&paso=2).
  { ...fichaNorte, organizacion_id: ORG, estado: 'borrador', enviada_en: null, equipo_invitado: [], respuestas: { ...(fichaNorte.respuestas as object), empresa: { nombre_comercial: 'Empresa Demo', rubro: 'Marketing para médicos', tipo_negocio: 'infoproducto', monedas: ['USD'] } } },
  {
    ...fichaNorte,
    organizacion_id: 'org-delta',
    estado: 'aprobada',
    tiene_sociedad: 'no',
    prioridades: ['clientes', 'sociedad', 'equipo', 'servicio', 'marca'],
    plan_30_dias: 'Semana 1: contrato de servicios nuevo con política de reembolso clara.\nSemana 2: constitución de la SAS.\nSemanas 3 y 4: contratos con el equipo comercial.',
    revisada_en: iso(hoy - DIA),
    respuestas: { empresa: { nombre_comercial: 'Academia Delta' } },
    equipo_invitado: [],
  },
];

export const DATOS: Record<string, Fila[]> = {
  fichas_ingreso: fichasIngreso,
  agendas: [
    { id: 'ag-1', organizacion_id: null, titulo: 'Reunión con FIRMA', descripcion: 'Consultas legales por videollamada.', duracion_min: 30, url: 'https://calendar.notion.so/meet/demo', orden: 1, activa: true, en_ficha: false },
    { id: 'ag-2', organizacion_id: null, titulo: 'Relevamiento con tu equipo de servicio', descripcion: null, duracion_min: 30, url: 'https://calendar.notion.so/meet/demo-servicio', orden: 2, activa: true, en_ficha: true },
  ],
  ficha_ingreso_archivos: [
    { id: 'fa-1', organizacion_id: 'org-norte', tipo: 'sociedad', ruta: 'org-norte/articles.pdf', nombre: 'Articles of Organization.pdf', bytes: 412_000, creado_en: iso(hoy - 6 * 3600_000) },
    { id: 'fa-2', organizacion_id: 'org-norte', tipo: 'contrato_clientes', ruta: 'org-norte/contrato.docx', nombre: 'Contrato mentoría 2026.docx', bytes: 58_000, creado_en: iso(hoy - 6 * 3600_000) },
    { id: 'fa-3', organizacion_id: ORG, tipo: 'material', ruta: `${ORG}/temario.pdf`, nombre: 'Temario Escala 2026.pdf', bytes: 1_240_000, creado_en: iso(hoy - 3600_000) },
    { id: 'fa-4', organizacion_id: ORG, tipo: 'material', ruta: `${ORG}/guion.docx`, nombre: 'Guion llamada de venta.docx', bytes: 84_000, creado_en: iso(hoy - 3600_000) },
  ],
  interaccion_chat_metricas: chats,
  chat_analisis_codigos: [...catalogoChat.values()],
  interacciones: chatsInteracciones,
  organizaciones: [{ id: ORG, nombre: 'Empresa Demo', plan: 'eminent', logo_url: null, monedas: ['USD'] }, ...otrasEmpresas],
  avisos: [{ id: 'av-1', usuario_id: PERFIL.id, titulo: 'Firmaron un documento', cuerpo: 'Contrato de Valentina Castro', url: '/portal/firmas', leido_en: null, creado_en: iso(hoy - 2 * 3600_000) }],
  asuntos: [{ id: 'as-1', organizacion_id: ORG, estado: 'espera_cliente' }],
  firma_sobres: [
    { id: 'fs-1', organizacion_id: ORG, titulo: 'Contrato de servicios de Martín Gómez', estado: 'en_curso', crm_cliente_id: 'cli-02', creado_en: iso(hoy - DIA), vence_en: iso(hoy + 6 * DIA) },
    { id: 'fs-2', organizacion_id: ORG, titulo: 'Contrato de closer de Julieta Paz', estado: 'en_curso', crm_cliente_id: null, creado_en: iso(hoy - 3 * DIA), vence_en: iso(hoy + 2 * DIA) },
    { id: 'fs-3', organizacion_id: 'org-norte', titulo: 'Contrato de mentoría de Rocío Álvarez', estado: 'completado', crm_cliente_id: null, creado_en: iso(hoy - 8 * DIA), vence_en: iso(hoy + 7 * DIA), completado_en: iso(hoy - 6 * DIA) },
    { id: 'fs-4', organizacion_id: ORG, titulo: 'Contrato de setter de Bruno Díaz', estado: 'en_curso', crm_cliente_id: null, creado_en: iso(hoy - 20 * DIA), vence_en: iso(hoy - 2 * DIA) },
    { id: 'fs-5', organizacion_id: 'org-norte', titulo: 'Contrato de servicios de Lucía Ferro', estado: 'anulado', crm_cliente_id: null, creado_en: iso(hoy - 5 * DIA), vence_en: iso(hoy + 10 * DIA) },
    { id: 'fs-7', organizacion_id: ORG, titulo: `Contrato de servicios de ${NOMBRES[6]}`, estado: 'en_curso', crm_cliente_id: 'cli-07', creado_en: iso(hoy - 2 * DIA), vence_en: iso(hoy + 5 * DIA) },
    { id: 'fs-6', organizacion_id: ORG, titulo: 'Acuerdo de confidencialidad de Tomás Ruiz', estado: 'rechazado', crm_cliente_id: null, creado_en: iso(hoy - 12 * DIA), vence_en: iso(hoy + 3 * DIA) },
  ],
  documentos,
  areas: [
    { clave: 'ventas', nombre: 'Ventas' },
    { clave: 'legales', nombre: 'Legales' },
    { clave: 'operaciones', nombre: 'Operaciones' },
  ],
  firma_firmantes: [
    { id: 'ff-1', sobre_id: 'fs-1', nombre: 'Martín Gómez', email: 'martin@correo.test', pedir_documento: true, estado: 'firmado', orden: 1 },
    { id: 'ff-2', sobre_id: 'fs-1', nombre: 'Paula Demo', email: 'paula@empresademo.com', pedir_documento: false, estado: 'pendiente', orden: 2 },
    { id: 'ff-8', sobre_id: 'fs-7', nombre: NOMBRES[6], email: 'cliente7@correo.test', pedir_documento: true, estado: 'visto', orden: 1 },
    { id: 'ff-9', sobre_id: 'fs-7', nombre: 'Empresa Demo', email: 'paula@empresademo.com', pedir_documento: false, estado: 'notificado', orden: 1 },
    { id: 'ff-3', sobre_id: 'fs-2', nombre: 'Julieta Paz', email: 'julieta@correo.test', estado: 'pendiente', orden: 1 },
    { id: 'ff-4', sobre_id: 'fs-3', nombre: 'Rocío Álvarez', email: 'rocio@correo.test', estado: 'firmado', orden: 1 },
    { id: 'ff-5', sobre_id: 'fs-4', nombre: 'Bruno Díaz', email: 'bruno@correo.test', estado: 'visto', orden: 1 },
    { id: 'ff-6', sobre_id: 'fs-5', nombre: 'Lucía Ferro', email: 'lucia@correo.test', estado: 'notificado', orden: 1 },
    { id: 'ff-7', sobre_id: 'fs-6', nombre: 'Tomás Ruiz', email: 'tomas@correo.test', estado: 'rechazado', orden: 1 },
  ],
  equipo_miembros: [...equipo, { id: 'se-delta', nombre: 'Carla Méndez', rol_comercial: 'setter', organizacion_id: 'org-delta', activo: true, email: null, usuario_id: null, cargo: null, creado_en: iso(hoy - 90 * DIA) }],
  crm_servicios: servicios.map((s, i) => ({ id: `sv-${i}`, organizacion_id: ORG, clave: s.clave, nombre: s.nombre, duracion_meses: s.duracion_meses, activo: true, moneda: 'USD' })),
  crm_clientes: clientes,
  // Contrato armado con el modelo, listo para editar (?contrato=borrador lo muestra con cambios sin publicar).
  crm_contratos_firma: [
    {
      cliente_id: 'cli-04',
      organizacion_id: ORG,
      estado: 'listo',
      pdf_paginas: 3,
      avisos: [],
      error: null,
      sobre_id: null,
      generado_en: iso(hoy - 3 * 3600_000),
      word_ruta: 'crm/cli-04/contrato.docx',
      ...(typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('contrato') === 'borrador'
        ? { borrador_ruta: 'crm/cli-04/contrato-borrador.docx', borrador_en: iso(hoy - 20 * 60_000) }
        : { borrador_ruta: null, borrador_en: null }),
      editado_en: null,
    },
  ],
  crm_clientes_resumen: resumen,
  crm_pagos: pagos,
  crm_reuniones: reuniones,
  crm_casos: casos,
};
