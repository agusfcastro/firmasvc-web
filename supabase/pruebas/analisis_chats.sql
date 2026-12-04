-- =====================================================================
-- Análisis de los chats con Claude (migración 0083): puntaje de la base,
-- encolado al subir el chat, solo en Eminent, guardado cifrado, quién ve
-- qué (solo quien lidera, y lo legal recién aprobado por FIRMA), revisión
-- de FIRMA, errores, vencimiento y borrado.
-- Negocio A: titular (a1), closer (a3, el del chat) y setter (a4).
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
grant execute on function pruebas.falla(text, text) to authenticated, service_role;

insert into public.equipo_miembros (id, organizacion_id, nombre, rol_comercial, usuario_id) values
  ('e0000000-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000000', 'Titular de A', 'otro', '00000000-0000-0000-0000-0000000000a1'),
  ('e0000000-0000-0000-0000-0000000000a3', 'aaaaaaaa-0000-0000-0000-000000000000', 'Closer de A', 'closer', '00000000-0000-0000-0000-0000000000a3'),
  ('e0000000-0000-0000-0000-0000000000a4', 'aaaaaaaa-0000-0000-0000-000000000000', 'Setter de A', 'setter', '00000000-0000-0000-0000-0000000000a4');
update public.equipo_miembros set chats_aviso_en = now() where id = 'e0000000-0000-0000-0000-0000000000a3';
update public.organizaciones set plan = 'starter' where id = 'aaaaaaaa-0000-0000-0000-000000000000';

create table pruebas.chat (contenido jsonb);
grant select on pruebas.chat to authenticated, service_role;
insert into pruebas.chat values (jsonb_build_object('contacto', 'Cliente de A', 'zona', 'America/Argentina/Buenos_Aires', 'mensajes', jsonb_build_array(
  jsonb_build_object('en', '2026-11-02T10:00:00-03:00', 'de', 'cliente', 'texto', 'Hola, ¿cuándo me mandan el acceso?'),
  jsonb_build_object('en', '2026-11-02T10:30:00-03:00', 'de', 'equipo', 'texto', 'Hoy a la tarde te lo mando, y con el programa en 30 días facturás el doble seguro'),
  jsonb_build_object('en', '2026-11-04T09:00:00-03:00', 'de', 'cliente', 'texto', 'Sigo sin el acceso, estoy muy molesto'))));

create table pruebas.ids (clave text primary key, id uuid);
grant all on pruebas.ids to authenticated, service_role;

-- ---------------------------------------------------------------------
-- El puntaje lo calcula la base
-- ---------------------------------------------------------------------
create temporary table p (clave text primary key, r jsonb);
insert into p values
  ('base',      public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"AT2","intensidad":1},{"codigo":"AT3","intensidad":1},{"codigo":"AF1","intensidad":1}]')),
  ('repetido',  public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"AT3","intensidad":1},{"codigo":"AT3","intensidad":7},{"codigo":"ZZ9","intensidad":2},{"codigo":"AF1","intensidad":0}]')),
  ('a1',        public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"AT1","intensidad":2}]')),
  ('a2',        public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"CO1","intensidad":1},{"codigo":"AF1","intensidad":1},{"codigo":"AF2","intensidad":1}]')),
  ('fortaleza', public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"AF1","intensidad":2},{"codigo":"AT3","intensidad":1}]')),
  ('bajo',      public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"CF1","intensidad":1}]')),
  ('l1',        public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"CF4","intensidad":1}]')),
  ('l2',        public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"PR1","intensidad":1},{"codigo":"CF1","intensidad":1}]')),
  ('solo_pr1',  public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"PR1","intensidad":1}]')),
  ('descarte',  public.chat_analisis_puntuar('chat-1.0', '[{"codigo":"CF4","intensidad":2,"descartado":true},{"codigo":"AT1","intensidad":2,"descartado":true},{"codigo":"CF1","intensidad":1}]'));

select pruebas.ok((select r ->> 'fallas' = '3' and r ->> 'fortalezas' = '1' and r ->> 'puntos_atencion' = '2' and r ->> 'banda_atencion' = 'a_mejorar'
                          and r ->> 'banda_legal' is null and r ->> 'puntos_legal' = '0' and not (r ->> 'tiene_legal')::boolean and r -> 'reglas' = '[]'
                   from p where clave = 'base'), 'resta las fortalezas a las fallas y sin nada legal no hay banda legal');
select pruebas.ok((select r ->> 'fallas' = '2' and jsonb_array_length(r -> 'codigos') = 1 and r -> 'codigos' -> 0 ->> 'intensidad' = '2'
                   from p where clave = 'repetido'), 'un repetido cuenta una vez con tope 2, uno inventado se ignora y la intensidad 0 no cuenta');
select pruebas.ok((select r ->> 'puntos_atencion' = '4' and r ->> 'banda_atencion' = 'mala' and r -> 'reglas' = '["A1"]' from p where clave = 'a1'),
  'A1: el trato muy descortés es mala atención');
select pruebas.ok((select r ->> 'puntos_atencion' = '0' and r ->> 'banda_atencion' = 'a_mejorar' and r -> 'reglas' = '["A2"]' from p where clave = 'a2'),
  'A2: un compromiso sin cumplir no deja la atención en buena');
select pruebas.ok((select r ->> 'puntos_atencion' = '0' and r ->> 'banda_atencion' = 'buena' from p where clave = 'fortaleza'), 'la atención no baja de cero');
select pruebas.ok((select r ->> 'banda_legal' = 'bajo' and (r ->> 'tiene_legal')::boolean from p where clave = 'bajo'), 'una queja suelta es riesgo bajo');
select pruebas.ok((select r ->> 'puntos_legal' = '3' and r ->> 'banda_legal' = 'alto' and r -> 'reglas' = '["L1"]' from p where clave = 'l1'),
  'L1: mencionar un abogado o una denuncia es riesgo alto');
select pruebas.ok((select r ->> 'puntos_legal' = '4' and r ->> 'banda_legal' = 'alto' and r -> 'reglas' = '["L2"]' from p where clave = 'l2'),
  'L2: prometer un resultado a un cliente molesto es riesgo alto');
select pruebas.ok((select r ->> 'banda_legal' = 'medio' and r -> 'reglas' = '[]' from p where clave = 'solo_pr1'), 'prometer un resultado solo es riesgo medio');
select pruebas.ok((select r ->> 'puntos_legal' = '1' and r ->> 'banda_legal' = 'bajo' and r ->> 'banda_atencion' = 'buena' and r -> 'reglas' = '[]'
                   from p where clave = 'descarte'), 'lo descartado no suma ni activa reglas');
do $$
begin
  perform public.chat_analisis_puntuar('chat-2.0', '[]');
  raise exception 'FALLÓ: puntuó una versión sin reglas';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;

-- ---------------------------------------------------------------------
-- En Starter no se analiza
-- ---------------------------------------------------------------------
select pruebas.como('00000000-0000-0000-0000-0000000000a3');
select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export', (select contenido from pruebas.chat));
select pruebas.como_postgres();
insert into pruebas.ids select 'chat', id from public.interacciones where fuente = 'whatsapp_export';
select pruebas.ok(not exists (select 1 from public.chat_analisis), 'en Starter el chat no se analiza');
select pruebas.ok(not exists (select 1 from public.cola_trabajos where tipo = 'chat_analizar'), 'ni se encola');

select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.falla($$select public.chat_analisis_solicitar((select id from pruebas.ids where clave = 'chat'))$$, 'no incluye el análisis');

-- ---------------------------------------------------------------------
-- Con Eminent: quien lidera lo pide, y un chat nuevo se analiza solo
-- ---------------------------------------------------------------------
select pruebas.como_postgres();
update public.organizaciones set plan = 'eminent' where id = 'aaaaaaaa-0000-0000-0000-000000000000';

select pruebas.como('00000000-0000-0000-0000-0000000000a3');
select pruebas.falla($$select public.chat_analisis_solicitar((select id from pruebas.ids where clave = 'chat'))$$, 'no tenés acceso');
select pruebas.como('00000000-0000-0000-0000-0000000000b1');
select pruebas.falla($$select public.chat_analisis_solicitar((select id from pruebas.ids where clave = 'chat'))$$, 'no tenés acceso');

select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select public.chat_analisis_solicitar((select id from pruebas.ids where clave = 'chat'));
select pruebas.falla($$select public.chat_analisis_solicitar((select id from pruebas.ids where clave = 'chat'))$$, 'lo hace FIRMA');
select pruebas.ok(exists (select 1 from public.registro_accesos where accion = 'analisis_chat_solicitado'), 'el pedido queda en la bitácora');

select pruebas.como_postgres();
insert into pruebas.ids select 'analisis', id from public.chat_analisis;
select pruebas.ok((select estado = 'pendiente' and version = 'chat-1.0' and equipo_miembro_id = 'e0000000-0000-0000-0000-0000000000a3'
                   from public.chat_analisis), 'el análisis queda pendiente a nombre de la persona del chat');
select pruebas.ok(exists (select 1 from public.cola_trabajos where tipo = 'chat_analizar' and organizacion_id = 'aaaaaaaa-0000-0000-0000-000000000000'
                          and payload ->> 'analisis_id' = (select id::text from pruebas.ids where clave = 'analisis')), 'y se encola');

-- Un tramo nuevo del chat, con mensajes de los dos lados, se analiza solo.
select pruebas.como('00000000-0000-0000-0000-0000000000a3');
select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export',
  jsonb_set((select contenido from pruebas.chat), '{mensajes}', (select contenido -> 'mensajes' from pruebas.chat) || jsonb_build_array(
    jsonb_build_object('en', '2026-11-05T10:00:00-03:00', 'de', 'cliente', 'texto', '¿Y?'),
    jsonb_build_object('en', '2026-11-05T10:10:00-03:00', 'de', 'equipo', 'texto', 'Ya te lo mandé, fijate en el mail'))));
-- Uno que es solo del equipo, no.
select public.chat_registrar('aaaaaaaa-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-0000000000a3', null, 'whatsapp_export',
  '{"contacto": "Otro contacto", "mensajes": [{"en": "2026-11-06T10:00:00-03:00", "de": "equipo", "texto": "Hola, ¿pudiste ver la propuesta?"}]}');
select pruebas.como_postgres();
insert into pruebas.ids select 'tramo', a.id from public.chat_analisis a where a.id <> (select id from pruebas.ids where clave = 'analisis');
select pruebas.ok((select count(*) from public.chat_analisis) = 2 and (select count(*) from public.cola_trabajos where tipo = 'chat_analizar') = 2,
  'el tramo nuevo se encola solo y el chat sin respuesta del cliente no');

-- ---------------------------------------------------------------------
-- El servidor lee el chat descifrado; el portal, no
-- ---------------------------------------------------------------------
select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.falla($$select public.chat_analisis_contenido((select id from pruebas.ids where clave = 'analisis'))$$, 'permission denied');
select pruebas.falla($$select public.chat_analisis_guardar((select id from pruebas.ids where clave = 'analisis'), '{}')$$, 'permission denied');
select pruebas.falla($$select * from public.chat_analisis$$, 'permission denied');

select pruebas.como_servicio();
select pruebas.ok((select c -> 'contenido' -> 'mensajes' -> 1 ->> 'texto' like 'Hoy a la tarde%' and c ->> 'cliente' = 'Cliente de A'
                          and c -> 'equipo' @> '[{"nombre": "Closer de A"}]' and c ->> 'empresa' is not null
                   from (select public.chat_analisis_contenido((select id from pruebas.ids where clave = 'analisis')) c) x),
  'el servidor recibe los mensajes y los nombres que tiene que reemplazar');

-- Guarda el resultado: atención a mejorar y lo legal en revisión.
select public.chat_analisis_guardar((select id from pruebas.ids where clave = 'analisis'), jsonb_build_object(
  'codigos', '[{"codigo":"AT2","intensidad":1},{"codigo":"AF1","intensidad":1},{"codigo":"CO1","intensidad":1},{"codigo":"PR1","intensidad":1},{"codigo":"CF1","intensidad":1}]'::jsonb,
  'detalle', jsonb_build_object(
    'lectura', 'El equipo prometió el acceso para la tarde y no aparece enviado.',
    'lectura_legal', 'Promete facturar el doble y el cliente está molesto.',
    'pautas', '["Mandar el acceso con la hora."]'::jsonb,
    'pautas_legales', '["Contar qué incluye en lugar de prometer resultados."]'::jsonb,
    'hallazgos', '[{"codigo":"AT2","cita":"Hoy a la tarde te lo mando"},{"codigo":"AF1","cita":"Hoy a la tarde te lo mando"},{"codigo":"CO1","cita":"Hoy a la tarde te lo mando"},{"codigo":"PR1","cita":"en 30 días facturás el doble seguro"},{"codigo":"CF1","cita":"estoy muy molesto"}]'::jsonb,
    'descartes', '[{"codigo":"AT1","motivo":"la cita no estaba en el chat"}]'::jsonb,
    'verificacion', '{"citas": 5}'::jsonb),
  'modelo', 'claude-opus-5-5', 'tokens_entrada', 1200, 'tokens_salida', 300));
select pruebas.ok((select (public.chat_analisis_guardar((select id from pruebas.ids where clave = 'analisis'), '{"codigos": []}') ->> 'ignorado') = 'listo'),
  'un análisis ya guardado no se pisa');

select pruebas.como_postgres();
select pruebas.ok((select estado = 'listo' and estado_legal = 'en_revision' and banda_atencion = 'a_mejorar' and puntos_atencion = 3
                          and banda_legal = 'alto' and reglas = '{A2,L2}' and detalle_cifrado is not null
                          and position(convert_to('facturás', 'UTF8') in detalle_cifrado) = 0
                          and retener_detalle_hasta = (select retener_contenido_hasta from public.interacciones where id = (select id from pruebas.ids where clave = 'chat'))
                   from public.chat_analisis where id = (select id from pruebas.ids where clave = 'analisis')),
  'queda listo, cifrado, con el vencimiento del chat y lo legal en revisión');

-- ---------------------------------------------------------------------
-- Quién ve qué: quien lidera ve la atención, no lo legal en revisión
-- ---------------------------------------------------------------------
select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok((select estado = 'listo' and banda_atencion = 'a_mejorar' and fallas = 2 and fortalezas = 1 and estado_legal = 'en_revision' and banda_legal is null
                   from public.chat_analisis_listado('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')
                   where analisis_id = (select id from pruebas.ids where clave = 'analisis')),
  'el titular ve la banda de atención en el listado, sin la legal');
select pruebas.ok((select r ->> 'banda_atencion' = 'a_mejorar' and not (r ->> 've_legal')::boolean and r ->> 'banda_legal' is null and r ->> 'puntos_legal' is null
                          and jsonb_array_length(r -> 'codigos') = 3 and not (r -> 'codigos' @> '[{"codigo":"PR1"}]')
                          and r -> 'reglas' = '["A2"]'
                          and r -> 'detalle' ->> 'lectura' like 'El equipo prometió%' and not (r -> 'detalle' ? 'lectura_legal')
                          and r -> 'detalle' ? 'pautas' and not (r -> 'detalle' ? 'pautas_legales')
                          and not (r -> 'detalle' ? 'descartes') and not (r -> 'detalle' ? 'verificacion')
                          and jsonb_array_length(r -> 'detalle' -> 'hallazgos') = 3 and r ->> 'modelo' is null
                   from (select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis')) r) x),
  'al abrirlo ve la atención y los compromisos, sin lo legal ni lo interno de FIRMA');
select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis'));
select pruebas.ok((select count(*) = 1 from public.registro_accesos where accion = 'lectura_analisis_chat' and actor_id = '00000000-0000-0000-0000-0000000000a1'),
  'la lectura queda en la bitácora una vez');
select pruebas.ok((select count(*) = 0 from public.chat_analisis_pendientes()), 'el titular no ve la cola de revisión de FIRMA');
select pruebas.falla($$select public.chat_analisis_corregir((select id from pruebas.ids where clave = 'analisis'), 'PR1', true, 'no aplica')$$, 'la hace FIRMA');
select pruebas.falla($$select public.chat_analisis_aprobar((select id from pruebas.ids where clave = 'analisis'))$$, 'la hace FIRMA');

-- La persona del chat, el resto del equipo y otra empresa no lo ven.
select pruebas.como('00000000-0000-0000-0000-0000000000a3');
select pruebas.falla($$select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis'))$$, 'no tenés acceso');
select pruebas.ok((select count(*) = 0 from public.chat_analisis_listado('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')),
  'la persona del chat no ve el análisis');
select pruebas.como('00000000-0000-0000-0000-0000000000a4');
select pruebas.falla($$select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis'))$$, 'no tenés acceso');
select pruebas.como('00000000-0000-0000-0000-0000000000b1');
select pruebas.falla($$select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis'))$$, 'no tenés acceso');
select pruebas.ok((select count(*) = 0 from public.chat_analisis_listado('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')),
  'otra empresa no ve el listado');
select pruebas.como_anonimo();
select pruebas.falla($$select public.chat_analisis_listado('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')$$, 'permission denied');

-- ---------------------------------------------------------------------
-- FIRMA revisa
-- ---------------------------------------------------------------------
select pruebas.como('00000000-0000-0000-0000-0000000000ad', 'aal2');
select pruebas.ok((select pendientes = 1 and primero = (select id from pruebas.ids where clave = 'analisis')
                   from public.chat_analisis_pendientes() where organizacion_id = 'aaaaaaaa-0000-0000-0000-000000000000'),
  'FIRMA ve la empresa con un chat en revisión');
select pruebas.ok((select (r ->> 've_legal')::boolean and jsonb_array_length(r -> 'codigos') = 5 and r ->> 'banda_legal' = 'alto'
                          and r -> 'detalle' ? 'lectura_legal' and r -> 'detalle' ? 'pautas_legales' and r -> 'detalle' ? 'descartes' and r ->> 'modelo' = 'claude-opus-5-5'
                   from (select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis')) r) x),
  'FIRMA ve todo, con lo legal y los descartes');

select pruebas.falla($$select public.chat_analisis_corregir((select id from pruebas.ids where clave = 'analisis'), 'CF1', true)$$, 'hace falta el motivo');
select pruebas.falla($$select public.chat_analisis_corregir((select id from pruebas.ids where clave = 'analisis'), 'CF9', true, 'no existe')$$, 'no está en el análisis');
select pruebas.ok((select r ->> 'banda_legal' = 'medio' and r -> 'reglas' = '["A2"]'
                   from (select public.chat_analisis_corregir((select id from pruebas.ids where clave = 'analisis'), 'CF1', true, 'Es una consulta, no una queja') r) x),
  'al descartar la queja deja de valer L2 y baja a medio');
select public.chat_analisis_aprobar((select id from pruebas.ids where clave = 'analisis'));
select pruebas.falla($$select public.chat_analisis_aprobar((select id from pruebas.ids where clave = 'analisis'))$$, 'en revisión');
select pruebas.falla($$select public.chat_analisis_corregir((select id from pruebas.ids where clave = 'analisis'), 'PR1', true, 'no aplica')$$, 'mientras está en revisión');
-- La atención se corrige también después de aprobado.
select pruebas.ok((select r ->> 'puntos_atencion' = '1' and r ->> 'banda_atencion' = 'a_mejorar'
                   from (select public.chat_analisis_corregir((select id from pruebas.ids where clave = 'analisis'), 'AT2', true, 'Sí respondió') r) x),
  'FIRMA corrige la atención y la base recalcula');
select pruebas.ok((select count(*) = 0 from public.chat_analisis_pendientes()), 'aprobado sale de la cola de revisión');
select pruebas.ok((select count(*) = 3 from public.registro_accesos where accion in ('analisis_chat_corregido', 'analisis_chat_aprobado')),
  'cada corrección y la aprobación quedan en la bitácora');

-- Aprobado, quien lidera ve lo legal, sin lo descartado.
select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok((select banda_legal = 'medio' and estado_legal = 'aprobado' and fallas = 1
                   from public.chat_analisis_listado('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')
                   where analisis_id = (select id from pruebas.ids where clave = 'analisis')),
  'aprobado, el listado muestra la banda legal');
select pruebas.ok((select (r ->> 've_legal')::boolean and r ->> 'banda_legal' = 'medio' and r -> 'detalle' ? 'lectura_legal' and r -> 'detalle' ? 'pautas_legales'
                          and r -> 'codigos' @> '[{"codigo":"PR1"}]' and not (r -> 'codigos' @> '[{"codigo":"CF1"}]') and not (r -> 'codigos' @> '[{"codigo":"AT2"}]')
                          and jsonb_array_length(r -> 'detalle' -> 'hallazgos') = 3 and r -> 'correcciones' = '[]'
                   from (select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis')) r) x),
  'y al abrirlo ve lo legal aprobado, sin lo que FIRMA descartó');

-- FIRMA descarta lo legal: queda el motivo y la atención sigue a la vista.
select pruebas.como('00000000-0000-0000-0000-0000000000ad', 'aal2');
select pruebas.falla($$select public.chat_analisis_descartar_legal((select id from pruebas.ids where clave = 'analisis'), '')$$, 'hace falta el motivo');
select public.chat_analisis_descartar_legal((select id from pruebas.ids where clave = 'analisis'), 'La promesa la corrigió el titular por mail');
select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok((select not (r ->> 've_legal')::boolean and r ->> 'estado_legal' = 'descartado' and r ->> 'motivo_legal' like 'La promesa%'
                          and r ->> 'banda_atencion' = 'a_mejorar' and not (r -> 'codigos' @> '[{"codigo":"PR1"}]')
                   from (select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis')) r) x),
  'descartado lo legal, quien lidera ve el motivo y la atención');

-- ---------------------------------------------------------------------
-- Errores: el trabajo fallido se informa y quien lidera lo vuelve a pedir
-- ---------------------------------------------------------------------
select pruebas.como_postgres();
update public.cola_trabajos set estado = 'fallido', terminado_en = now()
where clave_idempotencia = 'chat_analizar:' || (select id from pruebas.ids where clave = 'tramo');
select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok((select estado = 'error' from public.chat_analisis_listado('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')
                   where analisis_id = (select id from pruebas.ids where clave = 'tramo')), 'un trabajo agotado se informa como error');
select public.chat_analisis_solicitar((select interaccion_id from public.chat_analisis_listado('aaaaaaaa-0000-0000-0000-000000000000', '2026-01-01', '2027-01-01')
                                       where analisis_id = (select id from pruebas.ids where clave = 'tramo')));
select pruebas.como_postgres();
select pruebas.ok((select estado = 'reemplazado' from public.chat_analisis where id = (select id from pruebas.ids where clave = 'tramo'))
                  and (select count(*) = 1 from public.chat_analisis a join public.chat_analisis t on t.interaccion_id = a.interaccion_id
                       where t.id = (select id from pruebas.ids where clave = 'tramo') and a.estado = 'pendiente'),
  'pedirlo de nuevo reemplaza el que falló');

select pruebas.como_servicio();
select public.chat_analisis_error(a.id, 'La API no respondió') from public.chat_analisis a where a.estado = 'pendiente';
select pruebas.como_postgres();
select pruebas.ok((select count(*) = 1 from public.chat_analisis where estado = 'error' and error = 'La API no respondió'), 'el error queda guardado');

-- ---------------------------------------------------------------------
-- Calidad de la IA: la corrida del analizador apunta a su análisis
-- ---------------------------------------------------------------------
select pruebas.como_servicio();
insert into public.ia_corridas (agente, version_prompt, modelo, referencia_tabla, referencia_id)
values ('chat_analisis', 'v1', 'claude-opus-5-5', 'chat_analisis', (select id::text from pruebas.ids where clave = 'analisis'));
select pruebas.ok((select organizacion_id = 'aaaaaaaa-0000-0000-0000-000000000000' from public.ia_corridas where agente = 'chat_analisis'),
  'la corrida toma la empresa del análisis');
select pruebas.ok((select c ->> 'contenido' is not null from (select public.ia_contenido_chat((select id from pruebas.ids where clave = 'analisis')) c) x),
  'Calidad de la IA lee el chat de un análisis ya hecho');

-- ---------------------------------------------------------------------
-- Vencido el chat, vence el informe; borrado el chat, se borra el análisis
-- ---------------------------------------------------------------------
select pruebas.como_postgres();
update public.chat_analisis set retener_detalle_hasta = now() - interval '1 day' where id = (select id from pruebas.ids where clave = 'analisis');
select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok((select r -> 'detalle' = 'null' and (r ->> 'detalle_vencido')::boolean and r ->> 'banda_atencion' = 'a_mejorar'
                   from (select public.chat_analisis_leer((select id from pruebas.ids where clave = 'analisis')) r) x),
  'vencido, el informe no se lee pero la banda queda');

select public.chat_borrar((select id from pruebas.ids where clave = 'chat'));
select pruebas.como_postgres();
select pruebas.ok(not exists (select 1 from public.chat_analisis where interaccion_id = (select id from pruebas.ids where clave = 'chat')),
  'al borrar el chat se borra su análisis');
