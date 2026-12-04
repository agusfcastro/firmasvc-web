-- =====================================================================
-- FIRMA · Portal · Ficha de ingreso del cliente («Contanos tu negocio»)
-- Lo primero que completa el titular de una empresa al entrar al portal.
--   · Una ficha por empresa. La completa solo el titular y se guarda sola
--     mientras está en borrador.
--   · Pregunta si ya tiene sociedad. Si la tiene, Sociedad sale del orden
--     de prioridades y se suben sus papeles (Articles of Organization,
--     estatuto, constancia fiscal).
--   · Orden de prioridades: Clientes, Equipo, Servicio, Marca y Sociedad.
--     La base exige que estén todas, sin repetir, y sin Sociedad si ya
--     tiene una (ficha_ingreso_enviar).
--   · Al enviarla queda en revisión de FIRMA y el servidor invita a la
--     gente del equipo que cargó (api/portal/ingreso.ts), que anota cómo
--     le fue a cada invitación en equipo_invitado.
--   · FIRMA la aprueba con el plan de los primeros 30 días, que recién ahí
--     ve el titular, o se la devuelve con una nota para que la corrija
--     (ficha_ingreso_revisar). Ninguna lectura legal sale sin revisión.
-- Los archivos van al bucket privado «ingreso», en <empresa>/<archivo>.
-- Los ven solo el titular de la empresa y FIRMA.
-- =====================================================================

create table if not exists public.fichas_ingreso (
  organizacion_id  uuid primary key references public.organizaciones (id) on delete cascade,
  -- empresa, sociedad, preocupacion, equipo, enlaces y contacto (components/portal/ingreso/tipos.ts).
  respuestas       jsonb not null default '{}'::jsonb check (jsonb_typeof(respuestas) = 'object'),
  tiene_sociedad   text check (tiene_sociedad in ('si', 'no', 'tramite')),
  prioridades      text[] not null default '{}'
                   check (prioridades <@ array['clientes', 'equipo', 'servicio', 'marca', 'sociedad']::text[]),
  estado           text not null default 'borrador' check (estado in ('borrador', 'enviada', 'aprobada')),
  enviada_en       timestamptz,
  enviada_por      uuid references auth.users (id) on delete set null,
  -- Lo escribe el servidor al invitar: [{email, estado, detalle?}].
  equipo_invitado  jsonb not null default '[]'::jsonb check (jsonb_typeof(equipo_invitado) = 'array'),
  -- Lo que FIRMA le devuelve al titular: la nota si la devuelve, el plan si la aprueba.
  nota_firma       text check (nota_firma is null or length(nota_firma) <= 2000),
  plan_30_dias     text check (plan_30_dias is null or length(plan_30_dias) <= 8000),
  revisada_en      timestamptz,
  revisada_por     uuid references auth.users (id) on delete set null,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);

create index if not exists fichas_ingreso_estado_idx on public.fichas_ingreso (estado, enviada_en desc);

-- Quién completa la ficha de esa empresa: su titular.
create or replace function public.completa_ficha(org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select org is not null and org = public.mi_organizacion() and public.soy_titular();
$$;

-- Lo mismo para un archivo del bucket, por la carpeta. Compara texto: un nombre que no es de una
-- empresa no rompe la consulta.
create or replace function public.completa_ficha_ruta(ruta text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.soy_titular() and (storage.foldername(ruta))[1] = public.mi_organizacion()::text;
$$;

revoke all on function public.completa_ficha(uuid), public.completa_ficha_ruta(text) from public, anon;
grant execute on function public.completa_ficha(uuid), public.completa_ficha_ruta(text) to authenticated;

-- Fecha de cambio, y nada de tocar a mano lo que maneja el circuito.
create or replace function public.fichas_ingreso_antes()
returns trigger language plpgsql set search_path = public as $$
begin
  new.actualizado_en := now();
  -- Las funciones del circuito y el servidor cambian el estado. Quien completa, solo el contenido.
  if current_setting('firma.ficha_circuito', true) is distinct from '1'
     and coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin', 'service_role') then
    if tg_op = 'INSERT' then
      new.estado := 'borrador';
      new.enviada_en := null; new.enviada_por := null;
      new.equipo_invitado := '[]'::jsonb;
      new.nota_firma := null; new.plan_30_dias := null;
      new.revisada_en := null; new.revisada_por := null;
    else
      if old.estado <> 'borrador' then
        raise exception 'La ficha ya está enviada. Si hay que cambiar algo, escribinos.';
      end if;
      new.estado := old.estado;
      new.enviada_en := old.enviada_en; new.enviada_por := old.enviada_por;
      new.equipo_invitado := old.equipo_invitado;
      new.nota_firma := old.nota_firma; new.plan_30_dias := old.plan_30_dias;
      new.revisada_en := old.revisada_en; new.revisada_por := old.revisada_por;
    end if;
  end if;
  if new.tiene_sociedad = 'si' then
    new.prioridades := array_remove(new.prioridades, 'sociedad');
  end if;
  return new;
end;
$$;

drop trigger if exists fichas_ingreso_antes on public.fichas_ingreso;
create trigger fichas_ingreso_antes before insert or update on public.fichas_ingreso
  for each row execute function public.fichas_ingreso_antes();

-- ---------------------------------------------------------------------
-- Archivos de la ficha
-- ---------------------------------------------------------------------
create table if not exists public.ficha_ingreso_archivos (
  id               uuid primary key default gen_random_uuid(),
  organizacion_id  uuid not null references public.fichas_ingreso (organizacion_id) on delete cascade,
  tipo             text not null check (tipo in ('sociedad', 'contrato_clientes', 'contrato_equipo', 'reembolso', 'reclamo', 'otro')),
  ruta             text not null unique,
  nombre           text not null check (length(trim(nombre)) between 1 and 200),
  bytes            bigint check (bytes is null or bytes between 0 and 20971520),
  subido_por       uuid default auth.uid() references auth.users (id) on delete set null,
  creado_en        timestamptz not null default now(),
  check (split_part(ruta, '/', 1) = organizacion_id::text)
);

create index if not exists ficha_ingreso_archivos_org_idx on public.ficha_ingreso_archivos (organizacion_id, creado_en);

-- ---------------------------------------------------------------------
-- Enviar: valida lo mínimo y la deja en revisión de FIRMA.
-- ---------------------------------------------------------------------
create or replace function public.ficha_ingreso_enviar(org uuid)
returns public.fichas_ingreso language plpgsql security definer set search_path = public as $$
declare
  f public.fichas_ingreso;
  esperadas text[];
  persona jsonb;
  mails text[] := '{}';
  mail text;
begin
  if not public.completa_ficha(org) then
    raise exception 'Solo el titular de la cuenta envía la ficha.';
  end if;
  select * into f from fichas_ingreso where organizacion_id = org for update;
  if f.organizacion_id is null then raise exception 'Todavía no completaste la ficha.'; end if;
  if f.estado <> 'borrador' then raise exception 'La ficha ya está enviada.'; end if;

  if length(trim(coalesce(f.respuestas #>> '{empresa,nombre_comercial}', ''))) < 2 then
    raise exception 'Falta el nombre de tu empresa.';
  end if;
  if f.tiene_sociedad is null then
    raise exception 'Contanos si ya tenés una sociedad constituida.';
  end if;

  esperadas := case when f.tiene_sociedad = 'si'
                    then array['clientes', 'equipo', 'servicio', 'marca']
                    else array['clientes', 'equipo', 'servicio', 'marca', 'sociedad'] end;
  if cardinality(f.prioridades) <> cardinality(esperadas)
     or not (f.prioridades @> esperadas and f.prioridades <@ esperadas) then
    raise exception 'Ordená todas las áreas de prioridad antes de enviar.';
  end if;

  -- El equipo: mails válidos, sin repetir, sin el del titular y hasta 30 personas.
  if jsonb_typeof(coalesce(f.respuestas -> 'equipo', '[]'::jsonb)) <> 'array' then
    raise exception 'La lista del equipo no es válida.';
  end if;
  if jsonb_array_length(coalesce(f.respuestas -> 'equipo', '[]'::jsonb)) > 30 then
    raise exception 'Podés sumar hasta 30 personas del equipo. Las demás, invitalas después desde el portal.';
  end if;
  for persona in select value from jsonb_array_elements(coalesce(f.respuestas -> 'equipo', '[]'::jsonb)) loop
    mail := lower(trim(coalesce(persona ->> 'email', '')));
    if length(trim(coalesce(persona ->> 'nombre', ''))) < 2 then
      raise exception 'Hay una persona del equipo sin nombre.';
    end if;
    if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
      raise exception 'El mail de % no es válido.', persona ->> 'nombre';
    end if;
    if mail = any (mails) then
      raise exception 'El mail % está repetido en el equipo.', mail;
    end if;
    if mail = (select lower(email) from perfiles where id = auth.uid()) then
      raise exception 'No hace falta que te sumes a vos al equipo: ya tenés tu cuenta.';
    end if;
    if coalesce(persona ->> 'rol', '') not in ('csm', 'closer', 'setter', 'otro') then
      raise exception 'Elegí el rol de %.', persona ->> 'nombre';
    end if;
    if persona ->> 'rol' = 'otro' and length(trim(coalesce(persona ->> 'cargo', ''))) < 2 then
      raise exception 'Escribí qué hace % en el equipo.', persona ->> 'nombre';
    end if;
    mails := mails || mail;
  end loop;

  perform set_config('firma.ficha_circuito', '1', true);
  update fichas_ingreso
     set estado = 'enviada', enviada_en = now(), enviada_por = auth.uid(),
         nota_firma = null
   where organizacion_id = org
  returning * into f;
  perform set_config('firma.ficha_circuito', '', true);
  return f;
end;
$$;

-- ---------------------------------------------------------------------
-- Revisar: solo FIRMA. Aprobar pide el plan; devolver pide la nota.
-- ---------------------------------------------------------------------
create or replace function public.ficha_ingreso_revisar(org uuid, accion text, texto text)
returns public.fichas_ingreso language plpgsql security definer set search_path = public as $$
declare
  f public.fichas_ingreso;
begin
  if not public.es_admin() then raise exception 'Solo FIRMA revisa las fichas.'; end if;
  select * into f from fichas_ingreso where organizacion_id = org for update;
  if f.organizacion_id is null then raise exception 'Esa empresa no tiene ficha.'; end if;
  if f.estado = 'borrador' then raise exception 'La ficha todavía no se envió.'; end if;
  if length(trim(coalesce(texto, ''))) < 10 then
    raise exception '%', case when accion = 'aprobar' then 'Escribí el plan de los primeros 30 días.' else 'Contale qué tiene que corregir.' end;
  end if;

  perform set_config('firma.ficha_circuito', '1', true);
  if accion = 'aprobar' then
    update fichas_ingreso
       set estado = 'aprobada', plan_30_dias = trim(texto), nota_firma = null,
           revisada_en = now(), revisada_por = auth.uid()
     where organizacion_id = org
    returning * into f;
  elsif accion = 'devolver' then
    if f.estado = 'aprobada' then raise exception 'La ficha ya está aprobada.'; end if;
    update fichas_ingreso
       set estado = 'borrador', nota_firma = trim(texto),
           revisada_en = now(), revisada_por = auth.uid()
     where organizacion_id = org
    returning * into f;
  else
    raise exception 'Acción desconocida.';
  end if;
  perform set_config('firma.ficha_circuito', '', true);
  return f;
end;
$$;

revoke all on function public.ficha_ingreso_enviar(uuid), public.ficha_ingreso_revisar(uuid, text, text) from public, anon;
grant execute on function public.ficha_ingreso_enviar(uuid), public.ficha_ingreso_revisar(uuid, text, text) to authenticated;
revoke all on function public.fichas_ingreso_antes() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Seguridad a nivel de fila
-- ---------------------------------------------------------------------
alter table public.fichas_ingreso enable row level security;
alter table public.ficha_ingreso_archivos enable row level security;

-- El titular ve la de su empresa y FIRMA todas. El plan queda vacío hasta que FIRMA la aprueba.
drop policy if exists fichas_ingreso_lectura on public.fichas_ingreso;
create policy fichas_ingreso_lectura on public.fichas_ingreso for select to authenticated
  using (public.es_admin() or public.completa_ficha(organizacion_id));

drop policy if exists fichas_ingreso_alta on public.fichas_ingreso;
create policy fichas_ingreso_alta on public.fichas_ingreso for insert to authenticated
  with check (public.completa_ficha(organizacion_id));

drop policy if exists fichas_ingreso_cambio on public.fichas_ingreso;
create policy fichas_ingreso_cambio on public.fichas_ingreso for update to authenticated
  using (public.completa_ficha(organizacion_id) and estado = 'borrador')
  with check (public.completa_ficha(organizacion_id));

drop policy if exists ficha_archivos_lectura on public.ficha_ingreso_archivos;
create policy ficha_archivos_lectura on public.ficha_ingreso_archivos for select to authenticated
  using (public.es_admin() or public.completa_ficha(organizacion_id));

drop policy if exists ficha_archivos_alta on public.ficha_ingreso_archivos;
create policy ficha_archivos_alta on public.ficha_ingreso_archivos for insert to authenticated
  with check (public.completa_ficha(organizacion_id)
              and exists (select 1 from public.fichas_ingreso f where f.organizacion_id = ficha_ingreso_archivos.organizacion_id and f.estado = 'borrador'));

drop policy if exists ficha_archivos_borrado on public.ficha_ingreso_archivos;
create policy ficha_archivos_borrado on public.ficha_ingreso_archivos for delete to authenticated
  using (public.completa_ficha(organizacion_id)
         and exists (select 1 from public.fichas_ingreso f where f.organizacion_id = ficha_ingreso_archivos.organizacion_id and f.estado = 'borrador'));

revoke all on public.fichas_ingreso, public.ficha_ingreso_archivos from anon, authenticated;
grant select on public.fichas_ingreso, public.ficha_ingreso_archivos to authenticated;
grant insert (organizacion_id, respuestas, tiene_sociedad, prioridades) on public.fichas_ingreso to authenticated;
grant update (respuestas, tiene_sociedad, prioridades) on public.fichas_ingreso to authenticated;
grant insert (organizacion_id, tipo, ruta, nombre, bytes) on public.ficha_ingreso_archivos to authenticated;
grant delete on public.ficha_ingreso_archivos to authenticated;
grant all on public.fichas_ingreso, public.ficha_ingreso_archivos to service_role;

-- ---------------------------------------------------------------------
-- Archivos: bucket privado, hasta 20 MB.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ingreso', 'ingreso', false, 20971520, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg', 'image/png', 'image/webp', 'image/heic'
])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Se sube antes de anotarlo, en la carpeta de la propia empresa y con la ficha en borrador.
drop policy if exists ingreso_subida on storage.objects;
create policy ingreso_subida on storage.objects for insert to authenticated
  with check (bucket_id = 'ingreso'
              and public.completa_ficha_ruta(name)
              and exists (select 1 from public.fichas_ingreso f
                           where f.organizacion_id::text = (storage.foldername(name))[1] and f.estado = 'borrador'));
drop policy if exists ingreso_descarga on storage.objects;
create policy ingreso_descarga on storage.objects for select to authenticated
  using (bucket_id = 'ingreso'
         and (public.es_admin() or public.completa_ficha_ruta(name)));
drop policy if exists ingreso_borrado on storage.objects;
create policy ingreso_borrado on storage.objects for delete to authenticated
  using (bucket_id = 'ingreso'
         and (public.es_admin()
              or (public.completa_ficha_ruta(name)
                  and exists (select 1 from public.fichas_ingreso f
                               where f.organizacion_id::text = (storage.foldername(name))[1] and f.estado = 'borrador'))));
