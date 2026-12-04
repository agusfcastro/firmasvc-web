-- =====================================================================
-- Atención por WhatsApp: chats y sus métricas (migración 0082).
-- Negocio A: titular (a1), closer (a3) y setter (a4). Negocio B: titular.
-- El chat es del closer con «Cliente de A», en hora de Argentina:
--   lun 10:00 y 10:05 cliente · 10:30 equipo   → espera 30 min, en meta
--   lun 11:00 cliente · 13:00 equipo (audio)   → espera 2 h, fuera de meta
--   lun 22:00 cliente (fuera de horario) · mar 09:30 equipo
--   jue 11:00 equipo (más de 48 h sin respuesta) → seguimiento
--   jue 15:00 cliente, sin respuesta
-- =====================================================================

create function pruebas.falla(consulta text, espera text) returns void language plpgsql as $$
begin
  begin
    execute consulta;
  exception when others then
    if sqlerrm not ilike '%' || espera || '%' then
      raise exception 'FALLÓ: se esperaba «%» y salió «%»', espera, sqlerrm;
    end if;
    return;
  end;
  raise exception 'FALLÓ: tenía que rechazarse: %', consulta;
end;
$$;
grant execute on function pruebas.falla(text, text) to authenticated;

insert into public.equipo_miembros (id, organizacion_id, nombre, rol_comercial, usuario_id) values
  ('e0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000000', 'Titular de A', 'otro', '00000000-0000-0000-0000-0000000000a1'),
  ('e0000000-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-000000000000', 'Closer de A', 'closer', '00000000-0000-0000-0000-0000000000a3'),
  ('e0000000-0000-0000-0000-0000000000a4', 'aaaaaaaa-0000-0000-0000-000000000000', 'Setter de A', 'setter', '00000000-0000-0000-0000-0000000000a4');

create table pruebas.chat (contenido jsonb);
grant select on pruebas.chat to authenticated;
insert into pruebas.chat values (jsonb_build_object('contacto', 'Cliente de A', 'zona', 'America/Argentina/Buenos_Aires', 'mensajes', jsonb_build_array(
  jsonb_build_object('en', '2026-11-02T10:00:00-03:00', 'de', 'cliente', 'texto', 'Hola'),
  jsonb_build_object('en', '2026-11-02T10:05:00-03:00', 'de', 'cliente', 'texto', '¿Está?'),
  jsonb_build_object('en', '2026-11-02T10:30:00-03:00', 'de', 'equipo', 'texto', 'Hola, ¿cómo estás?'),
  jsonb_build_object('en', '2026-11-02T11:00:00-03:00', 'de', 'cliente', 'texto', '¿Precio?'),
  jsonb_build_object('en', '2026-11-02T13:00:00-03:00', 'de', 'equipo', 'tipo', 'audio', 'texto', ''),
  jsonb_build_object('en', '2026-11-02T22:00:00-03:00', 'de', 'cliente', 'texto', 'ok'),
  jsonb_build_object('en', '2026-11-03T09:30:00-03:00', 'de', 'equipo', 'texto', 'Buen día'),
  jsonb_build_object('en', '2026-11-05T11:00:00-03:00', 'de', 'equipo', 'texto', '¿Lo pensaste?'),
  jsonb_build_object('en', '2026-11-05T15:00:00-03:00', 'de', 'cliente', 'texto', 'Sí, después te digo'))));

-- ---------------------------------------------------------------------
-- Sin aviso a la persona, no se mide
-- ---------------------------------------------------------------------
select pruebas.como('00000000-0000-0000-0000-0000000000a3');
select pruebas.falla($$select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export', (select contenido from pruebas.chat))$$,
  'avisale por escrito');
select pruebas.falla($$select public.equipo_chats_aviso('e0000000-0000-0000-0000-0000000000a3', true)$$, 'Solo quien lidera');

select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select public.equipo_chats_aviso('e0000000-0000-0000-0000-0000000000a3', true);
select pruebas.ok((select chats_aviso_en is not null from public.equipo_miembros where id = 'e0000000-0000-0000-0000-0000000000a3'), 'el titular marca el aviso');

-- ---------------------------------------------------------------------
-- Quién sube
-- ---------------------------------------------------------------------
select pruebas.como('00000000-0000-0000-0000-0000000000a4');
select pruebas.falla($$select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export', (select contenido from pruebas.chat))$$,
  'Solo quien lidera');
select pruebas.como('00000000-0000-0000-0000-0000000000b1');
select pruebas.falla($$select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export', (select contenido from pruebas.chat))$$,
  'Solo quien lidera');
select pruebas.como('00000000-0000-0000-0000-0000000000a3');
select pruebas.falla($$select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'ghl', (select contenido from pruebas.chat))$$,
  'solo se suben chats exportados');
select pruebas.falla($$select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export',
  '{"contacto": "X", "mensajes": [{"en": "2026-11-02T10:00:00-03:00", "de": "jefe", "texto": "hola"}]}')$$, 'no se pudieron leer');

-- El closer sube su propio chat. El cliente se reconoce por el nombre.
select pruebas.ok((public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export', (select contenido from pruebas.chat)) ->> 'mensajes')::int = 9,
  'el closer sube su chat');
select pruebas.ok((select cliente_id = 'c0000000-0000-0000-0000-00000000000a' and canal = 'whatsapp' and estado = 'vinculada' from public.interacciones where fuente = 'whatsapp_export'),
  'el chat queda a nombre del cliente con ese nombre');

-- ---------------------------------------------------------------------
-- Métricas
-- ---------------------------------------------------------------------
select pruebas.ok((select turnos_cliente = 4 and turnos_cliente_en_horario = 3 and respondidos = 3 and en_meta = 1
                     and esperas_seg = '{1800,7200}' and primera_respuesta_seg = 1800 and sin_respuesta = 1
                     and respondidos_tarde = 0 and seguimientos = 1 and mensajes_equipo = 4 and mensajes_cliente = 5
                     and audios_equipo = 1 and iniciado_por = 'cliente' and termina_en = 'cliente'
                     and contacto_indice is not null
                     from public.interaccion_chat_metricas),
  'las métricas del chat salen como se esperaba');

-- Subir el mismo chat no repite; con un mensaje nuevo entra solo ese.
select pruebas.ok((public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export', (select contenido from pruebas.chat)) ->> 'duplicado')::boolean,
  'el mismo chat no entra dos veces');
select pruebas.ok((public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export',
  jsonb_set((select contenido from pruebas.chat), '{mensajes}', (select contenido -> 'mensajes' from pruebas.chat) || jsonb_build_array(
    jsonb_build_object('en', '2026-11-06T10:00:00-03:00', 'de', 'equipo', 'texto', 'Te escribo el lunes')))) ->> 'omitidos')::int = 9,
  'al subirlo de nuevo entran solo los mensajes nuevos');
select pruebas.ok((select count(*) from public.interaccion_chat_metricas) = 2, 'cada subida es un tramo del chat');

-- ---------------------------------------------------------------------
-- Lectura
-- ---------------------------------------------------------------------
select pruebas.como('00000000-0000-0000-0000-0000000000a4');
select pruebas.ok((select count(*) from public.interaccion_chat_metricas) = 0, 'el setter no ve los chats del closer');
select pruebas.como('00000000-0000-0000-0000-0000000000b1');
select pruebas.ok((select count(*) from public.interaccion_chat_metricas) = 0, 'otra empresa no ve los chats');
select pruebas.ok((select count(*) from public.chat_resumen('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')) = 0, 'ni su resumen');
select pruebas.falla($$select contenido_cifrado from public.interacciones$$, 'permission denied');

select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok((select chats = 2 and clientes = 1 and en_meta = 1 and turnos_en_horario = 3 and sin_respuesta = 1 and mediana_seg = 4500
                     from public.chat_resumen('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')
                    where equipo_miembro_id = 'e0000000-0000-0000-0000-0000000000a3'),
  'el resumen del titular calcula la mediana con todas las esperas');

-- ---------------------------------------------------------------------
-- Ajustes: solo quien lidera, y se vuelve a medir
-- ---------------------------------------------------------------------
select pruebas.como('00000000-0000-0000-0000-0000000000a4');
select pruebas.falla($$select public.chat_ajustes_guardar('aaaaaaaa-0000-0000-0000-000000000000', '{"meta_respuesta_min": 180}')$$, 'Solo quien lidera');

select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok((public.chat_ajustes_guardar('aaaaaaaa-0000-0000-0000-000000000000', '{"meta_respuesta_min": 180}') ->> 'medidos')::int = 2, 'el titular cambia la meta');
select pruebas.ok((select sum(en_meta) = 2 from public.interaccion_chat_metricas), 'con la meta de 3 horas, las dos esperas en horario entran');
select pruebas.falla($$select public.chat_ajustes_guardar('aaaaaaaa-0000-0000-0000-000000000000', '{"hora_desde": 20, "hora_hasta": 9}')$$, 'check');

-- ---------------------------------------------------------------------
-- Borrar un chat subido por error
-- ---------------------------------------------------------------------
select pruebas.como_postgres();
create table pruebas.borrar (id uuid);
grant select on pruebas.borrar to authenticated;
insert into pruebas.borrar select interaccion_id from public.interaccion_chat_metricas order by desde limit 1;

select pruebas.como('00000000-0000-0000-0000-0000000000a4');
select pruebas.falla($$select public.chat_borrar((select id from pruebas.borrar))$$, 'no podés borrarlo');
select pruebas.como('00000000-0000-0000-0000-0000000000b1');
select pruebas.falla($$select public.chat_borrar((select id from pruebas.borrar))$$, 'no podés borrarlo');

select pruebas.como('00000000-0000-0000-0000-0000000000a3');
select public.chat_borrar((select id from pruebas.borrar));
select pruebas.ok((select count(*) from public.interaccion_chat_metricas) = 1, 'el closer borra su chat y se van sus cifras');
select pruebas.ok(not exists (select 1 from public.interacciones where id = (select id from pruebas.borrar)), 'y el chat');
select pruebas.ok((public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export', (select contenido from pruebas.chat)) ->> 'mensajes')::int = 9,
  'al subirlo de nuevo entran todos sus mensajes');

select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok(exists (select 1 from public.registro_accesos where accion = 'chat_borrado'), 'el borrado queda en la bitácora');

-- Quitar el aviso frena las subidas nuevas.
select public.equipo_chats_aviso('e0000000-0000-0000-0000-0000000000a3', false);
select pruebas.falla($$select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export', (select contenido from pruebas.chat))$$,
  'avisale por escrito');
