-- =====================================================================
-- 0086: el contrato del cliente del CRM se edita desde la ficha.
-- El servidor guarda el Word completado con el modelo (firmas/crm/<cliente>/
-- contrato.docx). Desde la ficha se edita como los Word de los asuntos:
-- Guardar borrador deja contrato-borrador.docx al lado y Publicar lo
-- convierte en el contrato y rehace el PDF que se manda a firmar.
-- Generar de nuevo vuelve al modelo y tira la edición.
-- Se puede correr más de una vez en Supabase › SQL Editor.
-- =====================================================================

alter table public.crm_contratos_firma add column if not exists word_ruta text;
alter table public.crm_contratos_firma add column if not exists borrador_ruta text;
alter table public.crm_contratos_firma add column if not exists borrador_en timestamptz;
alter table public.crm_contratos_firma add column if not exists borrador_por uuid references auth.users (id) on delete set null;
alter table public.crm_contratos_firma add column if not exists editado_en timestamptz;
alter table public.crm_contratos_firma add column if not exists editado_por uuid references auth.users (id) on delete set null;

-- El bucket de la firma acepta también el Word. Lo sube y lo lee solo el
-- servidor; el navegador lo abre con un enlace corto.
update storage.buckets
   set allowed_mime_types = array_append(allowed_mime_types, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
 where id = 'firmas'
   and allowed_mime_types is not null
   and not ('application/vnd.openxmlformats-officedocument.wordprocessingml.document' = any (allowed_mime_types));
