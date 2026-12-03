-- =====================================================================
-- FIRMA · Portal · Atención por WhatsApp (medición de chats)
-- Mide cómo le escribe el equipo de cada empresa a sus clientes. Un chat
-- es una interacción más (canal whatsapp), igual que una llamada de Fathom,
-- y entra por el mismo camino: contenido cifrado, retenido 90 días, que
-- nadie lee desde el portal.
--   Fuentes  Hoy la exportación del chat («Exportar chat» de WhatsApp),
--            que se lee en el navegador y entra con chat_registrar().
--            Después, con el número conectado o con Go High Level, los
--            mensajes llegan solos (fuentes whatsapp_cloud y ghl) y se
--            miden con la misma chat_medir().
--   Medición La calcula la base, nunca un modelo (chat_medir). Por turnos:
--            mensajes seguidos de un mismo lado son un turno, salvo que
--            pase más del umbral de seguimiento entre uno y otro.
--              · espera: desde el primer mensaje de un turno del cliente
--                hasta el primer mensaje del equipo que le sigue;
--              · en meta: turnos del cliente que llegaron en el horario
--                de atención y se contestaron dentro de la meta;
--              · sin respuesta: turnos del cliente que nadie contestó y
--                ya pasaron más horas que el umbral;
--              · seguimiento: el equipo vuelve a escribir después de un
--                silencio largo del cliente.
--            No se mide a qué hora trabaja cada persona ni cuándo está
--            conectada: eso puede servir de prueba de una relación
--            laboral (mismo criterio que los reportes de la 0076). El
--            horario es el de atención de la empresa a sus clientes.
--   Aviso    Antes de subir chats de una persona, quien lidera marca que
--            se le avisó por escrito que sus chats con clientes se
--            revisan para medir la atención (equipo_miembros.chats_aviso_en).
--   Lectura  La de interacciones: titular, CSM y FIRMA todo; closer y
--            setter, lo suyo. Suben quien lidera y la propia persona.
--   Borrar   Un chat subido por error lo borran quien lidera y la propia
--            persona (chat_borrar). Se van el contenido y sus cifras.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Fuentes nuevas de interacciones
-- ---------------------------------------------------------------------
alter table public.interacciones drop constraint if exists interacciones_fuente_check;
alter table public.interacciones add constraint interacciones_fuente_check
  check (fuente in ('fathom', 'whatsapp_cloud', 'manual', 'whatsapp_export', 'ghl'));

-- ---------------------------------------------------------------------
-- Teléfono de cada persona del equipo (para cruzar los chats cuando
-- lleguen solos) y el aviso de que sus chats se miden.
-- ---------------------------------------------------------------------
alter table public.equipo_miembros add column if not exists telefono text
  check (telefono is null or telefono ~ '^\+?[0-9 ()-]{6,24}$');
alter table public.equipo_miembros add column if not exists chats_aviso_en timestamptz;
alter table public.equipo_miembros add column if not exists chats_aviso_por uuid references auth.users (id) on delete set null;

-- ---------------------------------------------------------------------
-- Ajustes de la medición por empresa. Sin fila, valen los de siempre.
-- ---------------------------------------------------------------------
create table if not exists public.chat_ajustes (
  organizacion_id      uuid primary key references public.organizaciones (id) on delete cascade,
  zona                 text not null default 'America/Argentina/Buenos_Aires'
                       check (zona in ('America/Argentina/Buenos_Aires', 'America/Lima', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Mexico_City', 'America/Bogota', 'Europe/Madrid')),
  hora_desde           int not null default 9 check (hora_desde between 0 and 23),
  hora_hasta           int not null default 19 check (hora_hasta between 1 and 24),
  dias                 int[] not null default '{1,2,3,4,5}' check (dias <@ '{1,2,3,4,5,6,7}' and cardinality(dias) between 1 and 7),
  meta_respuesta_min   int not null default 60 check (meta_respuesta_min between 1 and 1440),
  sin_respuesta_horas  int not null default 24 check (sin_respuesta_horas between 1 and 336),
  seguimiento_horas    int not null default 48 check (seguimiento_horas between 1 and 720),
  actualizado_por      uuid references auth.users (id) on delete set null,
  actualizado_en       timestamptz not null default now(),
  check (hora_hasta > hora_desde)
);

-- Los ajustes de una empresa, con los de siempre si no tiene.
create or replace function public.chat_ajustes_de(org uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('zona', zona, 'hora_desde', hora_desde, 'hora_hasta', hora_hasta, 'dias', to_jsonb(dias),
                               'meta_respuesta_min', meta_respuesta_min, 'sin_respuesta_horas', sin_respuesta_horas,
                               'seguimiento_horas', seguimiento_horas)
       from chat_ajustes where organizacion_id = org),
    jsonb_build_object('zona', 'America/Argentina/Buenos_Aires', 'hora_desde', 9, 'hora_hasta', 19, 'dias', '[1,2,3,4,5]'::jsonb,
                       'meta_respuesta_min', 60, 'sin_respuesta_horas', 24, 'seguimiento_horas', 48));
$$;

-- ---------------------------------------------------------------------
-- Métricas de cada chat. Una fila por interacción de WhatsApp.
-- esperas_seg guarda cada espera en horario, así el resumen de un período
-- calcula la mediana exacta y no un promedio de medianas.
-- ---------------------------------------------------------------------
create table if not exists public.interaccion_chat_metricas (
  interaccion_id             uuid primary key references public.interacciones (id) on delete cascade,
  organizacion_id            uuid not null references public.organizaciones (id) on delete cascade,
  equipo_miembro_id          uuid,
  -- HMAC del contacto (crm_indice), para importar un chat de nuevo sin repetir mensajes. Sin el nombre en claro.
  contacto_indice            text,
  desde                      timestamptz not null,
  hasta                      timestamptz not null,
  mensajes_equipo            int not null default 0,
  mensajes_cliente           int not null default 0,
  audios_equipo              int not null default 0,
  largo_medio_equipo         int,
  iniciado_por               text check (iniciado_por in ('equipo', 'cliente')),
  termina_en                 text check (termina_en in ('equipo', 'cliente')),
  turnos_cliente             int not null default 0,
  turnos_cliente_en_horario  int not null default 0,
  respondidos                int not null default 0,
  en_meta                    int not null default 0,
  esperas_seg                int[] not null default '{}',
  primera_respuesta_seg      int,
  sin_respuesta              int not null default 0,
  respondidos_tarde          int not null default 0,
  seguimientos               int not null default 0,
  ajustes                    jsonb not null,
  calculado_en               timestamptz not null default now(),
  constraint chat_metricas_miembro_fk foreign key (organizacion_id, equipo_miembro_id)
    references public.equipo_miembros (organizacion_id, id) on delete set null (equipo_miembro_id)
);
create index if not exists chat_metricas_org_idx on public.interaccion_chat_metricas (organizacion_id, desde desc);
create index if not exists chat_metricas_hilo_idx on public.interaccion_chat_metricas (organizacion_id, equipo_miembro_id, contacto_indice, hasta desc);

-- ---------------------------------------------------------------------
-- chat_medir(): calcula las métricas de un chat con su contenido.
-- Contenido: {mensajes: [{en, de: equipo|cliente, tipo, texto}], ...}.
-- ---------------------------------------------------------------------
create or replace function public.chat_medir(p_interaccion uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  x interacciones%rowtype;
  c jsonb;
  aj jsonb;
  zona text;
  h_desde int;
  h_hasta int;
  dias int[];
  meta interval;
  sin_resp interval;
  seguir interval;
  turnos jsonb;
  fila interaccion_chat_metricas%rowtype;
begin
  select * into x from interacciones where id = p_interaccion;
  if not found or x.canal <> 'whatsapp' then
    raise exception 'No existe ese chat.';
  end if;
  if x.contenido_cifrado is null then
    return jsonb_build_object('sin_contenido', true);
  end if;
  c := pgp_sym_decrypt(x.contenido_cifrado, crm_clave('interacciones_contenido'))::jsonb;
  aj := chat_ajustes_de(x.organizacion_id);
  zona := aj ->> 'zona';
  h_desde := (aj ->> 'hora_desde')::int;
  h_hasta := (aj ->> 'hora_hasta')::int;
  select array_agg(v::int) into dias from jsonb_array_elements_text(aj -> 'dias') v;
  meta := make_interval(mins => (aj ->> 'meta_respuesta_min')::int);
  sin_resp := make_interval(hours => (aj ->> 'sin_respuesta_horas')::int);
  seguir := make_interval(hours => (aj ->> 'seguimiento_horas')::int);

  -- Los turnos del chat, en orden: [{turno, de, inicio}].
  with m as (
    select (e ->> 'en')::timestamptz as en, e ->> 'de' as de, ord
      from jsonb_array_elements(coalesce(c -> 'mensajes', '[]'::jsonb)) with ordinality t(e, ord)
     where e ->> 'de' in ('equipo', 'cliente')
  ), m2 as (
    select *, case when lag(de) over w is distinct from de or en - lag(en) over w > seguir then 1 else 0 end as nuevo
      from m window w as (order by en, ord)
  ), m3 as (
    select *, sum(nuevo) over (order by en, ord rows unbounded preceding)::int as turno from m2
  )
  select coalesce(jsonb_agg(jsonb_build_object('turno', turno, 'de', de, 'inicio', inicio) order by turno), '[]'::jsonb) into turnos
    from (select turno, min(de) as de, min(en) as inicio from m3 group by turno) g;

  fila.interaccion_id := x.id;
  fila.organizacion_id := x.organizacion_id;
  fila.equipo_miembro_id := x.equipo_miembro_id;
  fila.contacto_indice := c ->> 'contacto_indice';
  fila.ajustes := aj;

  select min((e ->> 'en')::timestamptz), max((e ->> 'en')::timestamptz),
         count(*) filter (where e ->> 'de' = 'equipo'), count(*) filter (where e ->> 'de' = 'cliente'),
         count(*) filter (where e ->> 'de' = 'equipo' and e ->> 'tipo' = 'audio'),
         round(avg(length(coalesce(e ->> 'texto', ''))) filter (where e ->> 'de' = 'equipo' and coalesce(e ->> 'tipo', 'texto') = 'texto'))::int
    into fila.desde, fila.hasta, fila.mensajes_equipo, fila.mensajes_cliente, fila.audios_equipo, fila.largo_medio_equipo
    from jsonb_array_elements(coalesce(c -> 'mensajes', '[]'::jsonb)) e
   where e ->> 'de' in ('equipo', 'cliente');
  fila.desde := coalesce(fila.desde, x.ocurrida_en);
  fila.hasta := coalesce(fila.hasta, x.ocurrida_en);

  fila.iniciado_por := turnos -> 0 ->> 'de';
  fila.termina_en := turnos -> -1 ->> 'de';

  with k as (
    select * from jsonb_to_recordset(turnos) as r(turno int, de text, inicio timestamptz)
  ), t as (
    select k.turno, k.inicio,
           (select min(q.inicio) from k q where q.de = 'equipo' and q.turno > k.turno) as respuesta,
           extract(isodow from k.inicio at time zone zona)::int = any (dias)
             and extract(hour from k.inicio at time zone zona)::int >= h_desde
             and extract(hour from k.inicio at time zone zona)::int < h_hasta as en_horario
      from k where k.de = 'cliente'
  )
  select count(*)::int,
         count(*) filter (where en_horario)::int,
         count(respuesta)::int,
         count(*) filter (where en_horario and respuesta is not null and respuesta - inicio <= meta)::int,
         coalesce(array_agg(extract(epoch from respuesta - inicio)::int order by turno) filter (where en_horario and respuesta is not null), '{}'),
         (array_agg(extract(epoch from respuesta - inicio)::int order by turno) filter (where respuesta is not null))[1],
         count(*) filter (where respuesta is null and greatest(x.creado_en, fila.hasta) - inicio > sin_resp)::int,
         count(*) filter (where respuesta is not null and respuesta - inicio > sin_resp)::int
    into fila.turnos_cliente, fila.turnos_cliente_en_horario, fila.respondidos, fila.en_meta, fila.esperas_seg,
         fila.primera_respuesta_seg, fila.sin_respuesta, fila.respondidos_tarde
    from t;

  -- Seguimiento: un turno del equipo que sigue a otro del equipo (el cliente no contestó en el medio y pasó el umbral).
  select count(*)::int into fila.seguimientos from (
    select r.de, lag(r.de) over (order by r.turno) as antes from jsonb_to_recordset(turnos) as r(turno int, de text)
  ) s where de = 'equipo' and antes = 'equipo';

  fila.calculado_en := now();

  insert into interaccion_chat_metricas values (fila.*)
  on conflict (interaccion_id) do update set
    equipo_miembro_id = excluded.equipo_miembro_id, contacto_indice = excluded.contacto_indice,
    desde = excluded.desde, hasta = excluded.hasta, mensajes_equipo = excluded.mensajes_equipo,
    mensajes_cliente = excluded.mensajes_cliente, audios_equipo = excluded.audios_equipo,
    largo_medio_equipo = excluded.largo_medio_equipo, iniciado_por = excluded.iniciado_por, termina_en = excluded.termina_en,
    turnos_cliente = excluded.turnos_cliente, turnos_cliente_en_horario = excluded.turnos_cliente_en_horario,
    respondidos = excluded.respondidos, en_meta = excluded.en_meta, esperas_seg = excluded.esperas_seg,
    primera_respuesta_seg = excluded.primera_respuesta_seg, sin_respuesta = excluded.sin_respuesta,
    respondidos_tarde = excluded.respondidos_tarde, seguimientos = excluded.seguimientos,
    ajustes = excluded.ajustes, calculado_en = excluded.calculado_en;

  return jsonb_build_object('turnos_cliente', fila.turnos_cliente, 'respondidos', fila.respondidos, 'sin_respuesta', fila.sin_respuesta);
end;
$$;

-- ---------------------------------------------------------------------
-- chat_registrar(): sube un chat exportado (desde el portal) o recibido
-- (desde el servidor, más adelante). Devuelve {interaccion_id, mensajes}
-- o {duplicado} si no trae mensajes nuevos.
-- p_contenido: {contacto, zona, mensajes: [{en, de, miembro?, tipo, texto}]}
-- Si el mismo chat ya se subió, entran solo los mensajes que no caen
-- dentro de un tramo ya guardado (así, si se borra un tramo, al volver a
-- subir el chat sus mensajes vuelven a entrar).
-- ---------------------------------------------------------------------
create or replace function public.chat_registrar(
  p_org uuid, p_miembro uuid, p_cliente uuid, p_fuente text, p_contenido jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  m equipo_miembros%rowtype;
  contacto text := left(btrim(coalesce(p_contenido ->> 'contacto', '')), 120);
  indice text;
  mensajes jsonb;
  equipo uuid[];
  cliente uuid := p_cliente;
  v_desde timestamptz;
  v_hasta timestamptz;
  texto text;
  nueva uuid;
  servidor boolean := coalesce(auth.role(), '') = 'service_role';
  candidatos uuid[];
begin
  if p_fuente not in ('whatsapp_export', 'whatsapp_cloud', 'ghl') then
    raise exception 'Esa fuente de chats no existe.';
  end if;
  if not servidor and p_fuente <> 'whatsapp_export' then
    raise exception 'Desde el portal solo se suben chats exportados.' using errcode = '42501';
  end if;
  select * into m from equipo_miembros where id = p_miembro and organizacion_id = p_org;
  if not found then
    raise exception 'Esa persona no es del equipo de esta empresa.';
  end if;
  if not servidor and not (lidera_equipo(p_org) or coalesce(mi_integrante(p_org) = p_miembro, false)) then
    raise exception 'Solo quien lidera el equipo o la propia persona suben sus chats.' using errcode = '42501';
  end if;
  if m.chats_aviso_en is null then
    raise exception 'Antes de medir sus chats, avisale por escrito a % que se revisan para medir la atención y marcalo en su ficha.', m.nombre;
  end if;
  if contacto = '' then
    raise exception 'Falta con quién es el chat.';
  end if;
  if jsonb_typeof(p_contenido -> 'mensajes') is distinct from 'array'
     or jsonb_array_length(p_contenido -> 'mensajes') = 0 then
    raise exception 'El chat no trae mensajes.';
  end if;
  if jsonb_array_length(p_contenido -> 'mensajes') > 20000 or length(p_contenido::text) > 6000000 then
    raise exception 'El chat es demasiado largo. Exportá un período más corto.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_contenido -> 'mensajes') e
              where e ->> 'de' not in ('equipo', 'cliente')
                 or (e ->> 'en') is null
                 or length(coalesce(e ->> 'texto', '')) > 6000
                 or coalesce(e ->> 'tipo', 'texto') not in ('texto', 'audio', 'imagen', 'video', 'documento', 'otro')) then
    raise exception 'El chat tiene mensajes que no se pudieron leer.';
  end if;
  if p_cliente is not null and not exists (select 1 from crm_clientes k where k.id = p_cliente and k.organizacion_id = p_org) then
    raise exception 'Ese cliente no es de esta empresa.';
  end if;

  indice := crm_indice('chat', contacto);
  select coalesce(jsonb_agg(jsonb_build_object(
           'en', to_jsonb((e ->> 'en')::timestamptz), 'de', e ->> 'de',
           'miembro', case when e ->> 'de' = 'equipo' then coalesce(e ->> 'miembro', p_miembro::text) end,
           'tipo', coalesce(e ->> 'tipo', 'texto'), 'texto', coalesce(e ->> 'texto', ''))
           order by (e ->> 'en')::timestamptz, ord), '[]'::jsonb),
         min((e ->> 'en')::timestamptz), max((e ->> 'en')::timestamptz)
    into mensajes, v_desde, v_hasta
    from jsonb_array_elements(p_contenido -> 'mensajes') with ordinality t(e, ord)
   where not exists (select 1 from interaccion_chat_metricas k
                      where k.organizacion_id = p_org and k.equipo_miembro_id = p_miembro and k.contacto_indice = indice
                        and (e ->> 'en')::timestamptz between k.desde and k.hasta);

  if jsonb_array_length(mensajes) = 0 then
    return jsonb_build_object('duplicado', true);
  end if;
  if v_hasta > now() + interval '1 day' then
    raise exception 'El chat tiene mensajes con fecha futura. Revisá la zona horaria o el formato de fecha.';
  end if;

  -- El equipo del chat: la persona elegida y quien más aparezca, si es del mismo negocio.
  select coalesce(array_agg(distinct e.id), '{}') into equipo from equipo_miembros e
   where e.organizacion_id = p_org
     and (e.id = p_miembro or e.id::text in (select v ->> 'miembro' from jsonb_array_elements(mensajes) v where v ->> 'miembro' is not null));

  -- Sin cliente elegido, se busca uno solo por nombre o por teléfono.
  if cliente is null then
    select array_agg(k.id) into candidatos from crm_clientes k
     where k.organizacion_id = p_org
       and (crm_nombre_normalizado(k.nombre) = crm_nombre_normalizado(contacto)
            or (regexp_replace(contacto, '\D', '', 'g') ~ '^\d{8,15}$' and k.telefono_indice = crm_indice('telefono', contacto)));
    if cardinality(candidatos) = 1 then
      cliente := candidatos[1];
    end if;
  end if;

  texto := jsonb_build_object('formato', p_fuente, 'contacto', contacto, 'contacto_indice', indice,
                              'zona', p_contenido ->> 'zona', 'mensajes', mensajes)::text;

  insert into interacciones (organizacion_id, cliente_id, equipo_miembro_id, canal, fuente, externo_id, titulo,
                             ocurrida_en, duracion_seg, participantes, contenido_cifrado, contenido_sha256,
                             retener_contenido_hasta, estado, asignado_por, asignado_en)
  values (p_org, cliente, p_miembro, 'whatsapp', p_fuente,
          left(p_fuente || ':' || p_miembro || ':' || indice || ':' || to_char(v_desde at time zone 'UTC', 'YYYYMMDDHH24MISS'), 200),
          left('WhatsApp con ' || contacto, 300), v_desde, extract(epoch from v_hasta - v_desde)::int,
          jsonb_build_object('equipo', to_jsonb(equipo), 'clientes', case when cliente is null then '[]'::jsonb else jsonb_build_array(cliente) end, 'externos', case when cliente is null then 1 else 0 end),
          pgp_sym_encrypt(texto, crm_clave('interacciones_contenido'), 'cipher-algo=aes256'),
          encode(digest(texto, 'sha256'), 'hex'), now() + interval '90 days', 'vinculada',
          case when p_cliente is not null then auth.uid() end, case when p_cliente is not null then now() end)
  on conflict (organizacion_id, fuente, externo_id) do nothing
  returning id into nueva;
  if nueva is null then
    return jsonb_build_object('duplicado', true);
  end if;

  perform chat_medir(nueva);

  if not servidor then
    insert into registro_accesos (usuario_id, actor_id, accion, organizacion_id, objeto_tipo, objeto_id, detalle)
    values (auth.uid(), auth.uid(), 'chat_subido', p_org, 'interaccion', nueva::text,
            jsonb_build_object('organizacion_id', p_org, 'equipo_miembro_id', p_miembro, 'mensajes', jsonb_array_length(mensajes)));
  end if;

  return jsonb_build_object('interaccion_id', nueva, 'mensajes', jsonb_array_length(mensajes), 'cliente_id', cliente,
                            'desde', v_desde, 'hasta', v_hasta, 'omitidos', jsonb_array_length(p_contenido -> 'mensajes') - jsonb_array_length(mensajes));
end;
$$;

-- ---------------------------------------------------------------------
-- chat_borrar(): saca un chat subido por error, con su contenido y sus
-- cifras. Quien lidera el equipo y la propia persona. Queda en la bitácora.
-- Si después se vuelve a subir, entran todos sus mensajes.
-- ---------------------------------------------------------------------
create or replace function public.chat_borrar(p_interaccion uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  x interacciones%rowtype;
begin
  select * into x from interacciones where id = p_interaccion and canal = 'whatsapp' for update;
  if not found or not (lidera_equipo(x.organizacion_id) or coalesce(mi_integrante(x.organizacion_id) = x.equipo_miembro_id, false)) then
    raise exception 'No existe ese chat o no podés borrarlo.' using errcode = '42501';
  end if;
  delete from interacciones where id = x.id;
  insert into registro_accesos (usuario_id, actor_id, accion, organizacion_id, objeto_tipo, objeto_id, detalle)
  values (auth.uid(), auth.uid(), 'chat_borrado', x.organizacion_id, 'interaccion', x.id::text,
          jsonb_build_object('organizacion_id', x.organizacion_id, 'equipo_miembro_id', x.equipo_miembro_id, 'fuente', x.fuente));
end;
$$;

-- ---------------------------------------------------------------------
-- El aviso a la persona y los ajustes. Solo quien lidera.
-- ---------------------------------------------------------------------
create or replace function public.equipo_chats_aviso(p_miembro uuid, p_avisado boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  m equipo_miembros%rowtype;
begin
  select * into m from equipo_miembros where id = p_miembro for update;
  if not found or not lidera_equipo(m.organizacion_id) then
    raise exception 'Solo quien lidera el equipo marca el aviso.' using errcode = '42501';
  end if;
  update equipo_miembros
     set chats_aviso_en = case when p_avisado then coalesce(chats_aviso_en, now()) end,
         chats_aviso_por = case when p_avisado then coalesce(chats_aviso_por, auth.uid()) end
   where id = m.id;
  insert into registro_accesos (usuario_id, actor_id, accion, organizacion_id, objeto_tipo, objeto_id, detalle)
  values (auth.uid(), auth.uid(), case when p_avisado then 'chats_aviso_marcado' else 'chats_aviso_quitado' end,
          m.organizacion_id, 'equipo_miembro', m.id::text, jsonb_build_object('organizacion_id', m.organizacion_id));
end;
$$;

create or replace function public.chat_ajustes_guardar(p_org uuid, p_ajustes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  i uuid;
begin
  if not lidera_equipo(p_org) then
    raise exception 'Solo quien lidera el equipo cambia los ajustes.' using errcode = '42501';
  end if;
  insert into chat_ajustes (organizacion_id, zona, hora_desde, hora_hasta, dias, meta_respuesta_min, sin_respuesta_horas, seguimiento_horas, actualizado_por, actualizado_en)
  values (p_org,
          coalesce(p_ajustes ->> 'zona', 'America/Argentina/Buenos_Aires'),
          coalesce((p_ajustes ->> 'hora_desde')::int, 9), coalesce((p_ajustes ->> 'hora_hasta')::int, 19),
          coalesce((select array_agg(v::int order by v::int) from jsonb_array_elements_text(p_ajustes -> 'dias') v), '{1,2,3,4,5}'),
          coalesce((p_ajustes ->> 'meta_respuesta_min')::int, 60), coalesce((p_ajustes ->> 'sin_respuesta_horas')::int, 24),
          coalesce((p_ajustes ->> 'seguimiento_horas')::int, 48), auth.uid(), now())
  on conflict (organizacion_id) do update set
    zona = excluded.zona, hora_desde = excluded.hora_desde, hora_hasta = excluded.hora_hasta, dias = excluded.dias,
    meta_respuesta_min = excluded.meta_respuesta_min, sin_respuesta_horas = excluded.sin_respuesta_horas,
    seguimiento_horas = excluded.seguimiento_horas, actualizado_por = excluded.actualizado_por, actualizado_en = excluded.actualizado_en;

  -- Se vuelven a medir los chats que todavía tienen el contenido guardado.
  for i in select x.id from interacciones x
            where x.organizacion_id = p_org and x.canal = 'whatsapp' and x.contenido_cifrado is not null
              and (x.retener_contenido_hasta is null or x.retener_contenido_hasta > now()) loop
    perform chat_medir(i);
    n := n + 1;
  end loop;
  return jsonb_build_object('medidos', n);
end;
$$;

-- ---------------------------------------------------------------------
-- chat_resumen(): las cifras por persona en un período, con las mismas
-- reglas de lectura que los chats (corre con los permisos de quien llama).
-- ---------------------------------------------------------------------
create or replace function public.chat_resumen(p_org uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (
  equipo_miembro_id uuid, chats bigint, clientes bigint, mensajes_equipo bigint, mensajes_cliente bigint, audios_equipo bigint,
  turnos_cliente bigint, turnos_en_horario bigint, respondidos bigint, en_meta bigint, sin_respuesta bigint,
  respondidos_tarde bigint, seguimientos bigint, iniciados_por_equipo bigint, mediana_seg int, p90_seg int)
language sql stable security invoker set search_path = public as $$
  with c as (
    select k.*, i.cliente_id from interaccion_chat_metricas k
      join interacciones i on i.id = k.interaccion_id
     where k.organizacion_id = p_org and k.desde >= p_desde and k.desde < p_hasta
  )
  select c.equipo_miembro_id, count(*), count(distinct coalesce(c.cliente_id::text, c.contacto_indice)),
         sum(mensajes_equipo), sum(mensajes_cliente), sum(audios_equipo), sum(turnos_cliente), sum(turnos_cliente_en_horario),
         sum(respondidos), sum(en_meta), sum(sin_respuesta), sum(respondidos_tarde), sum(seguimientos),
         count(*) filter (where iniciado_por = 'equipo'),
         (select percentile_cont(0.5) within group (order by e)::int from c c2, unnest(c2.esperas_seg) e where c2.equipo_miembro_id is not distinct from c.equipo_miembro_id),
         (select percentile_cont(0.9) within group (order by e)::int from c c2, unnest(c2.esperas_seg) e where c2.equipo_miembro_id is not distinct from c.equipo_miembro_id)
    from c
   group by c.equipo_miembro_id;
$$;

-- ---------------------------------------------------------------------
-- Seguridad. Las métricas se leen si se puede leer el chat. Escriben solo
-- las funciones de arriba.
-- ---------------------------------------------------------------------
alter table public.chat_ajustes enable row level security;
alter table public.interaccion_chat_metricas enable row level security;

drop policy if exists chat_ajustes_lectura on public.chat_ajustes;
create policy chat_ajustes_lectura on public.chat_ajustes for select to authenticated
  using (public.es_admin() or organizacion_id = public.mi_organizacion());

drop policy if exists chat_metricas_lectura on public.interaccion_chat_metricas;
create policy chat_metricas_lectura on public.interaccion_chat_metricas for select to authenticated
  using (exists (select 1 from public.interacciones i where i.id = interaccion_id));

revoke all on public.chat_ajustes, public.interaccion_chat_metricas from anon, authenticated;
grant select on public.chat_ajustes, public.interaccion_chat_metricas to authenticated;

revoke all on function public.chat_medir(uuid) from public, anon, authenticated;
grant execute on function public.chat_medir(uuid) to service_role;
revoke all on function public.chat_ajustes_de(uuid), public.chat_registrar(uuid, uuid, uuid, text, jsonb), public.chat_borrar(uuid),
  public.equipo_chats_aviso(uuid, boolean), public.chat_ajustes_guardar(uuid, jsonb),
  public.chat_resumen(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.chat_ajustes_de(uuid), public.chat_registrar(uuid, uuid, uuid, text, jsonb), public.chat_borrar(uuid),
  public.equipo_chats_aviso(uuid, boolean), public.chat_ajustes_guardar(uuid, jsonb),
  public.chat_resumen(uuid, timestamptz, timestamptz) to authenticated, service_role;

notify pgrst, 'reload schema';
