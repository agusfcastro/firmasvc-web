-- =====================================================================
-- Ficha de ingreso (0084): la completa solo el titular, nadie más de su
-- empresa ni de otra la ve, el estado lo maneja el circuito, al enviar se
-- valida el orden de prioridades y el equipo, y FIRMA la aprueba o la
-- devuelve.
-- =====================================================================

-- El titular de A arranca su ficha.
select pruebas.como('00000000-0000-0000-0000-0000000000a1');
insert into public.fichas_ingreso (organizacion_id, respuestas)
values ('aaaaaaaa-0000-0000-0000-000000000000', '{"empresa": {"nombre_comercial": "Negocio A"}}');
select pruebas.ok((select estado from public.fichas_ingreso) = 'borrador', 'la ficha arranca en borrador');

-- No se puede escribir el estado ni el plan a mano.
do $$
begin
  update public.fichas_ingreso set estado = 'aprobada';
  raise exception 'FALLÓ: el titular se aprobó la ficha';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  update public.fichas_ingreso set plan_30_dias = 'Mío';
  raise exception 'FALLÓ: el titular escribió el plan';
exception when insufficient_privilege then null;
end $$;

-- El portal guarda cambiando y, si no existe, creando. Un upsert de PostgREST reescribe
-- organizacion_id, que no se puede cambiar, y la base lo rechaza entero (ingresoDatos.ts).
update public.fichas_ingreso set respuestas = respuestas || '{"preocupacion": "Prueba"}'::jsonb
 where organizacion_id = 'aaaaaaaa-0000-0000-0000-000000000000';
select pruebas.ok((select respuestas ->> 'preocupacion' = 'Prueba' from public.fichas_ingreso), 'el titular guarda cambios sin tocar la empresa');
do $$
begin
  insert into public.fichas_ingreso (organizacion_id, respuestas) values ('aaaaaaaa-0000-0000-0000-000000000000', '{}')
  on conflict (organizacion_id) do update set organizacion_id = excluded.organizacion_id, respuestas = excluded.respuestas;
  raise exception 'FALLÓ: un upsert que reescribe la empresa pasó';
exception when insufficient_privilege then null;
end $$;

-- No arranca la ficha de otra empresa.
do $$
begin
  insert into public.fichas_ingreso (organizacion_id) values ('bbbbbbbb-0000-0000-0000-000000000000');
  raise exception 'FALLÓ: el titular de A creó la ficha de B';
exception when insufficient_privilege then null;
end $$;

-- Sin decir si tiene sociedad, o sin ordenar todas las áreas, no se envía.
do $$
begin
  perform public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
  raise exception 'FALLÓ: se envió sin decir si tiene sociedad';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;

update public.fichas_ingreso set tiene_sociedad = 'no', prioridades = array['clientes', 'equipo', 'marca'];
do $$
begin
  perform public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
  raise exception 'FALLÓ: se envió con prioridades incompletas';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;

-- Con sociedad, Sociedad sale sola del orden.
update public.fichas_ingreso set tiene_sociedad = 'si', prioridades = array['sociedad', 'equipo', 'clientes', 'servicio', 'marca'];
select pruebas.ok((select prioridades from public.fichas_ingreso) = array['equipo', 'clientes', 'servicio', 'marca'], 'con sociedad, Sociedad sale del orden');

-- Un mail repetido en el equipo frena el envío.
update public.fichas_ingreso set respuestas = respuestas || '{"equipo": [
  {"nombre": "Ana", "email": "ana@a.test", "rol": "closer"},
  {"nombre": "Ana bis", "email": "ANA@a.test", "rol": "setter"}]}'::jsonb;
do $$
begin
  perform public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
  raise exception 'FALLÓ: se envió con un mail repetido';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;

-- Un rol «otro» necesita decir qué hace.
update public.fichas_ingreso set respuestas = respuestas || '{"equipo": [{"nombre": "Juan", "email": "juan@a.test", "rol": "otro"}]}'::jsonb;
do $$
begin
  perform public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
  raise exception 'FALLÓ: se envió un rol otro sin cargo';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;

update public.fichas_ingreso set respuestas = respuestas || '{"equipo": [
  {"nombre": "Ana", "email": "ana@a.test", "rol": "closer", "whatsapp": "+54 9 11 1234-5678"},
  {"nombre": "Juan", "email": "juan@a.test", "rol": "otro", "cargo": "Editor de video"}]}'::jsonb;

-- Un archivo va en la carpeta de su empresa.
insert into public.ficha_ingreso_archivos (organizacion_id, tipo, ruta, nombre)
values ('aaaaaaaa-0000-0000-0000-000000000000', 'sociedad', 'aaaaaaaa-0000-0000-0000-000000000000/articles.pdf', 'articles.pdf');
do $$
begin
  insert into public.ficha_ingreso_archivos (organizacion_id, tipo, ruta, nombre)
  values ('aaaaaaaa-0000-0000-0000-000000000000', 'sociedad', 'bbbbbbbb-0000-0000-0000-000000000000/x.pdf', 'x.pdf');
  raise exception 'FALLÓ: un archivo quedó en la carpeta de otra empresa';
exception when check_violation then null;
end $$;
select pruebas.ok((select subido_por from public.ficha_ingreso_archivos) = '00000000-0000-0000-0000-0000000000a1', 'el archivo queda a nombre de quien lo subió');

-- Sin contar qué vende y qué incluye, no se envía: con eso se arma el contrato de servicio (0085).
do $$
begin
  perform public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
  raise exception 'FALLÓ: se envió sin contar el servicio';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;
update public.fichas_ingreso set respuestas = respuestas || '{"servicio": {"que_vende": "Mentoría de 12 semanas"}}'::jsonb;
do $$
begin
  perform public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
  raise exception 'FALLÓ: se envió sin contar qué incluye';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;
update public.fichas_ingreso set respuestas = respuestas || '{"servicio": {"que_vende": "Mentoría de 12 semanas", "incluye": "Una llamada por semana"}}'::jsonb;

-- El material del servicio se sube con su tipo (0085).
insert into public.ficha_ingreso_archivos (organizacion_id, tipo, ruta, nombre)
values ('aaaaaaaa-0000-0000-0000-000000000000', 'material', 'aaaaaaaa-0000-0000-0000-000000000000/temario.pptx', 'temario.pptx');

-- El WhatsApp del equipo es opcional, pero si está tiene que ser un número.
update public.fichas_ingreso set respuestas = respuestas || '{"equipo": [{"nombre": "Ana", "email": "ana@a.test", "rol": "closer", "whatsapp": "mi celu"}]}'::jsonb;
do $$
begin
  perform public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
  raise exception 'FALLÓ: se envió un WhatsApp que no es un número';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
  if sqlerrm not like '%WhatsApp%' then raise exception 'FALLÓ: el WhatsApp no se revisó (%)', sqlerrm; end if;
end $$;
update public.fichas_ingreso set respuestas = respuestas || '{"equipo": [
  {"nombre": "Ana", "email": "ana@a.test", "rol": "closer", "whatsapp": "+54 9 11 1234-5678"},
  {"nombre": "Juan", "email": "juan@a.test", "rol": "otro", "cargo": "Editor de video"}]}'::jsonb;

-- Ahora sí se envía.
select public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
select pruebas.ok((select estado = 'enviada' and enviada_por = '00000000-0000-0000-0000-0000000000a1' from public.fichas_ingreso), 'la ficha queda enviada');

-- Enviada, ya no se cambia ni se le suman o borran archivos.
update public.fichas_ingreso set respuestas = '{}';
select pruebas.ok((select respuestas ->> 'empresa' is not null from public.fichas_ingreso), 'enviada, el titular ya no la cambia');
do $$
begin
  insert into public.ficha_ingreso_archivos (organizacion_id, tipo, ruta, nombre)
  values ('aaaaaaaa-0000-0000-0000-000000000000', 'otro', 'aaaaaaaa-0000-0000-0000-000000000000/tarde.pdf', 'tarde.pdf');
  raise exception 'FALLÓ: se sumó un archivo a una ficha enviada';
exception when insufficient_privilege then null;
end $$;
delete from public.ficha_ingreso_archivos;
select pruebas.ok((select count(*) from public.ficha_ingreso_archivos) = 2, 'enviada, no se borran sus archivos');

-- El resto de la empresa y la otra empresa no la ven.
select pruebas.como('00000000-0000-0000-0000-0000000000a2');
select pruebas.ok((select count(*) from public.fichas_ingreso) = 0, 'el CSM no ve la ficha');
select pruebas.ok((select count(*) from public.ficha_ingreso_archivos) = 0, 'el CSM no ve los archivos');
select pruebas.como('00000000-0000-0000-0000-0000000000b1');
select pruebas.ok((select count(*) from public.fichas_ingreso) = 0, 'B no ve la ficha de A');
do $$
begin
  perform public.ficha_ingreso_revisar('aaaaaaaa-0000-0000-0000-000000000000', 'aprobar', 'Plan de treinta días');
  raise exception 'FALLÓ: un titular aprobó una ficha';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;

-- Sin el segundo factor, FIRMA no la ve.
select pruebas.como('00000000-0000-0000-0000-0000000000ad');
select pruebas.ok((select count(*) from public.fichas_ingreso) = 0, 'FIRMA sin segundo factor no ve fichas');

-- FIRMA la devuelve con una nota y el titular la puede corregir.
select pruebas.como('00000000-0000-0000-0000-0000000000ad', 'aal2');
select pruebas.ok((select count(*) from public.fichas_ingreso) = 1, 'FIRMA ve la ficha');
select pruebas.ok((select count(*) from public.ficha_ingreso_archivos) = 2, 'FIRMA ve los archivos');
select public.ficha_ingreso_revisar('aaaaaaaa-0000-0000-0000-000000000000', 'devolver', 'Falta el link de la landing.');
select pruebas.ok((select estado = 'borrador' and nota_firma is not null from public.fichas_ingreso), 'devuelta, vuelve a borrador con la nota');

select pruebas.como('00000000-0000-0000-0000-0000000000a1');
update public.fichas_ingreso set respuestas = respuestas || '{"enlaces": [{"url": "https://a.test"}]}'::jsonb;
select public.ficha_ingreso_enviar('aaaaaaaa-0000-0000-0000-000000000000');
select pruebas.ok((select estado = 'enviada' and nota_firma is null from public.fichas_ingreso), 'corregida, se vuelve a enviar');
select pruebas.ok((select plan_30_dias is null from public.fichas_ingreso), 'el titular no ve un plan antes de la aprobación');

-- FIRMA la aprueba con el plan.
select pruebas.como('00000000-0000-0000-0000-0000000000ad', 'aal2');
do $$
begin
  perform public.ficha_ingreso_revisar('aaaaaaaa-0000-0000-0000-000000000000', 'aprobar', '');
  raise exception 'FALLÓ: se aprobó sin plan';
exception when raise_exception then
  if sqlerrm like 'FALLÓ%' then raise; end if;
end $$;
select public.ficha_ingreso_revisar('aaaaaaaa-0000-0000-0000-000000000000', 'aprobar', 'Semana 1: contratos con el equipo.');
select pruebas.como('00000000-0000-0000-0000-0000000000a1');
select pruebas.ok((select estado = 'aprobada' and plan_30_dias like 'Semana 1%' from public.fichas_ingreso), 'aprobada, el titular ve el plan');

-- Sin sesión no se ve nada.
select pruebas.como_anonimo();
do $$
begin
  perform count(*) from public.fichas_ingreso;
  raise exception 'FALLÓ: alguien sin sesión leyó fichas';
exception when insufficient_privilege then null;
end $$;
