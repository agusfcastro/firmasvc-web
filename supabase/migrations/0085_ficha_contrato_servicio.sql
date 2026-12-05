-- =====================================================================
-- FIRMA · Portal · Ficha de ingreso pensada para el contrato de servicio
--   · La ficha suma Tu servicio, Tu contrato y Material y reunión. Todo va
--     en fichas_ingreso.respuestas (servicio, contrato, reunion), sin
--     columnas nuevas (components/portal/ingreso/tipos.ts).
--   · Enviar pide además qué vende y qué incluye, y revisa el WhatsApp
--     opcional de cada persona del equipo.
--   · Los archivos suman el tipo «material» y aceptan presentaciones,
--     planillas, audio y video, siempre hasta 20 MB cada uno.
--   · agendas.en_ficha marca la agenda con la que el cliente reserva la
--     reunión con su equipo de servicio. Esa agenda no se lista en Agenda.
-- =====================================================================

alter table public.ficha_ingreso_archivos drop constraint if exists ficha_ingreso_archivos_tipo_check;
alter table public.ficha_ingreso_archivos add constraint ficha_ingreso_archivos_tipo_check
  check (tipo in ('sociedad', 'contrato_clientes', 'contrato_equipo', 'reembolso', 'reclamo', 'material', 'otro'));

update storage.buckets
   set allowed_mime_types = array[
     'application/pdf',
     'application/msword',
     'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     'application/vnd.ms-powerpoint',
     'application/vnd.openxmlformats-officedocument.presentationml.presentation',
     'application/vnd.ms-excel',
     'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
     'text/plain',
     'image/jpeg', 'image/png', 'image/webp', 'image/heic',
     'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm',
     'video/mp4', 'video/quicktime', 'video/webm'
   ]
 where id = 'ingreso';

alter table public.agendas add column if not exists en_ficha boolean not null default false;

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

  -- Con esto se arma el contrato de servicio (0085): sin saber qué vende y qué incluye, no se envía.
  if length(trim(coalesce(f.respuestas #>> '{servicio,que_vende}', ''))) < 2 then
    raise exception 'Contanos qué vendés y a quién.';
  end if;
  if length(trim(coalesce(f.respuestas #>> '{servicio,incluye}', ''))) < 2 then
    raise exception 'Contanos qué incluye tu servicio.';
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
    -- WhatsApp opcional, con el formato de equipo_miembros.telefono (0082).
    if trim(coalesce(persona ->> 'whatsapp', '')) <> ''
       and trim(persona ->> 'whatsapp') !~ '^\+?[0-9 ()-]{6,24}$' then
      raise exception 'El WhatsApp de % no es válido: escribí solo números, con el código de país.', persona ->> 'nombre';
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
