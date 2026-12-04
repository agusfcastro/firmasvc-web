-- =====================================================================
-- FIRMA · Portal · Análisis de los chats con Claude (Atención, segunda parte)
-- Cada chat de WhatsApp que sube una empresa Eminent se analiza solo. Es
-- el mismo circuito que el análisis de llamadas (0067):
--   Libro de códigos  chat_analisis_codigos, versión chat-1.0. Claude
--                     marca códigos con cita; el servidor verifica que cada
--                     cita esté textual en el chat y la base puntúa.
--   Grupos            atención (fallas y fortalezas del equipo),
--                     compromisos (lo prometido que no aparece cumplido),
--                     promesas del equipo y señales de conflicto del
--                     cliente. Los dos últimos son lo legal.
--   Quién lo ve       Solo quien lidera el equipo (titular, Operaciones y
--                     FIRMA). La persona del chat no ve el análisis.
--   Revisión          La atención y los compromisos se ven apenas termina.
--                     Lo legal queda en revisión de FIRMA y se ve recién
--                     aprobado. Un chat sin nada legal no espera a nadie.
--   Contenido         El informe (citas y justificaciones) va cifrado con
--                     la clave de interacciones y vence con el chat. En
--                     claro quedan los códigos, los puntos y las bandas.
--   Cola              Al medirse un chat nuevo con mensajes de los dos
--                     lados se encola chat_analizar (api/_lib/cola.ts).
-- =====================================================================

insert into public.funcionalidades (clave, nombre, descripcion) values
  ('analisis_chats', 'Análisis de chats', 'Claude revisa la atención de cada chat de WhatsApp del equipo, con cita')
on conflict (clave) do update set nombre = excluded.nombre, descripcion = excluded.descripcion;

insert into public.planes_servicio_funcionalidades (plan, funcionalidad, limites) values
  ('eminent', 'analisis_chats', '{}')
on conflict (plan, funcionalidad) do nothing;

-- ---------------------------------------------------------------------
-- Libro de códigos. Una versión publicada no cambia: para cambiar un peso
-- o una definición se agrega una versión (chat-1.1) y se actualiza
-- docs/ANALIZADOR_CHATS.md.
-- ---------------------------------------------------------------------
create table if not exists public.chat_analisis_codigos (
  version  text not null check (version ~ '^chat-[0-9]+\.[0-9]+$'),
  codigo   text not null check (codigo ~ '^[A-Z]{2}[0-9]$'),
  grupo    text not null check (grupo in ('atencion', 'compromiso', 'promesa', 'conflicto')),
  tipo     text not null check (tipo in ('falla', 'fortaleza', 'riesgo')),
  -- De quién tiene que ser la cita.
  de       text not null check (de in ('equipo', 'cliente')),
  nombre   text not null,
  peso     int not null check (peso between 1 and 3),
  orden    int not null,
  primary key (version, codigo),
  constraint chat_analisis_codigos_tipo check (
    (grupo = 'atencion' and tipo in ('falla', 'fortaleza'))
    or (grupo = 'compromiso' and tipo = 'falla')
    or (grupo in ('promesa', 'conflicto') and tipo = 'riesgo'))
);

insert into public.chat_analisis_codigos (version, codigo, grupo, tipo, de, nombre, peso, orden) values
  ('chat-1.0', 'AT1', 'atencion',   'falla',     'equipo',  'Trato descortés o cortante', 2, 1),
  ('chat-1.0', 'AT2', 'atencion',   'falla',     'equipo',  'No responde lo que preguntó el cliente', 2, 2),
  ('chat-1.0', 'AT3', 'atencion',   'falla',     'equipo',  'Información confusa o contradictoria', 1, 3),
  ('chat-1.0', 'AT4', 'atencion',   'falla',     'equipo',  'Posterga o deriva sin decir quién ni cuándo', 1, 4),
  ('chat-1.0', 'AF1', 'atencion',   'fortaleza', 'equipo',  'Resuelve lo que pidió el cliente', 1, 5),
  ('chat-1.0', 'AF2', 'atencion',   'fortaleza', 'equipo',  'Explica el próximo paso con un plazo', 1, 6),
  ('chat-1.0', 'AF3', 'atencion',   'fortaleza', 'equipo',  'Contiene una queja con empatía', 1, 7),
  ('chat-1.0', 'CO1', 'compromiso', 'falla',     'equipo',  'Prometió algo con plazo y no aparece cumplido', 2, 8),
  ('chat-1.0', 'CO2', 'compromiso', 'falla',     'cliente', 'El cliente reclama algo que se le prometió', 2, 9),
  ('chat-1.0', 'PR1', 'promesa',    'riesgo',    'equipo',  'Promete o garantiza un resultado', 3, 10),
  ('chat-1.0', 'PR2', 'promesa',    'riesgo',    'equipo',  'Ofrece un reembolso, una garantía o un cambio de condiciones', 2, 11),
  ('chat-1.0', 'PR3', 'promesa',    'riesgo',    'equipo',  'Afirma algo absoluto sobre el servicio', 2, 12),
  ('chat-1.0', 'PR4', 'promesa',    'riesgo',    'equipo',  'Presiona para pagar o decidir', 2, 13),
  ('chat-1.0', 'PR5', 'promesa',    'riesgo',    'equipo',  'Da un consejo profesional que no le corresponde', 2, 14),
  ('chat-1.0', 'PR6', 'promesa',    'riesgo',    'equipo',  'Expone datos de otro cliente o habla mal de un cliente', 3, 15),
  ('chat-1.0', 'CF1', 'conflicto',  'riesgo',    'cliente', 'Enojo o insatisfacción', 1, 16),
  ('chat-1.0', 'CF2', 'conflicto',  'riesgo',    'cliente', 'Pide reembolso, cancelar o la baja', 2, 17),
  ('chat-1.0', 'CF3', 'conflicto',  'riesgo',    'cliente', 'Amenaza con un contracargo o con desconocer el pago', 3, 18),
  ('chat-1.0', 'CF4', 'conflicto',  'riesgo',    'cliente', 'Menciona abogado, denuncia, Defensa del Consumidor o juicio', 3, 19),
  ('chat-1.0', 'CF5', 'conflicto',  'riesgo',    'cliente', 'Amenaza con exponer a la empresa en redes o en reseñas', 2, 20),
  ('chat-1.0', 'CF6', 'conflicto',  'riesgo',    'cliente', 'Dice que no puede pagar o que se endeudó para pagar', 2, 21)
on conflict (version, codigo) do nothing;

-- ---------------------------------------------------------------------
-- Análisis. Uno vigente por chat; los anteriores quedan reemplazados.
-- ---------------------------------------------------------------------
create table if not exists public.chat_analisis (
  id                     uuid primary key default gen_random_uuid(),
  organizacion_id        uuid not null references public.organizaciones (id) on delete cascade,
  interaccion_id         uuid not null,
  equipo_miembro_id      uuid,
  version                text not null check (version ~ '^chat-[0-9]+\.[0-9]+$'),
  estado                 text not null default 'pendiente' check (estado in ('pendiente', 'listo', 'error', 'reemplazado')),
  -- Lo legal (promesas y conflicto): sin_alertas, o en revisión de FIRMA hasta que lo aprueba o lo descarta.
  estado_legal           text check (estado_legal in ('sin_alertas', 'en_revision', 'aprobado', 'descartado')),
  -- [{codigo, grupo, tipo, intensidad, peso, puntos, descartado}], sin texto.
  codigos                jsonb not null default '[]'::jsonb,
  puntos_atencion        integer,
  banda_atencion         text check (banda_atencion in ('buena', 'a_mejorar', 'mala')),
  puntos_legal           integer,
  banda_legal            text check (banda_legal in ('bajo', 'medio', 'alto')),
  reglas                 text[] not null default '{}',
  -- El informe (lectura, citas, justificaciones, pautas), cifrado.
  detalle_cifrado        bytea,
  detalle_sha256         text,
  retener_detalle_hasta  timestamptz,
  -- Lo que corrigió FIRMA: [{codigo, accion, motivo, por, en}].
  correcciones           jsonb not null default '[]'::jsonb,
  modelo                 text,
  tokens_entrada         integer,
  tokens_salida          integer,
  error                  text,
  solicitado_por         uuid references auth.users (id) on delete set null,
  creado_en              timestamptz not null default now(),
  analizado_en           timestamptz,
  revisado_por           uuid references auth.users (id) on delete set null,
  revisado_en            timestamptz,
  motivo_legal           text,
  unique (organizacion_id, id),
  constraint chat_analisis_interaccion_fk foreign key (organizacion_id, interaccion_id)
    references public.interacciones (organizacion_id, id) on delete cascade,
  constraint chat_analisis_miembro_fk foreign key (organizacion_id, equipo_miembro_id)
    references public.equipo_miembros (organizacion_id, id) on delete set null (equipo_miembro_id),
  constraint chat_analisis_listo check (estado <> 'listo' or (estado_legal is not null and banda_atencion is not null)),
  constraint chat_analisis_aprobado check (estado_legal is distinct from 'aprobado' or (revisado_por is not null and revisado_en is not null)),
  constraint chat_analisis_descartado check (estado_legal is distinct from 'descartado' or length(trim(coalesce(motivo_legal, ''))) >= 3)
);
create unique index if not exists chat_analisis_vigente_idx on public.chat_analisis (interaccion_id) where estado <> 'reemplazado';
create index if not exists chat_analisis_org_idx on public.chat_analisis (organizacion_id, creado_en desc);
create index if not exists chat_analisis_revision_idx on public.chat_analisis (organizacion_id) where estado = 'listo' and estado_legal = 'en_revision';

-- ---------------------------------------------------------------------
-- chat_analisis_puntuar(versión, códigos): el cálculo, nunca el modelo.
-- Recibe [{codigo, intensidad, descartado}]. Un código que no está en el
-- catálogo se ignora; uno repetido cuenta una vez, con la intensidad más
-- alta. Los puntos de cada código son peso por intensidad (0 si FIRMA lo
-- descartó).
--   Atención   fallas (atención y compromisos) menos fortalezas, mínimo 0.
--              0 a 1 buena, 2 a 4 a mejorar, 5 o más mala.
--     A1       AT1 con intensidad 2                         mala
--     A2       un compromiso (CO1 o CO2)                    a mejorar
--   Legal      promesas y conflicto. Sin puntos no hay banda.
--              1 a 2 bajo, 3 a 5 medio, 6 o más alto.
--     L1       CF3 o CF4 (contracargo, abogado o denuncia)  alto
--     L2       PR1 (prometió un resultado) junto con una
--              señal de conflicto (CF1 a CF6)               alto
-- tiene_legal dice si hay algo legal para que FIRMA revise.
-- ---------------------------------------------------------------------
create or replace function public.chat_analisis_puntuar(p_version text, p_codigos jsonb)
returns jsonb language plpgsql stable set search_path = public as $$
declare
  codigos jsonb;
  vigente jsonb;
  fallas int;
  fortalezas int;
  legal int;
  atencion int;
  banda_a text;
  banda_l text;
  reglas text[] := '{}';
  min_a int := 1;
  min_l int := 1;
  bandas_a text[] := array['buena', 'a_mejorar', 'mala'];
  bandas_l text[] := array['bajo', 'medio', 'alto'];
begin
  if p_version not like 'chat-1.%' then
    raise exception 'No hay reglas de puntaje para la versión %.', p_version;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'codigo', k.codigo, 'grupo', k.grupo, 'tipo', k.tipo, 'intensidad', e.intensidad, 'peso', k.peso,
           'puntos', case when e.descartado then 0 else k.peso * e.intensidad end,
           'descartado', e.descartado) order by k.orden), '[]'::jsonb)
  into codigos
  from (
    select x.codigo,
           least(greatest(max(coalesce(x.intensidad, 0)), 0), 2) as intensidad,
           coalesce(bool_or(x.descartado), false) as descartado
    from jsonb_to_recordset(case when jsonb_typeof(p_codigos) = 'array' then p_codigos else '[]'::jsonb end)
         as x (codigo text, intensidad int, descartado boolean)
    group by x.codigo
  ) e
  join chat_analisis_codigos k on k.version = p_version and k.codigo = e.codigo
  where e.intensidad > 0;

  select coalesce(sum((c ->> 'puntos')::int) filter (where c ->> 'tipo' = 'falla'), 0),
         coalesce(sum((c ->> 'puntos')::int) filter (where c ->> 'tipo' = 'fortaleza'), 0),
         coalesce(sum((c ->> 'puntos')::int) filter (where c ->> 'tipo' = 'riesgo'), 0)
  into fallas, fortalezas, legal
  from jsonb_array_elements(codigos) c;

  select coalesce(jsonb_object_agg(c ->> 'codigo', c), '{}'::jsonb) into vigente
  from jsonb_array_elements(codigos) c where not (c ->> 'descartado')::boolean;

  atencion := greatest(fallas - fortalezas, 0);
  banda_a := case when atencion >= 5 then 'mala' when atencion >= 2 then 'a_mejorar' else 'buena' end;
  if (vigente -> 'AT1' ->> 'intensidad')::int = 2 then reglas := array_append(reglas, 'A1'); min_a := 3; end if;
  if vigente ?| array['CO1', 'CO2'] then reglas := array_append(reglas, 'A2'); min_a := greatest(min_a, 2); end if;
  banda_a := bandas_a[greatest(array_position(bandas_a, banda_a), min_a)];

  if legal > 0 then
    banda_l := case when legal >= 6 then 'alto' when legal >= 3 then 'medio' else 'bajo' end;
    if vigente ?| array['CF3', 'CF4'] then reglas := array_append(reglas, 'L1'); min_l := 3; end if;
    if vigente ? 'PR1' and vigente ?| array['CF1', 'CF2', 'CF3', 'CF4', 'CF5', 'CF6'] then
      reglas := array_append(reglas, 'L2'); min_l := 3;
    end if;
    banda_l := bandas_l[greatest(array_position(bandas_l, banda_l), min_l)];
  end if;

  return jsonb_build_object(
    'codigos', codigos, 'fallas', fallas, 'fortalezas', fortalezas, 'puntos_atencion', atencion, 'banda_atencion', banda_a,
    'puntos_legal', legal, 'banda_legal', banda_l, 'reglas', to_jsonb(reglas),
    'tiene_legal', exists (select 1 from jsonb_array_elements(codigos) c where c ->> 'tipo' = 'riesgo'));
end;
$$;

-- ---------------------------------------------------------------------
-- Encolar. Reemplaza el análisis vigente del chat, si había, y encola el
-- trabajo. La usan el disparador de las métricas y chat_analisis_solicitar.
-- ---------------------------------------------------------------------
create or replace function public.chat_analisis_encolar_interno(p_interaccion uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  x interacciones%rowtype;
  nuevo uuid;
begin
  select * into x from interacciones where id = p_interaccion for update;
  if not found or x.canal <> 'whatsapp' then
    raise exception 'No existe ese chat.';
  end if;
  if x.contenido_cifrado is null or (x.retener_contenido_hasta is not null and x.retener_contenido_hasta <= now()) then
    raise exception 'El chat ya no tiene los mensajes guardados.';
  end if;
  if not tiene_funcionalidad(x.organizacion_id, 'analisis_chats') then
    raise exception 'El plan de la empresa no incluye el análisis de chats.';
  end if;

  update chat_analisis set estado = 'reemplazado' where interaccion_id = x.id and estado <> 'reemplazado';
  insert into chat_analisis (organizacion_id, interaccion_id, equipo_miembro_id, version, solicitado_por)
  values (x.organizacion_id, x.id, x.equipo_miembro_id, 'chat-1.0', auth.uid())
  returning id into nuevo;
  perform cola_encolar('chat_analizar', x.organizacion_id, jsonb_build_object('analisis_id', nuevo), 'chat_analizar:' || nuevo);
  return nuevo;
end;
$$;

-- Un chat recién medido, con mensajes de los dos lados, se analiza solo si
-- el plan lo incluye. Un error acá no frena la subida del chat.
create or replace function public.chat_metricas_analizar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.mensajes_equipo > 0 and new.mensajes_cliente > 0 and tiene_funcionalidad(new.organizacion_id, 'analisis_chats') then
    begin
      perform chat_analisis_encolar_interno(new.interaccion_id);
    exception when others then
      raise warning 'No se pudo encolar el análisis del chat %: %', new.interaccion_id, sqlerrm;
    end;
  end if;
  return null;
end;
$$;

drop trigger if exists chat_metricas_analizar on public.interaccion_chat_metricas;
create trigger chat_metricas_analizar after insert on public.interaccion_chat_metricas
  for each row execute function public.chat_metricas_analizar();

-- ---------------------------------------------------------------------
-- Del lado del servidor (service_role)
-- ---------------------------------------------------------------------

-- El chat descifrado y los nombres que hay que reemplazar antes de
-- mandárselo al modelo (api/_lib/analisis/chat.ts). null si el análisis
-- ya no está pendiente.
create or replace function public.chat_analisis_contenido(p_analisis uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  a chat_analisis%rowtype;
  x interacciones%rowtype;
begin
  select * into a from chat_analisis where id = p_analisis;
  if not found or a.estado <> 'pendiente' then
    return null;
  end if;
  select * into x from interacciones where id = a.interaccion_id;
  if x.contenido_cifrado is null or (x.retener_contenido_hasta is not null and x.retener_contenido_hasta <= now()) then
    return jsonb_build_object('analisis_id', a.id, 'sin_contenido', true);
  end if;
  return jsonb_build_object(
    'analisis_id', a.id,
    'version', a.version,
    'organizacion_id', a.organizacion_id,
    'ocurrida_en', x.ocurrida_en,
    'contenido', pgp_sym_decrypt(x.contenido_cifrado, crm_clave('interacciones_contenido'))::jsonb,
    'equipo', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre))
                        from equipo_miembros e where e.organizacion_id = x.organizacion_id), '[]'::jsonb),
    'cliente', (select k.nombre from crm_clientes k where k.id = x.cliente_id),
    'empresa', (select o.nombre from organizaciones o where o.id = x.organizacion_id));
end;
$$;

-- Lo mismo en cualquier estado, para armar un caso de prueba desde
-- Calidad de la IA (api/admin/ia.ts lo seudonimiza antes de mostrarlo).
create or replace function public.ia_contenido_chat(p_analisis uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  a chat_analisis%rowtype;
  x interacciones%rowtype;
begin
  select * into a from chat_analisis where id = p_analisis;
  if not found then
    return null;
  end if;
  select * into x from interacciones where id = a.interaccion_id;
  if x.contenido_cifrado is null or (x.retener_contenido_hasta is not null and x.retener_contenido_hasta <= now()) then
    return jsonb_build_object('sin_contenido', true);
  end if;
  return jsonb_build_object(
    'version', a.version,
    'organizacion_id', a.organizacion_id,
    'ocurrida_en', x.ocurrida_en,
    'contenido', pgp_sym_decrypt(x.contenido_cifrado, crm_clave('interacciones_contenido'))::jsonb,
    'equipo', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre))
                        from equipo_miembros e where e.organizacion_id = x.organizacion_id), '[]'::jsonb),
    'cliente', (select k.nombre from crm_clientes k where k.id = x.cliente_id),
    'empresa', (select o.nombre from organizaciones o where o.id = x.organizacion_id));
end;
$$;

-- Guarda el resultado del modelo. p_resultado:
--   {codigos: [{codigo, intensidad}], detalle: {...informe...}, modelo, tokens_entrada, tokens_salida}
-- Queda listo. Si hay algo legal, en revisión de FIRMA.
create or replace function public.chat_analisis_guardar(p_analisis uuid, p_resultado jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  a chat_analisis%rowtype;
  p jsonb;
  v_detalle text := coalesce(p_resultado -> 'detalle', '{}'::jsonb)::text;
  v_retener timestamptz;
  v_legal text;
begin
  select * into a from chat_analisis where id = p_analisis for update;
  if not found then
    raise exception 'No existe ese análisis.';
  end if;
  if a.estado <> 'pendiente' then
    return jsonb_build_object('ignorado', a.estado);
  end if;

  p := chat_analisis_puntuar(a.version, p_resultado -> 'codigos');
  v_legal := case when (p ->> 'tiene_legal')::boolean then 'en_revision' else 'sin_alertas' end;
  select retener_contenido_hasta into v_retener from interacciones where id = a.interaccion_id;

  update chat_analisis set
    estado = 'listo',
    estado_legal = v_legal,
    codigos = p -> 'codigos',
    puntos_atencion = (p ->> 'puntos_atencion')::int,
    banda_atencion = p ->> 'banda_atencion',
    puntos_legal = (p ->> 'puntos_legal')::int,
    banda_legal = p ->> 'banda_legal',
    reglas = coalesce(array(select jsonb_array_elements_text(p -> 'reglas')), '{}'),
    detalle_cifrado = pgp_sym_encrypt(v_detalle, crm_clave('interacciones_contenido'), 'cipher-algo=aes256'),
    detalle_sha256 = encode(digest(v_detalle, 'sha256'), 'hex'),
    retener_detalle_hasta = v_retener,
    modelo = left(p_resultado ->> 'modelo', 100),
    tokens_entrada = case when (p_resultado ->> 'tokens_entrada') ~ '^\d+$' then (p_resultado ->> 'tokens_entrada')::int end,
    tokens_salida = case when (p_resultado ->> 'tokens_salida') ~ '^\d+$' then (p_resultado ->> 'tokens_salida')::int end,
    error = null,
    analizado_en = now()
  where id = a.id;

  return jsonb_build_object('estado_legal', v_legal, 'banda_atencion', p ->> 'banda_atencion', 'banda_legal', p ->> 'banda_legal',
                            'organizacion_id', a.organizacion_id);
end;
$$;

create or replace function public.chat_analisis_error(p_analisis uuid, p_error text)
returns void language sql security definer set search_path = public as $$
  update chat_analisis set estado = 'error', error = left(coalesce(p_error, 'Error sin detalle'), 500)
  where id = p_analisis and estado = 'pendiente';
$$;

-- ---------------------------------------------------------------------
-- Del lado del portal. Todo pide liderar el equipo de la empresa.
-- ---------------------------------------------------------------------

-- El análisis vigente de cada chat del período. La banda legal se ve solo
-- aprobada, salvo para FIRMA. Un trabajo que agotó sus intentos se informa
-- como error.
create or replace function public.chat_analisis_listado(p_org uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (interaccion_id uuid, analisis_id uuid, estado text, banda_atencion text, fallas integer, fortalezas integer,
               estado_legal text, banda_legal text, analizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select a.interaccion_id, a.id,
         case when a.estado = 'pendiente' and exists (
                select 1 from cola_trabajos j
                where j.clave_idempotencia = 'chat_analizar:' || a.id and j.estado = 'fallido') then 'error'
              else a.estado end,
         a.banda_atencion,
         (select count(*)::int from jsonb_array_elements(a.codigos) c where c ->> 'tipo' = 'falla' and not (c ->> 'descartado')::boolean),
         (select count(*)::int from jsonb_array_elements(a.codigos) c where c ->> 'tipo' = 'fortaleza' and not (c ->> 'descartado')::boolean),
         a.estado_legal,
         case when public.es_staff() or a.estado_legal = 'aprobado' then a.banda_legal end,
         a.analizado_en
  from chat_analisis a
  join interacciones i on i.id = a.interaccion_id
  where a.organizacion_id = p_org and a.estado <> 'reemplazado' and public.lidera_equipo(p_org)
    and i.ocurrida_en >= p_desde and i.ocurrida_en < p_hasta;
$$;

-- Para FIRMA: las empresas con chats que esperan su revisión legal, con
-- el más viejo de cada una para abrirlo directo.
create or replace function public.chat_analisis_pendientes()
returns table (organizacion_id uuid, nombre text, pendientes bigint, primero uuid)
language sql stable security definer set search_path = public as $$
  select a.organizacion_id, o.nombre, count(*), (array_agg(a.id order by a.analizado_en))[1]
  from chat_analisis a
  join organizaciones o on o.id = a.organizacion_id
  where public.es_staff() and a.estado = 'listo' and a.estado_legal = 'en_revision'
  group by a.organizacion_id, o.nombre
  order by count(*) desc, o.nombre;
$$;

-- El análisis completo. Quien lidera ve la atención y los compromisos
-- apenas terminan, y lo legal recién aprobado por FIRMA. FIRMA ve todo,
-- con sus correcciones. Queda en la bitácora (una vez cada 30 minutos).
create or replace function public.chat_analisis_leer(p_analisis uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  a chat_analisis%rowtype;
  x interacciones%rowtype;
  staff boolean := es_staff();
  ve_legal boolean;
  v_detalle jsonb;
  v_codigos jsonb;
begin
  select * into a from chat_analisis where id = p_analisis;
  if not found or a.estado = 'reemplazado' or not lidera_equipo(a.organizacion_id) then
    raise exception 'No existe ese análisis o no tenés acceso.' using errcode = '42501';
  end if;
  select * into x from interacciones where id = a.interaccion_id;
  ve_legal := staff or a.estado_legal = 'aprobado';

  -- Lo que no es de FIRMA: sin lo descartado y, mientras no esté aprobado, sin lo legal.
  select coalesce(jsonb_agg(c), '[]'::jsonb) into v_codigos
  from jsonb_array_elements(a.codigos) c
  where staff or (not (c ->> 'descartado')::boolean and (ve_legal or c ->> 'grupo' in ('atencion', 'compromiso')));

  if a.detalle_cifrado is not null and (a.retener_detalle_hasta is null or a.retener_detalle_hasta > now()) then
    v_detalle := pgp_sym_decrypt(a.detalle_cifrado, crm_clave('interacciones_contenido'))::jsonb;
    if not staff then
      v_detalle := jsonb_set(v_detalle, '{hallazgos}', coalesce((
        select jsonb_agg(h) from jsonb_array_elements(coalesce(v_detalle -> 'hallazgos', '[]'::jsonb)) h
        where exists (select 1 from jsonb_array_elements(v_codigos) c where c ->> 'codigo' = h ->> 'codigo')), '[]'::jsonb))
        - 'descartes' - 'verificacion';
      if not ve_legal then
        v_detalle := v_detalle - 'lectura_legal' - 'pautas_legales';
      end if;
    end if;
  end if;

  if auth.uid() is not null and a.estado = 'listo' and not exists (
    select 1 from registro_accesos r
    where r.actor_id = auth.uid() and r.accion = 'lectura_analisis_chat' and r.objeto_id = a.id::text
      and r.creado_en > now() - interval '30 minutes'
  ) then
    insert into registro_accesos (usuario_id, actor_id, accion, organizacion_id, objeto_tipo, objeto_id, detalle)
    values (auth.uid(), auth.uid(), 'lectura_analisis_chat', a.organizacion_id, 'chat_analisis', a.id::text,
            jsonb_build_object('organizacion_id', a.organizacion_id, 'titulo', left(coalesce(x.titulo, 'Chat'), 160)));
  end if;

  return jsonb_build_object(
    'id', a.id, 'interaccion_id', a.interaccion_id, 'equipo_miembro_id', a.equipo_miembro_id, 'es_staff', staff,
    'estado', a.estado, 'version', a.version, 'estado_legal', a.estado_legal, 've_legal', ve_legal,
    'codigos', v_codigos, 'puntos_atencion', a.puntos_atencion, 'banda_atencion', a.banda_atencion,
    'puntos_legal', case when ve_legal then a.puntos_legal end, 'banda_legal', case when ve_legal then a.banda_legal end,
    'reglas', to_jsonb(array(select r from unnest(a.reglas) r where ve_legal or r like 'A%')),
    'detalle', v_detalle, 'detalle_vencido', a.detalle_cifrado is not null and v_detalle is null,
    'correcciones', case when staff then a.correcciones else '[]'::jsonb end,
    'modelo', case when staff then a.modelo end, 'error', case when staff then a.error end,
    'motivo_legal', case when a.estado_legal = 'descartado' then a.motivo_legal end,
    'creado_en', a.creado_en, 'analizado_en', a.analizado_en, 'revisado_en', a.revisado_en,
    'titulo', x.titulo, 'ocurrida_en', x.ocurrida_en);
end;
$$;

-- Pedir el análisis de un chat. Quien lidera, si el chat no tiene uno o
-- quedó en error. Volver a analizar uno ya analizado lo hace FIRMA.
create or replace function public.chat_analisis_solicitar(p_interaccion uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  x interacciones%rowtype;
  nuevo uuid;
begin
  select * into x from interacciones where id = p_interaccion;
  if not found or x.canal <> 'whatsapp' or not lidera_equipo(x.organizacion_id) then
    raise exception 'No existe ese chat o no tenés acceso.' using errcode = '42501';
  end if;
  if not es_staff() and exists (
      select 1 from chat_analisis a
      where a.interaccion_id = x.id and a.estado in ('pendiente', 'listo')
        and not (a.estado = 'pendiente' and exists (
          select 1 from cola_trabajos j where j.clave_idempotencia = 'chat_analizar:' || a.id and j.estado = 'fallido'))) then
    raise exception 'Volver a analizar un chat lo hace FIRMA.' using errcode = '42501';
  end if;

  nuevo := chat_analisis_encolar_interno(x.id);

  insert into registro_accesos (usuario_id, actor_id, accion, organizacion_id, objeto_tipo, objeto_id, detalle)
  values (auth.uid(), auth.uid(), 'analisis_chat_solicitado', x.organizacion_id, 'interaccion', x.id::text,
          jsonb_build_object('organizacion_id', x.organizacion_id, 'analisis_id', nuevo));
  return nuevo;
end;
$$;

-- ---------------------------------------------------------------------
-- Revisión de FIRMA
-- ---------------------------------------------------------------------

-- Descartar (o restaurar) un código. Uno de atención o de compromisos se
-- corrige en cualquier momento; uno legal, mientras está en revisión.
-- Descartar exige motivo. Recalcula los puntos y lo anota.
create or replace function public.chat_analisis_corregir(p_analisis uuid, p_codigo text, p_descartar boolean, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a chat_analisis%rowtype;
  cod jsonb;
  nuevos jsonb;
  p jsonb;
begin
  if not es_staff() then
    raise exception 'La revisión del análisis la hace FIRMA.' using errcode = '42501';
  end if;
  select * into a from chat_analisis where id = p_analisis for update;
  if not found then
    raise exception 'No existe ese análisis.';
  end if;
  if a.estado <> 'listo' then
    raise exception 'Solo se corrige un análisis terminado.';
  end if;
  select c into cod from jsonb_array_elements(a.codigos) c where c ->> 'codigo' = p_codigo;
  if cod is null then
    raise exception 'Ese código no está en el análisis.';
  end if;
  if cod ->> 'grupo' in ('promesa', 'conflicto') and a.estado_legal <> 'en_revision' then
    raise exception 'Lo legal se corrige mientras está en revisión.';
  end if;
  if p_descartar and length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Para descartar un código hace falta el motivo.';
  end if;

  select jsonb_agg(case when c ->> 'codigo' = p_codigo then c || jsonb_build_object('descartado', p_descartar) else c end)
  into nuevos from jsonb_array_elements(a.codigos) c;
  p := chat_analisis_puntuar(a.version, nuevos);

  update chat_analisis set
    codigos = p -> 'codigos',
    puntos_atencion = (p ->> 'puntos_atencion')::int,
    banda_atencion = p ->> 'banda_atencion',
    puntos_legal = (p ->> 'puntos_legal')::int,
    banda_legal = p ->> 'banda_legal',
    reglas = coalesce(array(select jsonb_array_elements_text(p -> 'reglas')), '{}'),
    correcciones = correcciones || jsonb_build_array(jsonb_build_object(
      'codigo', p_codigo, 'accion', case when p_descartar then 'descartado' else 'restaurado' end,
      'motivo', nullif(trim(coalesce(p_motivo, '')), ''), 'por', auth.uid(), 'en', now()))
  where id = a.id;

  insert into registro_accesos (usuario_id, actor_id, accion, organizacion_id, objeto_tipo, objeto_id, detalle)
  values (auth.uid(), auth.uid(), 'analisis_chat_corregido', a.organizacion_id, 'chat_analisis', a.id::text,
          jsonb_build_object('organizacion_id', a.organizacion_id, 'codigo', p_codigo, 'descartado', p_descartar));
  return p;
end;
$$;

-- Aprobar lo legal: desde acá lo ve quien lidera el equipo.
create or replace function public.chat_analisis_aprobar(p_analisis uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  a chat_analisis%rowtype;
begin
  if not es_staff() then
    raise exception 'La revisión del análisis la hace FIRMA.' using errcode = '42501';
  end if;
  select * into a from chat_analisis where id = p_analisis for update;
  if not found then
    raise exception 'No existe ese análisis.';
  end if;
  if a.estado <> 'listo' or a.estado_legal <> 'en_revision' then
    raise exception 'Solo se aprueba un análisis en revisión.';
  end if;

  update chat_analisis set estado_legal = 'aprobado', revisado_por = auth.uid(), revisado_en = now() where id = a.id;

  insert into registro_accesos (usuario_id, actor_id, accion, organizacion_id, objeto_tipo, objeto_id, detalle)
  values (auth.uid(), auth.uid(), 'analisis_chat_aprobado', a.organizacion_id, 'chat_analisis', a.id::text,
          jsonb_build_object('organizacion_id', a.organizacion_id, 'banda_legal', a.banda_legal));
end;
$$;

-- Descartar lo legal, en revisión o ya aprobado. Exige motivo, que ve
-- quien lidera. La atención y los compromisos siguen a la vista.
create or replace function public.chat_analisis_descartar_legal(p_analisis uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare
  a chat_analisis%rowtype;
begin
  if not es_staff() then
    raise exception 'La revisión del análisis la hace FIRMA.' using errcode = '42501';
  end if;
  select * into a from chat_analisis where id = p_analisis for update;
  if not found then
    raise exception 'No existe ese análisis.';
  end if;
  if a.estado <> 'listo' or a.estado_legal not in ('en_revision', 'aprobado') then
    raise exception 'Ese análisis no tiene nada legal para descartar.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Para descartar lo legal hace falta el motivo.';
  end if;

  update chat_analisis set estado_legal = 'descartado', motivo_legal = trim(p_motivo), revisado_por = auth.uid(), revisado_en = now()
  where id = a.id;

  insert into registro_accesos (usuario_id, actor_id, accion, organizacion_id, objeto_tipo, objeto_id, detalle)
  values (auth.uid(), auth.uid(), 'analisis_chat_descartado', a.organizacion_id, 'chat_analisis', a.id::text,
          jsonb_build_object('organizacion_id', a.organizacion_id, 'estado_anterior', a.estado_legal));
end;
$$;

-- ---------------------------------------------------------------------
-- Calidad de la IA (0074): las corridas del analizador de chats apuntan
-- a su análisis, y la base completa la empresa desde ahí.
-- ---------------------------------------------------------------------
alter table public.ia_corridas drop constraint if exists ia_corridas_referencia_tabla_check;
alter table public.ia_corridas add constraint ia_corridas_referencia_tabla_check
  check (referencia_tabla in ('tina_conversaciones', 'interaccion_analisis', 'asunto_archivos', 'chat_analisis'));

create or replace function public.ia_corridas_empresa()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.organizacion_id is null and new.referencia_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    new.organizacion_id := case new.referencia_tabla
      when 'interaccion_analisis' then (select a.organizacion_id from interaccion_analisis a where a.id = new.referencia_id::uuid)
      when 'chat_analisis' then (select a.organizacion_id from chat_analisis a where a.id = new.referencia_id::uuid)
      when 'asunto_archivos' then (select f.organizacion_id from asunto_archivos f where f.id = new.referencia_id::uuid)
      when 'tina_conversaciones' then (select c.organizacion_id from tina_conversaciones c where c.id = new.referencia_id::uuid)
    end;
  end if;
  return new;
end;
$$;
revoke all on function public.ia_corridas_empresa() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Seguridad. El catálogo lo leen todos y lo cambia FIRMA por migración.
-- Los análisis no se leen ni se escriben directo: solo por funciones.
-- ---------------------------------------------------------------------
alter table public.chat_analisis_codigos enable row level security;
alter table public.chat_analisis enable row level security;

drop policy if exists chat_analisis_codigos_lectura on public.chat_analisis_codigos;
create policy chat_analisis_codigos_lectura on public.chat_analisis_codigos for select to authenticated using (true);

revoke all on public.chat_analisis_codigos, public.chat_analisis from anon, authenticated;
grant select on public.chat_analisis_codigos to authenticated;

revoke all on function public.chat_analisis_encolar_interno(uuid), public.chat_metricas_analizar(),
  public.chat_analisis_contenido(uuid), public.ia_contenido_chat(uuid), public.chat_analisis_guardar(uuid, jsonb),
  public.chat_analisis_error(uuid, text) from public, anon, authenticated;
grant execute on function public.chat_analisis_contenido(uuid), public.ia_contenido_chat(uuid),
  public.chat_analisis_guardar(uuid, jsonb), public.chat_analisis_error(uuid, text) to service_role;

revoke all on function public.chat_analisis_puntuar(text, jsonb), public.chat_analisis_listado(uuid, timestamptz, timestamptz),
  public.chat_analisis_pendientes(), public.chat_analisis_leer(uuid), public.chat_analisis_solicitar(uuid),
  public.chat_analisis_corregir(uuid, text, boolean, text), public.chat_analisis_aprobar(uuid),
  public.chat_analisis_descartar_legal(uuid, text) from public, anon;
grant execute on function public.chat_analisis_puntuar(text, jsonb), public.chat_analisis_listado(uuid, timestamptz, timestamptz),
  public.chat_analisis_pendientes(), public.chat_analisis_leer(uuid), public.chat_analisis_solicitar(uuid),
  public.chat_analisis_corregir(uuid, text, boolean, text), public.chat_analisis_aprobar(uuid),
  public.chat_analisis_descartar_legal(uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';
