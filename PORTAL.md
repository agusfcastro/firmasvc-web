# Portal de clientes FIRMA · Puesta en marcha del módulo 1

Accesos, roles, panel de administración y registro de ingresos. Se hace una sola vez y lleva unos 30 minutos.

## 1. Crear el proyecto en Supabase

1. Entrá a supabase.com con agustin@firmasvc.com y creá un proyecto llamado `firma-portal`. Región São Paulo (sa-east-1), la más cercana.
2. Guardá la contraseña de la base en tu gestor de contraseñas. No la vas a usar a diario.

## 2. Crear las tablas y los permisos

1. En Supabase abrí **SQL Editor › New query**.
2. Pegá todo el contenido de `supabase/migrations/0001_portal_accesos.sql` y apretá **Run**.

## 3. Configurar el login

En **Authentication › Sign In / Providers**

1. Desactivá **Allow new users to sign up**. El acceso es solo por invitación.
2. Dejá activo **Email**. Activá **Secure password change**.
3. En **Authentication › Policies** (o Password settings) poné mínimo 10 caracteres con letras y números.

En **Authentication › URL Configuration**

1. Site URL `https://firmasvc.com`
2. Redirect URLs agregá `https://www.firmasvc.com/portal/clave`, `https://firmasvc.com/portal/clave` y `http://localhost:3000/portal/clave`

## 4. Mails con la marca de FIRMA

Los mails del portal y de la firma electrónica salen por Resend con una sola plantilla, la de `api/_lib/mail.ts`. Van en negro, como el portal y los posteos de @agustin.legales. Cabecera tinta con el logo claro, la sección en pastilla y el título en Archivo pesada con la frase clave resaltada. Abajo el cuerpo blanco con bordes redondeados, el botón tinta y, en los mails que FIRMA le manda a sus clientes, tu foto y tu firma.

La plantilla arma cada mail con piezas fijas, así todos se leen igual. `parrafos` para el texto, `cita` para lo que escribió otra persona, `datos` para filas como Vence o Estado, `codigo` para el código de firma, `bloques` para listas y `boton` para la acción. `resalte` dice qué parte del título va en el bloque claro y `firma` suma tu foto. Los de firma electrónica no la llevan, porque muchas veces los manda otra empresa.

El logo, la foto y la fuente se cargan desde `https://www.firmasvc.com/mail/` (`firma-lockup-claro.png`, `agustin.jpg` y `archivo.woff2`). Apple Mail y Outlook para Mac muestran Archivo; Gmail y el resto usan Helvetica o Arial, con el mismo diseño. `firma-lockup.png` queda para los mails viejos que ya están en las bandejas.

**Qué sale por dónde**

| Mail | Sale por | Plantilla |
|---|---|---|
| Invitación al portal | Resend, desde `api/admin/usuarios.ts` | La de FIRMA, automática |
| Reenviar acceso, desde Usuarios | Resend, desde `api/admin/usuarios.ts` | La de FIRMA, automática |
| Firma electrónica: invitación, código, recordatorio, firmado, rechazado y anulado | Resend, desde `api/firma` | La de FIRMA, automática |
| «Olvidé mi contraseña», desde la pantalla de ingreso | Resend, desde `api/portal/recuperar.ts` | La de FIRMA, automática |
| Avisos de asuntos y documentos nuevos | Resend, desde `api/portal/avisos.ts` | La de FIRMA, automática |
| Alertas de vencimientos y mail de los lunes | Resend, desde `api/portal/resumen.ts` | La de FIRMA, automática |

**1. Resend**

1. En resend.com verificá el dominio `firmasvc.com` y creá una API key con permiso de envío.
2. En Vercel cargá `RESEND_API_KEY`. Opcionales: `PORTAL_MAIL_DIRECCION` (remitente de las invitaciones, por defecto `portal@firmasvc.com`) y `FIRMA_MAIL_DIRECCION` (remitente de la firma electrónica, por defecto `firmas@firmasvc.com`).

Sin `RESEND_API_KEY`, las invitaciones vuelven a salir por el servidor de Supabase, sin la marca. Si Resend rechaza un mail, la cuenta se crea igual y el panel muestra el enlace para mandarlo por WhatsApp.

**2. Supabase, solo como respaldo**

Con `RESEND_API_KEY` cargada, Supabase no manda ningún mail del portal. Solo los manda si falta esa variable o si la función de Vercel no responde. El servidor de mails que trae Supabase manda muy pocos por hora y suele caer en spam; si querés tener el respaldo con la marca, en **Authentication › Emails › SMTP Settings** cargá el de Resend:

| Campo | Valor |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | la API key de Resend |
| Sender email | `portal@firmasvc.com` |
| Sender name | `FIRMA` |

Después, en **Authentication › Emails › Templates › Reset password**, poné el asunto `Elegí tu contraseña nueva del portal de FIRMA` y pegá este HTML.

```html
<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>Elegí tu contraseña nueva.</title>
<style>
@font-face{font-family:'Archivo';font-style:normal;font-weight:100 900;font-stretch:62% 125%;font-display:swap;src:url(https://www.firmasvc.com/mail/archivo.woff2) format('woff2')}
@media (max-width:620px){.m-afuera{padding:16px 8px 28px!important}.m-caja{padding-left:24px!important;padding-right:24px!important}.m-titulo{font-size:28px!important}}
</style></head>
<body style="margin:0;padding:0;background:#F5F3EC">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">Tu enlace para elegir una contraseña nueva.&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F5F3EC" style="background:#F5F3EC"><tr><td class="m-afuera" align="center" style="padding:36px 16px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td class="m-caja" bgcolor="#1B1F1B" style="background:#1B1F1B;border-radius:24px 24px 0 0;padding:32px 40px 40px">
<img src="https://www.firmasvc.com/mail/firma-lockup-claro.png" width="188" height="43" alt="firma · Castro &amp; Partners Legal Consulting" style="display:block;border:0;width:188px;height:auto;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:24px;font-weight:800;color:#F5F3EC">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:32px 0 0"><tr><td bgcolor="#F5F3EC" style="background:#F5F3EC;border-radius:999px;padding:7px 13px 6px;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:11px;line-height:1;font-weight:600;letter-spacing:.16em;text-transform:uppercase;font-stretch:125%;color:#1B1F1B;white-space:nowrap">Portal de clientes</td></tr></table>
<h1 class="m-titulo" style="margin:18px 0 0;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:34px;line-height:1.14;font-weight:800;letter-spacing:-.02em;color:#F5F3EC">Elegí tu <span style="background:#F5F3EC;color:#1B1F1B;padding:0 6px 2px;white-space:nowrap">contraseña nueva.</span></h1>
</td></tr>
<tr><td class="m-caja" bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:0 0 24px 24px;padding:36px 40px 40px">
<p style="margin:0 0 16px;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:16px;line-height:1.6;color:#1B1F1B">Hola.</p><p style="margin:0 0 16px;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:16px;line-height:1.6;color:#1B1F1B">Te mandamos un enlace para elegir una contraseña nueva en el portal de clientes de FIRMA. Tocá el botón, elegila y entrás.</p><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0"><tr><td bgcolor="#1B1F1B" style="background:#1B1F1B;border-radius:12px">
<a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:16px 24px;border-radius:12px;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:15px;line-height:1;font-weight:600;color:#F5F3EC;text-decoration:none">Elegir contraseña nueva&nbsp;&rarr;</a>
</td></tr></table>
<p style="margin:14px 0 0;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:12px;line-height:1.5;color:#6B6553">Si el botón no funciona, copiá este enlace en el navegador.<br><a href="{{ .ConfirmationURL }}" style="color:#1B1F1B;word-break:break-all">{{ .ConfirmationURL }}</a></p><p style="margin:24px 0 0;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:13px;line-height:1.55;color:#6B6553">El enlace es personal, vence en 24 horas y se usa una sola vez. Si no lo esperabas, ignorá este mail y tu contraseña sigue igual.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:32px 0 0"><tr><td style="padding-top:24px;border-top:1px solid #EEECE5">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="48" valign="middle"><img src="https://www.firmasvc.com/mail/agustin.jpg" width="48" height="48" alt="" style="display:block;width:48px;height:48px;border:0;border-radius:24px"></td>
<td valign="middle" style="padding-left:14px"><p style="margin:0;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:15px;line-height:1.3;font-weight:700;color:#1B1F1B">Agustín Castro</p><p style="margin:2px 0 0;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:13px;line-height:1.3;color:#6B6553">Abogado (UBA) · FIRMA</p></td>
</tr></table>
</td></tr></table>
</td></tr>
<tr><td class="m-caja" style="padding:24px 40px 0">
<p style="margin:0;font-family:'Archivo', 'Helvetica Neue', Helvetica, Arial, sans-serif;font-size:12px;line-height:1.6;color:#6B6553">FIRMA · Castro &amp; Partners Legal Consulting · <a href="https://www.firmasvc.com" style="color:#6B6553;text-decoration:underline">firmasvc.com</a><br>Información confidencial, alcanzada por el secreto profesional.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>
```

La plantilla **Invite user** de Supabase solo se usa si falta `RESEND_API_KEY`.

## 5. Crear tu usuario admin

1. **Authentication › Users › Add user › Create new user** con agustin@firmasvc.com y una contraseña fuerte. Marcá **Auto Confirm User**.
2. En **SQL Editor** ejecutá `supabase/primer_admin.sql`.

## 6. Variables en Vercel

En **Project Settings › API** de Supabase copiá la URL, la clave `anon` y la clave `service_role`. Después, en Vercel, **Settings › Environment Variables** cargá estas cinco para Production y Preview.

| Variable | Valor |
|---|---|
| `VITE_SUPABASE_URL` | URL del proyecto |
| `VITE_SUPABASE_ANON_KEY` | clave anon |
| `SUPABASE_URL` | URL del proyecto |
| `SUPABASE_SERVICE_ROLE_KEY` | clave service_role |
| `PORTAL_URL` | `https://www.firmasvc.com`, con www |

**La clave service_role da control total sobre la base. Nunca la pongas con prefijo VITE_, ni en el código, ni en un chat.**

Después hacé un redeploy. Para probar en tu compu copiá `.env.example` como `.env.local` y completalo.

## 7. Uso diario

Entrá a `firmasvc.com/portal`.

1. **Clientes** para dar de alta cada empresa, con su logo.
2. **Usuarios › Invitar usuario** con mail, nombre, rol, cliente y áreas. A la persona le llega el mail y define su contraseña. Si el mail no sale, la cuenta se crea igual y el panel muestra el enlace de acceso para copiarlo y mandarlo por WhatsApp. Si marcás **No mandar mail**, va directo al enlace.
3. Para cortar el acceso de alguien usá **Desactivar**. Queda bloqueado de inmediato y su historial se conserva.
4. Si alguien perdió el mail o la contraseña, **Reenviar acceso** se lo manda por mail y **Copiar enlace** te lo da para mandarlo vos. Cada enlace vence en 24 horas y se usa una sola vez.
5. **Registro de accesos** muestra quién ingresó y quién cambió permisos.

### Roles

| Rol | Qué ve |
|---|---|
| Admin FIRMA | Todo, de todos los clientes, y el panel de administración |
| Titular | Todo lo de su empresa, incluida la administración: equipo, pagos y servicios |
| Account Manager | Todo menos la administración de la empresa. Si le marcás áreas, los documentos se limitan a esas. Por dentro el rol se llama `csm`; en pantalla dice Account Manager desde la 0078 |
| Closer | CRM y agenda, sin casos de conflicto. De documentos, solo protocolos y formación |
| Setter | Solo protocolos y formación |

Las cuentas viejas con rol Miembro del equipo funcionan como Account Manager. Para que rijan estos roles corré `supabase/migrations/0012_roles_equipo.sql` en **SQL Editor**. Un documento cuenta como protocolo o formación cuando tiene marcada esa casilla en **Administración › Documentos**; la migración la marca sola en los protocolos que ya estaban.

Los permisos los aplica la base de datos. Aunque alguien manipule la página, un cliente no puede leer datos de otro.

### Verificación en dos pasos

Las cuentas Admin FIRMA, además de la contraseña, piden el código de 6 números de una app autenticadora (Google Authenticator, 1Password o similar). La primera vez que un admin entra, el portal le muestra un QR para registrar la app; después pide el código en cada ingreso. Con la contraseña sola una cuenta admin no ve nada: no lo deja el portal, ni la API, ni la base.

Puesta en marcha, en este orden:

1. En Supabase, **Authentication › Multi-Factor** (o **Sign In / Providers › Multi-Factor**), revisá que **TOTP** esté habilitado. Viene habilitado de fábrica.
2. Con el código desplegado, cada admin entra al portal y registra su app.
3. Recién entonces corré `supabase/migrations/0033_mfa_admin.sql` en **SQL Editor**. Hace que la base exija el segundo factor para los permisos de admin. Si la corrés antes de desplegar el código, los admins se quedan sin permisos en la base hasta que el portal tenga la pantalla del código.

Si un admin pierde el celular: en Supabase, **Authentication › Users**, abrí su usuario y borrá el factor en **Multi-Factor**. Al volver a entrar le pide registrar la app de nuevo. Guardá la clave de texto que muestra el alta, debajo del QR, en un lugar seguro: con ella podés cargar la app en otro celular.

## Archivos del módulo

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0001_portal_accesos.sql` | Tablas, roles y permisos |
| `supabase/migrations/0033_mfa_admin.sql` | Los permisos de admin piden la verificación en dos pasos |
| `supabase/primer_admin.sql` | Alta de tu usuario admin |
| `api/admin/usuarios.ts` | Invitar, editar, activar y desactivar (servidor) |
| `components/portal/` | Pantallas del portal y del panel |
| `vercel.json` | Excluye `/api` del rewrite y marca `/portal` como no indexable |

## Módulo Documentos

Contratos de servicio, contratos con el equipo y otros documentos, en `firmasvc.com/portal/documentos`.

### Puesta en marcha

1. En Supabase abrí **SQL Editor › New query**, pegá todo `supabase/migrations/0005_documentos.sql` y apretá **Run**. Crea la tabla, los permisos y el espacio privado para los archivos.
2. En **Storage** fijate que aparezca el bucket `documentos` como privado. No lo hagas público.

### Uso

1. **Administración › Documentos › Nuevo documento**.
2. Elegí la sección, para quién es (todos los clientes o uno solo) y subí el archivo o pegá el enlace.
3. **Quién lo ve dentro de la empresa** limita el documento a ciertas áreas. Sin áreas lo ve todo el equipo y el titular ve todo siempre. Los contratos con el equipo arrancan reservados a Dirección.
4. Para actualizar un modelo editalo, subí el archivo nuevo y cambiá la versión. El cliente ve la fecha de actualización y el archivo anterior se borra.
5. **Visible en el portal** apagado lo saca de la vista del cliente sin borrarlo.

Cada descarga de un cliente queda en **Registro de accesos**. Formatos admitidos Word, PDF, Excel, PowerPoint, ODT y RTF, hasta 25 MB. Los archivos se bajan con enlaces que vencen en un minuto.

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0005_documentos.sql` | Tabla, permisos, bucket privado y registro de descargas |
| `components/portal/Documentos.tsx` | Vista del cliente con las tres secciones |
| `components/portal/admin/Documentos.tsx` | Carga, reemplazo y visibilidad desde Administración |
| `components/portal/descargas.ts` | Secciones, formatos y descargas |

## ZapSign, retirado

Los contratos del CRM se firman con la firma electrónica propia (ver *Contratos del CRM con firma electrónica*). La integración con ZapSign se sacó del portal en octubre de 2026 sin haber llegado a usarse. En la base quedan, vacías y sin uso, la tabla `zapsign_cuentas` y las columnas de la migración 0006.

## Firma electrónica propia

Sistema de firma propio, sin proveedores externos. Desde `firmasvc.com/portal/firmas` se sube un PDF, se cargan los firmantes y cada uno firma desde el mail. Al final todos reciben el PDF firmado, con una constancia de firma al final y el código de verificación en el pie de cada hoja.

Lo usan FIRMA, los titulares y los CSM. El titular ve todos los envíos de su empresa. El CSM, los que mandó él. Closer y setter no ven la sección.

### Cómo funciona

1. Quien envía sube el PDF, le pone título, plazo (3 a 90 días) y firmantes. Puede elegir que firmen en orden. FIRMA puede mandar a nombre propio o de un cliente.
2. El servidor valida el PDF, calcula su SHA-256 y lo guarda en el bucket privado `firmas`. A partir de ahí no se toca.
3. Cada firmante recibe un mail con su enlace personal (`/firmar/...`). El enlace es un sello HMAC y no se guarda en la base. Todo pasa en la web: el documento se ve hoja por hoja dentro de la página (pdf.js), sin abrirlo en el visor del navegador ni descargarlo, y se firma desde una barra fija abajo. Solo cuando firmaron todos aparece el botón para guardar una copia del PDF firmado.
4. Para firmar pide un código de 6 números que le llega al mail. Vence en 10 minutos, admite 5 intentos y como mucho 8 envíos. Validado, tiene media hora para firmar.
5. Firma dibujando o escribiendo su nombre, completa su documento si se lo piden y acepta el texto de consentimiento. Se guardan la imagen y su hash, la IP, el dispositivo y la hora.
6. Cuando firman todos, el servidor arma el PDF final: el original intacto, el pie con el código en cada hoja y la constancia con los datos del envío, cada firmante con su firma y el registro completo de eventos. Calcula su SHA-256 y lo manda adjunto a todos.
7. Cualquiera verifica un documento en `firmasvc.com/verificar`, subiendo el PDF (el hash se calcula en el navegador) o con el código.

### Por mail o por enlace

Al crear el envío (o al tocar **Mandar a firmar** en la ficha del CRM) se elige cómo les llega:

- **Por mail.** Lo de arriba: cada firmante recibe la invitación y confirma con el código.
- **Compartir el enlace.** No sale ningún mail. En la ficha del envío quien lo mandó copia el enlace de cada firmante y se lo pasa, por ejemplo en la llamada de onboarding. Se firma **sin código**, así que el enlace tiene que llegarle solo a esa persona. No hay recordatorios automáticos. El botón de reenviar le manda igual el enlace por mail si hace falta. La constancia del PDF firmado dice que el enlace lo entregó quien envió, sin código. La copia final del PDF firmado sí sale por mail a todos.

Necesita la migración `0027_firma_por_enlace.sql`. Sin ella, los envíos por mail siguen funcionando y los por enlace fallan al crearse.

Si alguien rechaza, el envío se cierra y avisa a quien lo mandó. Quien envía puede anular, reenviar el mail, copiar los enlaces para mandarlos por WhatsApp y descargar el original o el firmado.

### Registro de eventos

Cada paso queda en `firma_eventos`: creación, mails, aperturas, códigos pedidos, validados y fallidos, firmas, rechazos, anulaciones, descargas y el armado del PDF. Cada evento guarda el hash del anterior del mismo envío y la base no deja editarlos ni borrarlos. La ficha del envío y la página de verificación recalculan la cadena y avisan si no cierra.

### Puesta en marcha

1. En Supabase corré `supabase/migrations/0010_firma_electronica.sql` en **SQL Editor**. Crea las tablas, el registro encadenado y el bucket privado `firmas`.
2. En Resend verificá el dominio `firmasvc.com` (si ya lo usás para los mails del portal, está hecho) y creá una API key con permiso de envío.
3. En Vercel sumá estas variables y volvé a desplegar.

| Variable | Valor |
|---|---|
| `RESEND_API_KEY` | La API key de Resend. Sin ella el envío se crea igual, pero nadie puede pedir el código para firmar |
| `FIRMA_MAIL_DIRECCION` | Opcional. Remitente de los mails, por defecto `firmas@firmasvc.com` |
| `FIRMA_CLAVE_FIRMAS` | Obligatoria. Una clave larga al azar para los enlaces y los códigos (`openssl rand -hex 32`). Sin ella la firma electrónica no funciona. Cambiarla invalida los enlaces que estén en curso |
| `CRON_SECRET` | Una clave larga al azar. Vercel la manda sola a la tarea diaria |

4. La tarea diaria ya está en `vercel.json` (todos los días a las 10, hora de Buenos Aires). Vence los envíos con el plazo cumplido, manda un recordatorio a quien no firmó cada tres días y reintenta los PDF firmados que no se pudieron armar.

### Reglas

- Solo PDF, hasta 15 MB, sin contraseña. Hasta 20 firmantes por envío, cada uno con su propio mail.
- El PDF original no cambia nunca. El final se arma sobre una copia y antes se comprueba el hash del original y de cada firma.
- Un envío firmado por todos no vence aunque el armado del PDF falle. FIRMA lo reintenta desde la ficha o lo hace la tarea diaria.
- Los códigos se guardan solo como hash y nunca llegan al navegador. Tampoco la versión del enlace.
- Recordatorios a mano, como mucho uno cada media hora por firmante.
- Hoy la firma va en la constancia del final, no en una posición dentro del documento.

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0010_firma_electronica.sql` | Envíos, firmantes, registro encadenado, permisos y bucket |
| `supabase/migrations/0027_firma_por_enlace.sql` | Columna `entrega` (mail o enlace) de cada envío |
| `api/firma/sobres.ts` | Crear, enlaces, recordar, anular y descargar, con la sesión del portal |
| `api/firma/firmar.ts` | Lado del firmante, armado del PDF, verificación pública y tarea diaria |
| `components/portal/firmas/` | Sección Firma electrónica del portal |
| `components/firma/FirmarApp.tsx` | Página pública para firmar |
| `components/firma/Verificar.tsx` | Página pública de verificación |

## Casos de conflicto

Registro de reclamos y pedidos de reembolso de cada cliente final, en `firmasvc.com/portal/crm/casos`. Con esos casos el CRM calcula los indicadores del tablero del protocolo de conflictos (`/protocolo-conflictos`).

### Puesta en marcha

1. En Supabase corré `supabase/migrations/0007_crm_casos.sql` en **SQL Editor**. Crea la tabla `crm_casos` con sus reglas, su historial y sus permisos. Se puede correr más de una vez.
2. No hacen falta variables nuevas.

### Uso

1. En el listado del CRM, **Casos de conflicto** abre el tablero y el registro, con todo el historial. El número rojo del botón son los casos en curso.
2. **Nuevo caso** abre el formulario. En la ficha de cada cliente, **Abrir un caso** lo abre con ese cliente elegido, y debajo del plan de pagos se listan sus casos.
3. Cada caso lleva apertura, causa, canal, monto reclamado, etapa, semáforo de la compuerta legal, derivación a legales y contracargo. Para cerrarlo se pasa a la etapa Cerrado con la decisión, la fecha de cierre y el monto concedido.
4. No hay corte por mes: indicadores y registro son históricos. **Mostrar** elige cuántos casos se ven por página (10, 20 o 30), con **Anteriores** y **Siguientes**.
5. **Eliminar caso** borra también su asunto de Estado de asuntos, con su chat, su bitácora y sus documentos. La baja queda en el historial del cliente. Requiere `0026_borrar_caso_y_asunto.sql`, que además borra los asuntos de reembolso que quedaron sin caso.

### Indicadores

| Indicador | Cálculo |
|---|---|
| Abiertos hoy | Casos en curso hoy |
| Reclamos cada 100 ventas | Casos abiertos sobre clientes dados de alta en el CRM, por cien |
| Resueltos antes de legales | Cerrados sin derivación sobre el total de cerrados |
| Tiempo medio de resolución | Días entre apertura y cierre de los cerrados |
| Costo de concesiones | Monto concedido en los cerrados sobre el monto total de las altas. Con más de una moneda se calcula por moneda, sin convertir |
| Contracargos | Casos con contracargo y porcentaje ganado sobre los recibidos |
| Causas raíz | Casos por causa, de mayor a menor |

### Reglas

1. La empresa ve, carga y edita sus casos. Borran solo el titular y FIRMA. Nadie ve casos de otra empresa.
2. La organización del caso es siempre la del cliente y los montos van en la moneda del cliente.
3. Un caso cerrado tiene decisión y fecha de cierre, que no puede ser anterior a la apertura. Uno abierto no lleva fecha de cierre. El resultado del contracargo solo se carga si hubo contracargo.
4. Un caso en legales o en difusión pública queda marcado como derivado a legales.
5. Cada alta, cambio o baja de un caso queda en el historial de la ficha del cliente.

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0007_crm_casos.sql` | Tabla de casos, reglas de coherencia, historial y permisos |
| `components/portal/crm/Casos.tsx` | Tablero, registro y formulario, más la sección de casos de la ficha |
| `components/portal/crm/reglasCasos.ts` | Tipos, rótulos y cálculo de los indicadores |

## Protocolos

Plantillas de trabajo para los clientes, públicas y sin indexar, con índice en `firmasvc.com/protocolos`. Cada protocolo tiene ficha configurable, herramientas interactivas, videos, tarjeta de bolsillo e impresión, y combina tres capas, la legal, la de gestión y la de medición. Siguen el diseño del portal: portada tinta con la volanta en pastilla y la palabra clave del título en caja, títulos en Archivo pesada, tarjetas de 20 px y botones de 12 px.

| Ruta | Protocolo |
|---|---|
| `/protocolo-llamadas` | Comunicación legal en llamadas de venta |
| `/protocolo-conflictos` | Conflictos y pedidos de reembolso |
| `/protocolo-onboarding` | Onboarding de clientes |
| `/protocolo-cobranza` | Cobranza y contracargos |
| `/protocolo-reclutamiento` | Reclutamiento y selección |
| `/protocolo-equipo` | Gestión del equipo |
| `/protocolo-marketing` | Marketing y publicidad |
| `/protocolo-datos` | Datos personales |

### Puesta en marcha

1. En Supabase corré `supabase/migrations/0008_protocolos.sql` en **SQL Editor**. Suma los siete protocolos nuevos a la biblioteca. Se puede correr más de una vez.
3. En el portal, los documentos con la casilla de protocolo o formación se ven en **Protocolos** (`/portal/protocolos`), no en las secciones de Documentos. La tarjeta Protocolos del inicio entra ahí. Closer y setter, que no ven documentos legales, solo tienen esa vista.
2. No hacen falta variables nuevas.

### Cómo está armado

1. `components/protocolos/motor` es el motor común. Recibe la definición de un protocolo y arma la página con índice, ficha, bloques de contenido, herramientas (semáforo, calculadora, rúbrica, evaluación por señales, plazos y listas de control), impresión y tarjeta de bolsillo. Los estilos base están en `motor/base.module.css` y el diseño del portal encima, en `motor/motor.module.css`. Los ocho protocolos, llamadas incluido, usan el motor.
2. Cada protocolo vive en su carpeta con `ficha.ts` (datos del negocio, valores y avisos), `contenido.ts` (secciones y bloques) e `index.ts` (definición).
3. Para sumar uno nuevo se crea la carpeta, se agrega su ruta en `components/protocolos/rutas.ts` y su carga en `components/protocolos/PaginaProtocolo.tsx`.
4. Regla de estilo de los textos, sin dos puntos ni rayas, y registro en lugar de grabación.
5. Todas las secciones se ordenan en las mismas partes, en el orden en que se usan, y el índice las agrupa así. Cada sección puede declarar su `parte`; si no, el motor la deduce de su id (`PARTE_POR_ID` en `motor/Protocolo.tsx`).
6. La ficha va plegada y se abre sola mientras le falten datos. El anexo jurídico muestra solo el país del mercado de la ficha (con «Otro», todos).
7. `meta.resalte` dice qué parte del título va en la caja de resalte.
8. Lo que es de consulta y no hace falta para actuar (ejemplos de los principios, reglas de apoyo, fórmulas de los indicadores) va en un bloque `plegable`, cerrado en pantalla y abierto al imprimir. Así el recorrido se lee rápido sin perder contenido.
9. Las variables que con una ficha no hacen falta, como las cuotas cuando no se ofrecen, se declaran en `opcionales` de la ficha y no cuentan como faltantes.

| Parte | Pregunta | Secciones típicas |
|---|---|---|
| Antes de empezar | ¿De qué se trata y para quién es? | Cómo usarlo, ficha |
| Principios | ¿Qué no se negocia? | Cinco principios |
| Recorrido | ¿Qué hago y cuándo? | Etapas y la herramienta de decisión de cada protocolo |
| Qué decir | ¿Cómo lo digo? | Mensajes, plantillas, frases prohibidas |
| Escalar | ¿Cuándo no lo resuelvo yo? | Alertas, derivación, autorizaciones |
| Controlar y medir | ¿Lo hicimos bien? | Listas de control, tablero, calculadoras |
| Respaldo legal | ¿Por qué es así? | Anexo jurídico |
| Para llevar | ¿Qué tengo que recordar? | Tarjeta de bolsillo |

### Videos

Se cargan en `components/protocolos/videos.ts`. Sirven YouTube (también oculto), Vimeo, Loom o un mp4. Un enlace vacío no muestra nada, así cada video se suma cuando está listo.

| Campo | Dónde se ve |
|---|---|
| `VIDEO_GENERAL` | Arriba del catálogo de `/protocolos` |
| `presentacion` | En la portada del protocolo y en su tarjeta de **Protocolos** del portal, que pasa a reproducir el video y suma «Abrir el protocolo» |
| `secciones` | Arriba de la sección con ese id |

| Archivo | Para qué |
|---|---|
| `components/protocolos/rutas.ts` | Catálogo y rutas que resuelve el motor |
| `components/protocolos/PaginaProtocolo.tsx` | Página contenedora e índice de protocolos |
| `components/protocolos/motor/*` | Tipos, ficha, renderizador, partes, herramientas y estilos del motor |
| `components/protocolos/videos.ts` | Enlaces de los videos de cada protocolo |
| `components/protocolos/Video.tsx` | Tarjeta de video y visor, compartidos con el portal |
| `components/protocolos/marca.ts` | Paleta y tipografía del portal aplicadas a los protocolos |
| `supabase/migrations/0008_protocolos.sql` | Alta de los protocolos en Documentos |

## Pagos con tarjeta

Abonos mensuales de cada empresa cliente, cobrados con dLocal Go desde el portal. Cada abono tiene su propio plan de suscripción en dLocal Go, que el portal crea solo la primera vez que el titular lo activa. El cliente paga siempre en la moneda de su país y, si el abono es en dólares, dLocal Go lo convierte al momento de cada pago. La tarjeta se carga siempre en la página segura de dLocal Go y el portal nunca recibe ni guarda sus datos.

### Cómo funciona

1. En **Administración › Abonos** armás el abono como borrador con empresa, concepto, monto, moneda, periodicidad y mail del pagador. Con **Plan** se completan solos los de `/planes`: Gold, Black, Eminent y Eminent trimestral. La periodicidad es mensual o cada 3 meses, con un solo débito por adelantado. El país no se pregunta ni se muestra: en pesos el plan es de Argentina y en dólares va sin país, así el checkout de dLocal Go se lo pregunta al cliente. Mientras está por activar lo podés editar o borrar.
2. El titular lo ve en **Pagos** con sus condiciones, es decir concepto, monto, periodicidad, medio de pago, moneda en la que paga y cómo darse de baja. Para seguir tiene que tildar la autorización del débito mensual. La aceptación queda guardada con fecha, hora y usuario, y también en **Registro de accesos**.
3. La primera vez el portal crea el plan del abono en dLocal Go, mensual y con el país, la moneda y el monto del abono, y lleva al titular al enlace de suscripción del plan con su mail precargado. Al volver, el portal consulta a dLocal Go, avisa que el pago se está confirmando y la página se actualiza sola.
4. Cuando cambia un pago, dLocal Go avisa al portal. El aviso no se toma como verdad, solo dispara una consulta a la API de dLocal Go, que es la única fuente del estado, el próximo cobro y el historial. El botón **Actualizar estado** hace la misma consulta a mano, en Pagos y en Administración.
5. El titular se da de baja desde **Pagos** cuando quiera, con confirmación. El portal da de baja la suscripción y desactiva el plan, así no hay más cobros. La baja es inmediata.
6. dLocal Go no permite cambiar la tarjeta de una suscripción. Con **Cambiar medio de pago**, y después de una confirmación, el portal da de baja la suscripción vigente y lleva al titular a suscribirse de nuevo con el medio nuevo. Lo ya pagado se respeta, porque el plan le da esos días sin cobro a la suscripción nueva y el primer débito nuevo cae cuando vence lo pagado. Hasta que se vuelve a suscribir no hay débitos.
7. Un abono activo no cambia de monto. Para cambiarlo se da de baja y se arma otro.
8. **Pagos manuales.** Si el cliente paga por transferencia o cripto, en **Administración › Abonos** abrís el abono y usás **Registrar pago manual**, con fecha, monto, moneda, medio y una nota opcional. El pago aparece aprobado en el historial del cliente, con el medio. Si el abono no tiene débito con dLocal Go, queda **Activo y al día**: cada pago cubre un período (un mes, o tres si es trimestral) desde su fecha o desde el vencimiento anterior. Cuando el período vence sin un pago nuevo, el cliente ve **Pago vencido**. Si el abono sí tiene débito con dLocal Go, el pago solo queda en el historial. Un pago manual cargado por error se borra desde el historial y el vencimiento se recalcula. Los cobros de dLocal Go no se pueden borrar.

Los miembros del equipo del cliente no ven nada de pagos. Nadie escribe a mano el estado, el plan, la suscripción, la aceptación ni los pagos, tampoco el admin. Eso lo hacen solo las funciones del servidor.

### Puesta en marcha

Hacé todo primero en el sandbox de dLocal Go. Recién cuando la prueba completa sale bien, pasá a producción.

**1. Base de datos**

En Supabase abrí **SQL Editor › New query**, pegá todo `supabase/migrations/0009_abonos.sql` y apretá **Run**. Crea las tablas `abonos` y `abono_pagos` con sus reglas y permisos. Después hacé lo mismo con `supabase/migrations/0016_abonos_periodo.sql`, que suma los abonos trimestrales y los planes en dólares sin país. Las dos se pueden correr más de una vez.

**2. Credenciales de dLocal Go**

1. Entrá al panel de prueba de dLocal Go, `dashboard-sbx.dlocalgo.com`, con la cuenta de FIRMA.
2. En la sección de integración o API del panel copiá la **API key** y la **secret key**. Son `DLOCALGO_API_KEY` y `DLOCALGO_SECRET_KEY`.
3. Para cobrar de verdad, después de la prueba, sacá las dos claves del panel productivo de dLocal Go y cambiá `DLOCALGO_ENTORNO` a `produccion`.

No hace falta configurar avisos ni webhooks en el panel de dLocal Go. Cada plan lleva su propia dirección de aviso, `https://www.firmasvc.com/api/pagos/dlocalgo` con el id del abono y una clave, y el portal la arma sola al crear el plan.

**3. Variables en Vercel**

En **Settings › Environment Variables** cargá estas variables para Production y Preview. En Preview conviene dejar siempre el sandbox.

| Variable | Valor |
|---|---|
| `DLOCALGO_API_KEY` | API key de dLocal Go |
| `DLOCALGO_SECRET_KEY` | Secret key de dLocal Go |
| `DLOCALGO_ENTORNO` | `sandbox` para probar y `produccion` para cobrar. Si falta, es sandbox, así nadie cobra de verdad por error |
| `DLOCALGO_CLAVE_AVISOS` | Obligatoria. Una clave larga al azar para los avisos (`openssl rand -hex 32`). Sin ella el pago aparece como no disponible |
| `PORTAL_URL` | `https://www.firmasvc.com` |

`PORTAL_URL` tiene que ser `https://www.firmasvc.com`, con www, porque el dominio sin www redirige y un aviso redirigido se pierde. Con ese valor las invitaciones al portal también salen con www, así que en Supabase, en **Authentication › URL Configuration**, sumá `https://www.firmasvc.com/portal/clave` a Redirect URLs. `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` siguen como estaban.

**Estas claves mueven plata. Nunca con prefijo VITE_, ni en el código, ni en un chat.** Después de cargarlas hacé un redeploy.

Si falta la API key o la secret key, la API responde un error claro y en el portal el pago figura como no disponible. Los borradores se pueden armar igual. En **Administración › Abonos** se ve si dLocal Go está disponible y si está en sandbox o en producción.

Cada plan guarda su dirección de aviso con la clave y la dirección del momento en que se creó. Si después cambiás `DLOCALGO_CLAVE_AVISOS` o `PORTAL_URL`, los avisos de los planes ya creados dejan de validar. El estado se sigue actualizando al volver de dLocal Go y con Actualizar estado, pero conviene definir las tres antes del primer abono y no tocarlas.

**4. Prueba completa en el sandbox**

1. Armá un abono de ARS 100 para una empresa de prueba de Argentina, otro de USD 1 mensual y otro de USD 1 cada 3 meses.
2. Entrá con un usuario titular de esa empresa, aceptá el débito y suscribite a cada uno con las tarjetas de prueba que indica dLocal Go para el sandbox.
3. Revisá que pasen a Activo, que el pago aparezca en el historial con el monto pagado en la moneda del país y que los movimientos estén en **Registro de accesos**.
4. Probá Actualizar estado, Cambiar medio de pago y la baja. En el cambio de medio de pago revisá que dLocal Go no cobre de nuevo hasta que vence lo pagado.
5. Con esa prueba confirmá lo que el código marca como «verificar en sandbox». Son los nombres de los estados de suscripciones y cobros, la frecuencia del plan (mensual, y `MONTHLY` con `frequency_value` 3 para el trimestral), que en dólares sin país el checkout le pida el país al cliente, la forma de las listas y de los errores, qué moneda usa cada monto de un cobro y que los días sin cobro del plan corran el primer débito.
6. Recién después cargá las credenciales productivas y `DLOCALGO_ENTORNO` en `produccion`. Los abonos de prueba dalos de baja antes, porque sus planes no existen en producción.

**5. Clientes del exterior**

dLocal Go cobra en los países habilitados en la cuenta. Por defecto son Argentina, Bolivia, Brasil, Chile, Colombia, Costa Rica, Ecuador, Guatemala, Indonesia, Malasia, México, Paraguay, Perú y Uruguay, que son los que ofrece el portal. Antes de ofrecerlo a clientes de España o de Estados Unidos, confirmá con el soporte de dLocal Go si pueden pagar con tarjetas de esos países y en qué condiciones.

### Estados

| Estado | Qué significa |
|---|---|
| Por activar | Borrador de FIRMA que el titular todavía no aceptó |
| Confirmando pago | El titular aceptó y fue a dLocal Go, falta la confirmación |
| Falta el medio de pago | El titular dio de baja la suscripción para cambiar el medio de pago y todavía no se volvió a suscribir. No hay débitos |
| Activo | Débito mensual vigente |
| Problema de cobro | El último cobro fue rechazado. Con la suscripción vigente el titular puede cambiar el medio de pago, y si quedó sin efecto puede volver a suscribirse |
| De baja | Sin más débitos |

### Reglas

1. Cada abono tiene su propio plan en dLocal Go y su propia dirección de aviso, con una clave HMAC SHA256 del id del abono que se compara en tiempo constante. Un aviso con la clave equivocada se rechaza sin tocar nada.
2. Ningún aviso se toma al pie de la letra. dLocal Go no firma sus avisos, así que el aviso solo dispara una consulta a su API.
3. Repetir un aviso o una consulta no duplica pagos ni movimientos. Un pago aprobado no vuelve atrás, solo puede pasar a reintegrado.
4. Antes de dar un enlace de suscripción se revisa que el plan no tenga una suscripción vigente. Si igual aparecen dos, queda la más nueva, la otra se da de baja y queda en el registro para revisar y reintegrar el cobro de más.
5. Un abono dado de baja no se reactiva. Si en dLocal Go aparece una suscripción vigente de un abono dado de baja, se da de baja.
6. Si desactivás un plan desde el panel de dLocal Go, el abono pasa a De baja. Igual conviene hacer las bajas desde el portal.
7. Las claves nunca llegan al navegador ni quedan en el registro.

### Facturación e impuestos

Este módulo cobra pero no emite facturas. La facturación electrónica de cada cobro, los impuestos, las retenciones y el encuadre de los cobros al exterior se definen con el contador antes de activar el primer abono.

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0009_abonos.sql` | Tablas de abonos y pagos con país, plan y suscripción de dLocal Go, reglas, registro del alta y permisos |
| `api/pagos/activar.ts` | Constancia de aceptación, plan del abono en dLocal Go y enlace de suscripción. También informa si dLocal Go está listo y en qué entorno |
| `api/pagos/gestionar.ts` | Actualizar estado, baja y cambio de medio de pago |
| `api/pagos/dlocalgo.ts` | Avisos de dLocal Go con clave por abono, que disparan la actualización del estado |
| `components/portal/Pagos.tsx` | Sección Pagos del titular |
| `components/portal/admin/Abonos.tsx` | Pestaña Abonos de Administración |
| `components/portal/abonos.ts` | Tipos, rótulos, países, formatos y llamadas a la API |

Las tres funciones de `api/pagos` comparten un bloque común idéntico, con el cliente de dLocal Go y la sincronización, porque cada función de Vercel es autocontenida. Si se cambia en una, se cambia igual en las tres. La cotización del dólar es la excepción y vive en `api/_lib/cotizacion.ts`.

### Oferta de noviembre de 2026

Desde la migración `0061_abonos_oferta.sql` cada abono puede llevar el esquema de la oferta que está en `CLAUDE.md`. Los abonos de antes siguen igual, con un solo monto.

| Opción | Cómo cobra |
|---|---|
| Starter o Eminent en tres cuotas | USD 500 o USD 1.000 por mes durante tres débitos y después USD 250 o USD 500, sin que el titular vuelva a suscribirse |
| Starter o Eminent con pago completo | Un pago único de USD 1.000 o USD 2.500 que cubre tres meses. Después USD 250 o USD 500 por mes |

Son los precios de lista desde el 26 de noviembre de 2026, sin ofertas. El descuento se arregla en la llamada y se carga cambiando los montos. Ya no se ofrecen el precio fundador, el cuarto mes sin cargo ni la cuota congelada. Los abonos que ya los tienen siguen igual y la base sigue controlando el cupo fundador (0061).

Se arma en **Administración › Abonos** con **Oferta**, que completa concepto y montos. Los montos se pueden cambiar si se negoció otro precio. **Monto especial, sin esquema** es el abono de siempre.

**Cobro.** En dólares, dLocal Go convierte a la moneda del cliente en cada pago. En pesos, los montos quedan en dólares y el portal calcula los pesos con el dólar cripto del día, promedio entre compra y venta (`api/_lib/cotizacion.ts`). Lo lee de dolarhoy.com, donde figura como Dólar Digital (USDC), y si no responde o cambió la página usa el cripto de dolarapi.com y después el de argentinadatos.com. Rige para todos los abonos en pesos desde el 26 de noviembre de 2026; antes era el MEP. Las columnas siguen llamándose `al_mep` y `cotizacion_mep`. Los recalcula al activar y, antes de cada débito, la tarea diaria pasa el plan al dólar del día si se movió más de medio punto.

**Tres cuotas.** Es un plan mensual al monto inicial. Cuando se aprueba la última cuota inicial, la sincronización le pide a dLocal Go que el plan pase al monto posterior. Si dLocal Go no lo acepta, el abono sigue en la etapa inicial, queda el error en el registro, Administración muestra el aviso y se reintenta en cada sincronización.

**Pago completo.** El titular ve en Pagos el monto, los meses que cubre y la cuota posterior, acepta y paga una sola vez en la página de dLocal Go. Al acreditarse, el abono queda al día por los meses que cubre (tres en los precios de lista) y, si se cargó, la cuota posterior queda congelada esos meses desde que arranca. Desde una semana antes de que venza lo pagado, el titular autoriza en Pagos el débito de la cuota posterior, con los días que faltan sin cobro, y le llega un mail a los 7 días y el día anterior. Si paga por transferencia o cripto, FIRMA registra el pago manual y el primero cuenta como pago completo.

**Tarea diaria.** `/api/portal/resumen` dispara cada mañana `GET /api/pagos/gestionar` con `CRON_SECRET`. Sincroniza los abonos vigentes, así la cuota baja aunque se haya perdido un aviso, y actualiza los pesos de los abonos en pesos con un cobro en los próximos 3 días. No suma ninguna función ni tarea programada en Vercel.

**Verificar en sandbox antes de cobrar.** Además de lo de la prueba completa de arriba.

1. En **Probar conexión con dLocal Go** tienen que salir bien los pasos 8 (cambiar el monto de un plan) y 9 (crear y leer un pago único). Si el 8 falla, las cuotas y los pesos no se actualizan solos. Si el 9 falla, el pago completo con tarjeta no anda y se cobra por transferencia o cripto.
2. Armá un abono en cuotas de USD 3, después USD 1, con 3 cuotas. Suscribite y esperá los débitos, o probá con 1 cuota. Revisá que el débito siguiente sea de USD 1. Es lo único que el paso 8 no prueba, que el monto nuevo rija para la suscripción que ya existe.
3. Armá un pago completo de USD 2 que cubra 1 mes, con cuota posterior de USD 1. Pagalo, revisá que quede al día y que la cuota se pueda autorizar recién una semana antes del vencimiento, y que el primer débito caiga ese día.
4. Armá uno en pesos y revisá los pesos en el checkout contra el Dólar Digital (USDC) de dolarhoy.com.

| Archivo | Qué suma |
|---|---|
| `supabase/migrations/0061_abonos_oferta.sql` | Columnas del esquema, reglas, cupo del precio fundador y permisos |
| `supabase/pruebas/abonos_oferta.sql` | Pruebas del esquema y del cupo fundador |
| `api/pagos/*` (bloque común) | Pago único, etapas, recálculo sin plan |
| `api/_lib/cotizacion.ts` | Dólar cripto del día, promedio entre compra y venta, con pruebas en `scripts/pruebas/cotizacion.mjs` |
| `api/pagos/activar.ts` | Pago único, autorización de la cuota posterior, `?mep=1` y pasos 8 y 9 de la prueba |
| `api/pagos/gestionar.ts` | Tarea diaria |
| `api/portal/resumen.ts` | Dispara la tarea diaria y avisa al titular que autorice la cuota |
| `components/Planes.tsx` | Página /planes con Starter y Eminent |

## Estado de asuntos

Cada trámite que FIRMA lleva para una empresa cliente, en `/portal/asuntos`: un contrato, un conflicto, una marca. Tiene tipo, estado (en curso, esperando al cliente, esperando a un tercero o finalizado), próximo paso, vencimiento y un historial de novedades.

- **Quién lo ve:** FIRMA, el titular y el CSM de la empresa. Closers y setters no.
- **Quién lo crea:** FIRMA y también el titular o el CSM, con **Nuevo asunto**. Lo que escribe el cliente al crearlo queda como primer mensaje del chat y le llega a FIRMA por mail. Editar los datos y el estado sigue siendo de FIRMA.
- **Cliente del CRM.** Un asunto puede vincularse a un cliente de la empresa. Es opcional, salvo en un reembolso o contracargo. La ficha del cliente lista sus asuntos y tiene **Nuevo asunto**, que lo abre ya vinculado.
- **Aviso de asunto nuevo.** Cuando el cliente abre un asunto, a FIRMA le llega un mail «Nuevo asunto de {empresa}» con el tipo, el cliente y lo que contó.
- **Corregir la clasificación.** En **Editar datos**, FIRMA cambia tipo, motivo y cliente. Si pasa a Conflicto › Reembolso o contracargo, pide la causa y al guardar abre el caso de conflicto, con la fecha del asunto. Si el asunto ya tiene caso, esos tres datos quedan fijos.
- **Motivo.** Los asuntos de tipo Conflicto llevan uno: Reembolso o contracargo, Incumplimiento de entregables, Cobro de sumas adeudadas, Conflicto con el equipo u Otro conflicto.
- **Reembolso o contracargo.** Abre además su caso de conflicto (causa, canal, monto, contracargo), que cuenta en los indicadores de CRM › Casos de conflicto. El asunto muestra la etapa, el semáforo con lo que indica el protocolo y un enlace para seguir el caso. Al cerrar el caso el asunto pasa a finalizado, y al reabrirlo vuelve a en curso. Un caso creado desde CRM › Casos de conflicto crea su asunto solo.
- **Código.** Cada asunto recibe uno al crearse, como el de los clientes del CRM con `A-` adelante: `A-<prefijo de la empresa>-<número>`, por ejemplo `A-TB-001`. El número es correlativo por empresa y no cambia. Se busca por código en la lista y va al comienzo del asunto de cada mail.

Cada asunto tiene tres pestañas:

- **Chat.** Mensajes entre FIRMA y la empresa, en vivo con Supabase Realtime. Arriba se ve si la otra parte tiene el asunto abierto. Si no lo tiene, le llega un mail, como mucho uno cada 15 minutos por asunto y por lado.
- **Bitácora.** Las notas de FIRMA, cada una interna (solo FIRMA) o visible para el cliente, con aviso por mail opcional. Los cambios de estado y los documentos subidos se anotan solos. El cliente ve las entradas visibles y escribe por el chat.
- **Documentos.** FIRMA y el cliente suben PDF, Word, Excel, imágenes o TXT de hasta 20 MB al bucket privado `asuntos`. Se descargan con enlaces que vencen en un minuto. Cada subida le avisa por mail a la otra parte. Borra solo FIRMA.

Para activarlo, corré en Supabase › SQL Editor, en orden, `0017_asuntos.sql`, `0018_asuntos_chat_archivos.sql`, `0019_asuntos_codigo.sql`, `0024_asuntos_conflictos.sql` y `0026_borrar_caso_y_asunto.sql`. La 0024 le crea un asunto a cada caso de conflicto que ya existía, con su fecha y sus notas, sin tocar el caso ni su historial.

## Pedidos de contrato

Formulario para pedirle a FIRMA un contrato, por ahora el de closer. Se abre desde **Documentos › Contratos con tu equipo › Completar el formulario** (`/portal/pedidos/closer`).

- **Quién lo completa:** el titular y el CSM, los mismos que ven los asuntos. Closers y setters no lo ven.
- **Sin datos de la empresa.** Ya los tiene FIRMA, así que el formulario empieza por el closer.
- **Por pasos.** Son 10 secciones: closer, puesto, honorarios, bonos, objetivos, reembolsos, pago, plazo, protección y cierre. Cada pregunta aparece según las respuestas anteriores: sin bonos por hitos no se pide la escala. Lo habitual ya viene marcado y el cliente cambia solo lo que difiere.
- **Avisos.** Las respuestas que acercan la relación a un empleo (horarios, exclusividad, descuentos por objetivos, no competencia) muestran una nota al lado. FIRMA las ve también en las respuestas.
- **Borrador.** Se guarda solo un segundo después de cada cambio. Los borradores sin enviar aparecen en la misma tarjeta para seguirlos o descartarlos.
- **Enviar.** Abre un asunto de tipo Contrato, «Contrato de closer · <nombre>», con un primer mensaje en el chat y el mail de asunto nuevo a FIRMA. Las respuestas quedan en la pestaña **Formulario** del asunto, con **Copiar respuestas** para pegarlas en el borrador. Una vez enviado, las condiciones quedan fijas: los cambios van por el chat y el manual o los guiones se suben en Documentos.
- **Datos del closer para después.** Ninguno es obligatorio, porque muchas veces el contrato se arma antes de elegir a la persona. Si faltan, el asunto se llama «Contrato de closer · datos del closer pendientes» y la pestaña Formulario lo avisa. El cliente los completa desde ahí (**Completalos acá**): se guardan, el asunto toma el nombre del closer y a FIRMA le llega un mensaje por el chat. Es lo único que se edita después de enviar, y la base lo controla.
- **Esquema.** Al enviar, **Guardar estas condiciones como esquema** (prendido la primera vez) guarda todo menos los datos del closer. El próximo contrato de closer de la empresa arranca con esas condiciones y, después de los datos del closer, va directo a revisar. Cada sección se puede cambiar desde la revisión, y al enviar se elige si actualizar el esquema. Hay uno por empresa: la tarjeta de Documentos muestra la fecha y permite borrarlo.
- Borrar el asunto borra también el formulario.

Las preguntas están en `components/portal/pedidos/closer.ts`. Para sumar otro modelo, se arma su archivo con el mismo formato y se agrega a `MODELOS` y al `check` de la columna `modelo` de las dos tablas. Las claves de la sección de la persona empiezan con `closer_`, que es como la base las reconoce en la 0035.

Para activarlo, corré `0034_pedidos_contrato.sql` y después `0035_esquemas_contrato.sql`.

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0034_pedidos_contrato.sql` | Tabla, permisos y bloqueo después de enviar |
| `supabase/migrations/0035_esquemas_contrato.sql` | Esquemas por empresa y datos del closer después de enviar |
| `components/portal/pedidos/formulario.ts` | Tipos de pregunta, avance, faltantes y resumen |
| `components/portal/pedidos/closer.ts` | Preguntas del contrato de closer |
| `components/portal/pedidos/Pedidos.tsx` | Formulario, tarjeta de Documentos y pestaña del asunto |

### Formularios propios de una empresa

Migración `0068_contratos_equipo_y_modelos.sql`. Además de closer y setter, FIRMA arma formularios de contrato para una empresa desde **Administración › Formularios**, sin tocar el código. El cliente los ve en **Documentos › Contratos con tu equipo** como «Pedir un…», al lado de los otros dos, y al enviarlos se abre el asunto igual que con closer y setter.

- **Qué se carga.** La empresa, el nombre del contrato («Contrato de marketing»), cómo se nombra a la otra parte («prestador»), el texto de la tarjeta, un contrato modelo opcional (un documento de la empresa en Contratos con tu equipo, que el cliente baja desde la tarjeta) y las secciones con sus preguntas.
- **Tipos de pregunta.** Texto corto, texto largo, una opción, varias opciones, sí o no y tabla. Las opciones y las columnas se escriben una por renglón. No hay preguntas condicionales ni alertas: eso sigue siendo de closer y setter.
- **Datos de la persona.** Una sección se marca como «datos de la persona». El cliente puede dejarla vacía y completarla después de enviar, y su primera pregunta de texto le da el nombre al pedido y al asunto («Contrato de marketing · Santiago Ávalos»). Sus claves llevan el prefijo `propio_`, que es como la base las reconoce.
- **Cambios.** Al enviar, el pedido guarda una copia del formulario (`pedidos_contrato.formulario`). Editar el formulario después no altera lo ya enviado. Un formulario con pedidos no se elimina: se oculta.
- **Sin esquema ni formulario corto.** Los formularios propios no guardan esquema ni tienen «Sumar un … nuevo».

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0068_contratos_equipo_y_modelos.sql` | Tabla `modelos_contrato`, pedidos con modelo propio y copia del formulario |
| `components/portal/pedidos/propio.ts` | Convierte lo guardado en un formulario como los de closer y setter |
| `components/portal/admin/Formularios.tsx` | Pantalla de Administración para armarlos |
| `supabase/pruebas/contratos_equipo_y_modelos.sql` | Pruebas |

### Contratos de cada persona del equipo

En **Documentos › Contratos con tu equipo**, el bloque «Contratos de tu equipo, firmados y en curso» muestra una tarjeta por contrato con el nombre completo de la persona, su rol y el vencimiento. Salen de dos lugares:

- **Envíos a firma** atados a una persona en Firmas (migración 0064), con quién falta firmar y el PDF firmado.
- **Documentos** que FIRMA carga en Administración › Documentos y ata a una persona con «¿Es el contrato de alguien del equipo?» (migración 0068, `documentos.equipo_miembro_id`).

En los dos casos se elige entre las personas activas del equipo de la empresa, tengan o no usuario en el portal. Si la persona todavía no está en el equipo, «Otra persona (escribir el nombre)» pide nombre completo y rol y la suma ahí mismo con `equipo_sumar`, sin cuenta en el portal; si ya hay alguien con ese nombre, usa ese. Los ven FIRMA, el titular y quienes tienen el área Legales u Operaciones, sin importar las áreas marcadas en el documento.

El **vencimiento del contrato** (`contrato_vence_el`, en `documentos` y en `firma_sobres`) es la fecha en que termina el contrato, no el plazo para firmar. Es opcional. En un documento lo carga FIRMA; en un envío a firma se carga al mandarlo o después desde la tarjeta (`firma_sobre_vencimiento`). Treinta días antes la tarjeta dice «Vence pronto» y, pasada la fecha, «Vencido». Todavía no manda avisos por mail ni push.

## Planes, agenda y firmas

El plan de cada empresa se elige en Administración › Clientes › Editar: Starter o Eminent (migración 0059). Es obligatorio y no hay planes a medida. Lo único que puede salir de la norma es el monto, que se ajusta en el abono (Administración › Abonos, cambiando los montos de la oferta o con Monto especial).

| Plan | Agenda | Documentos firmados |
|---|---|---|
| Gold | 60 minutos por mes calendario | 20 por mes calendario |
| Black | 60 minutos por semana, de lunes a domingo | 50 por mes calendario |
| Eminent | Sin límite | Sin límite |

- **Agenda.** Después de cada reunión cargá los minutos en Administración › Agendas › Tiempo de reuniones. El cliente ve la barra en Agenda. Una reunión puede pasarse del saldo: el exceso se le muestra como tiempo recibido de más. Con el tiempo agotado deja de ver los enlaces de reserva hasta que se renueva el período y se le ofrece escribir por WhatsApp. Un consumo cargado por error se borra desde la misma lista y vuelve al saldo.
- **Firmas.** Ocupan el cupo los envíos de la empresa firmados en el mes, incluidos los contratos del CRM, y los que siguen en curso, que reservan su lugar. Así el tope no se pasa. Un envío anulado o vencido libera el lugar. Los envíos de FIRMA no cuentan. Al llegar al límite no puede crear envíos nuevos, ni desde la pantalla ni por la API, y se le ofrece escribir por WhatsApp.

Para activarlo, corré `0022_planes_agenda_firmas.sql` y `0025_higiene_y_cupo_firmas.sql`. `0054_plan_obligatorio.sql` pasa a Eminent las empresas que estaban sin plan (antes "a medida": sin límites pero sin lo que trae Eminent, como las llamadas de Fathom) y deja el plan obligatorio. Las fechas son de Buenos Aires.

## Borrar datos de prueba

- **Abono de prueba.** En Administración › Abonos, un abono dado de baja tiene **Borrar abono de prueba**, que lo borra con su historial de pagos. Un borrador se borra como siempre.
- **Empresa de prueba.** Desactivala en Clientes › Editar y guardá. Al volver a editarla aparece **Borrar empresa de prueba**, que pide escribir su nombre y borra la empresa con sus usuarios y sus cuentas de acceso, CRM, casos, asuntos, documentos, abonos, pagos y archivos. Una empresa con envíos a firma electrónica no se borra: el registro de cada firma es evidencia. Queda desactivada.
- El historial del CRM y el registro de accesos no se borran. El borrado queda anotado en el registro.

Para activarlo, corré `0023_borrar_empresa.sql`.

## Avisos por mail

Salen por Resend con la plantilla de FIRMA, desde `/api/portal/avisos`. Necesitan `RESEND_API_KEY`.

| Aviso | Cuándo | A quién |
|---|---|---|
| Nota visible de FIRMA en la bitácora | Al guardarla con «Avisar por mail» tildado | Titular y CSM de la empresa |
| Mensaje del chat | Si la otra parte no tiene el asunto abierto, como mucho uno cada 15 minutos | La otra parte: la empresa o FIRMA |
| Documento subido a un asunto | Siempre | La otra parte: la empresa o FIRMA |
| Documento nuevo | Al cargar un documento de una empresa con «Avisar por mail» tildado | Quienes lo pueden ver en el portal, según rol y áreas |

Cada aviso sale una sola vez y a cada persona por separado. Los documentos de la biblioteca común no se avisan, para no escribirle a todos los clientes a la vez.

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0017_asuntos.sql` | Tablas de asuntos y novedades, reglas y permisos |
| `supabase/migrations/0018_asuntos_chat_archivos.sql` | Bitácora con notas internas, chat en vivo y documentos del asunto |
| `supabase/migrations/0019_asuntos_codigo.sql` | Código A-<prefijo>-<número> de cada asunto |
| `components/portal/EstadoAsuntos.tsx` | Lista y detalle de asuntos |
| `components/portal/asuntos.ts` | Tipos, rótulos y el pedido de avisos |
| `api/portal/avisos.ts` | Avisos por mail de novedades y documentos |
| `api/portal/recuperar.ts` | Mail de «Olvidé mi contraseña» con la marca |

## App instalable y notificaciones

El portal se instala como app **FIRMA** (manifest en `public/manifest.webmanifest`, íconos en `public/app/`) y manda notificaciones push a cada dispositivo que las active. Los mails siguen saliendo igual: la notificación se suma.

### Puesta en marcha

1. En Vercel, **Settings › Environment Variables**, cargá `VAPID_PRIVATE_KEY` para Production y Preview. El valor está en tu `.env.local`. Es secreta: no va en el código ni en GitHub.
2. La clave pública que le corresponde está en `VAPID_PUBLICA` de `components/portal/push.ts`. Si alguna vez cambiás la privada, hay que cambiar la pública y todos tienen que volver a activar los avisos.
3. Sin `VAPID_PRIVATE_KEY` no sale ninguna notificación y nada falla.

### Cómo lo activa cada persona

- En **Inicio** aparece la tarjeta «Avisos en este dispositivo» con **Activar avisos**. Desaparece cuando los activa o la cierra.
- La **campana** de la barra lateral, al lado de Salir, los prende y apaga en ese dispositivo.
- En **iPhone y iPad** solo funcionan con la app instalada: Safari › Compartir › «Agregar a inicio», abrir FIRMA desde el ícono y activar ahí (iOS 16.4 o más).
- En Android y en computadora alcanza con el navegador. Chrome ofrece instalar la app desde el menú.
- Al salir del portal, ese dispositivo deja de recibir avisos de esa cuenta.

### Qué se avisa

Los textos no llevan nombres de clientes ni títulos de documentos, porque se ven en la pantalla bloqueada. El detalle se ve al tocarla.

| Aviso | A quién | Dónde se dispara |
|---|---|---|
| Novedad, mensaje, documento y comentario en un asunto, asunto nuevo | Los mismos que reciben el mail | `api/portal/avisos.ts` |
| Documento o protocolo nuevo de la empresa | Los mismos que reciben el mail | `api/portal/avisos.ts` |
| Onboardings del día | Al account manager responsable de cada cliente del CRM; si no tiene usuario, a los CSM y, si no hay, al titular. A las 9, con la tarea diaria | `api/portal/resumen.ts` |
| Alguien firmó, documento completo o rechazado | A quien mandó el envío. No en recibos firmados desde el portal | `api/firma/firmar.ts` |
| Derivación de Tina | Al responsable de FIRMA del cliente; si no tiene, a todo el equipo de FIRMA | `api/_lib/tina/herramientas.ts` |

### Archivos

| Archivo | Qué hace |
|---|---|
| `public/sw.js` | Service worker. Solo muestra la notificación y abre el portal al tocarla. No guarda nada en caché |
| `components/portal/push.ts` | Registra el service worker y guarda la suscripción en `push_suscripciones` (0060) |
| `components/portal/TarjetaAvisos.tsx` | Tarjeta de Inicio y campana de la barra lateral |
| `api/_lib/push.ts` | Firma con VAPID y cifra (RFC 8291) sin dependencias. Marca inactivas las suscripciones vencidas |

## Comentarios de documentos: exportar

Los comentarios que deja un cliente en un documento de un asunto (migración 0065) se exportan, solo para FIRMA.

**Exportar.** En el visor, arriba del panel de comentarios, «Copiar todos» y «Descargar en Word» sacan todos los hilos del documento en orden, primero los abiertos y después los resueltos, con la hoja, la frase resaltada, quién escribió, cuándo y las respuestas. Se arma en el navegador (`components/portal/comentarios/exportar.ts`).

**Brief de Tina, retirado.** Desde la migración 0070 Tina dejaba cada mañana un borrador de respuesta por hilo sin contestar. Se retiró el 25 de noviembre de 2026 para no gastar en la API: ya no lo encola la tarea diaria, no hay trabajos `comentarios_borrador` ni `comentarios_brief` en la cola y el visor no muestra borradores. Las tablas y funciones de la 0070 quedaron en la base sin uso, con sus pruebas en `supabase/pruebas/borradores_comentarios.sql`.

## Editar los Word de un asunto

FIRMA corrige un Word de un asunto dentro del portal, sin bajarlo y volver a subirlo. Solo `admin`, solo `.docx` y solo si el asunto no está cerrado. Los PDF siguen siendo para leer y comentar.

**Cómo se usa.** En el visor del documento, «Editar» vuelve editable cada párrafo: se escribe encima, Enter parte un párrafo y Borrar al comienzo lo une con el anterior. «Guardar borrador» guarda sin que el cliente vea nada; «Publicar» lo convierte en la versión que ve todo el mundo y deja la novedad en la bitácora del asunto. Con un borrador guardado, el visor muestra un aviso con «Seguir editando», «Publicar» y «Descartar». «Versiones» lista las publicadas, deja descargarlas y «Traer como borrador» una anterior. Los comentarios siguen en el documento; si la frase resaltada cambió, el hilo lo avisa.

**Cómo está hecho.** El Word no se convierte: `components/portal/editor/wordXml.ts` cambia solo las letras que cambiaron dentro de `word/document.xml`, así negrita, numeración, tablas y estilos quedan como estaban. `EditorWord.tsx` dibuja el documento con docx-preview y empareja cada párrafo dibujado con el del archivo; solo deja editar los que coinciden letra por letra. Los párrafos con campos, notas al pie, imágenes o control de cambios quedan en gris, sin editar. Las tablas e imágenes nuevas se siguen haciendo en Word.

**Versiones (migración 0071).** `asunto_archivos.ruta` apunta siempre a la versión publicada, por eso el resto del portal no cambió. `asunto_archivo_versiones` guarda un borrador por documento y las publicadas numeradas (la 1 es el archivo como se subió). Solo FIRMA la lee y nadie la escribe a mano: todo pasa por `version_borrador_guardar`, `version_borrador_descartar` y `version_publicar`. Los borradores van al bucket `asuntos`, carpeta `borradores/`, que solo abre FIRMA. Si dos personas de FIRMA editan a la vez, la segunda recibe un aviso antes de pisar. Al borrar un documento o un asunto se borran también los archivos de sus versiones (`rutasDeVersiones` en `components/portal/editor/versiones.ts`).

No suma funciones en Vercel. Pruebas: `supabase/pruebas/versiones_documentos.sql` y `node scripts/pruebas/wordXml.mjs`. Publicar no manda mail al cliente; queda en la bitácora.

## Mail de los lunes y alertas

Mails que el portal manda solo, sin que nadie los pida, desde `/api/portal/resumen`. Corre todos los días a las 9 de Buenos Aires con Vercel Cron. El proyecto está en el plan Pro de Vercel, así que sale en el minuto programado. Las empresas desactivadas y la demo no reciben nada.

**Alertas de vencimientos.** Todos los días, un solo mail por persona con todo lo que vence pronto en su empresa, y uno a FIRMA con todas las empresas.

| Qué | Cuándo avisa | A quién |
|---|---|---|
| Asunto abierto con vencimiento | 7 días antes y el día anterior | Titular y CSM, y FIRMA |
| Envío a firma en curso | 3 días antes de que venza | Titular y CSM, y FIRMA |
| Abono con fecha de fin (Vigente hasta) | 30 días antes y 7 días antes | Titular, y FIRMA |

Cada alerta sale una vez por umbral. Si cambia la fecha de vencimiento, se vuelve a avisar con la nueva.

**Mail de los lunes.** Un solo mail por persona, en este orden:

| Parte | Qué lleva | A quién |
|---|---|---|
| Novedades | El video y el artículo de la semana, cargados en Administración › Newsletter | Todos los usuarios de la empresa |
| Vencimientos de esta semana | Asuntos y envíos a firma que vencen de lunes a domingo, y el abono si termina esa semana (este solo al titular) | Titular y CSM |
| Tu semana en resumen | Una línea por tema: asuntos abiertos y cuáles esperan su respuesta, asuntos con novedades, finalizados, firmas en curso y completadas, documentos nuevos | Titular y CSM |

El mail de los lunes sale solo si activaste la newsletter de esa semana. Sin una newsletter activada, ese lunes no sale nada, tampoco el resumen. Las alertas de vencimientos no dependen de esto. Si el lunes no alcanzó el tiempo de la función, el martes y el miércoles manda lo que faltó.

**Newsletter.** En Administración › Newsletter, **Nueva newsletter**: el lunes en que sale, el video (título y enlace) y el artículo (título, bajada y enlace). Alcanza con uno de los dos. Los videos de YouTube muestran su miniatura en el mail; Vimeo, Loom y otros van como enlace. Se guarda como Borrador.

1. **Enviarme una prueba** te la manda al mail, como la ve un closer.
2. **Activar envío** la deja lista para salir ese lunes a las 9. Hasta las 9 se puede **Desactivar**, editar o borrar.
3. Después de salir queda como Enviada y ya no se edita.

**Baja.** El pie del mail de los lunes tiene «Dejar de recibir este mail». Lleva a una página que pide un clic, así un filtro de correo que abre el enlace no da de baja a nadie. Gmail y Apple Mail muestran además su botón de baja (List-Unsubscribe). Desde la misma página se vuelve a recibir. Las alertas no se dan de baja, porque suelen tener plazos. Cada cambio queda en el registro.

### Puesta en marcha

1. Corré `0032_resumen_y_alertas.sql` en Supabase › SQL Editor.
2. En Vercel cargá `PORTAL_CLAVE_AVISOS` con `openssl rand -hex 32`. `CRON_SECRET` y `RESEND_API_KEY` ya están por la firma electrónica.
3. Redeploy. Para probar sin esperar al lunes, llamá a la tarea con el mail de los lunes forzado. Manda de verdad a todos, una vez por persona y por semana. Para ver solo la newsletter, usá **Enviarme una prueba**.

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "https://www.firmasvc.com/api/portal/resumen?resumen=1"
```

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0032_resumen_y_alertas.sql` | Preferencia del mail de los lunes, newsletters y registro de lo que ya salió |
| `api/portal/resumen.ts` | Tarea diaria, alertas, mail de los lunes, prueba y página de baja |
| `components/portal/admin/Newsletter.tsx` | Administración › Newsletter |

## Logos de clientes

Cada empresa puede tener su logo. Se ve en el header del portal al lado del de FIRMA para todo su equipo, y en el CRM y los casos de esa empresa. Cuando un admin elige una empresa en el CRM, ve el logo de esa empresa.

### Puesta en marcha

En Supabase abrí **SQL Editor › New query**, pegá todo `supabase/migrations/0011_logos_clientes.sql` y apretá **Run**. Suma la columna `logo_url` a `organizaciones` y crea el bucket público `logos`, donde solo los admin de FIRMA pueden subir. Se puede correr más de una vez.

### Uso

En **Administración › Clientes › Editar** (o **Nuevo cliente**) tocá **Elegir logo**. PNG, JPG, WEBP o SVG de hasta 2 MB, mejor con fondo transparente. Se sube al guardar. **Quitar logo** lo borra.

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0011_logos_clientes.sql` | Columna del logo, bucket y permisos |
| `components/portal/logos.ts` | Subida, borrado y lectura del logo con caché |

## Servicios

Cada empresa carga lo que vende en **CRM legal › Servicios** (`/portal/crm/servicios`). Lo hace el titular, o vos desde la misma pantalla eligiendo la empresa en el CRM.

- **Nombre** y **código**. El código no se cambia después del alta porque lo usan las ventas ya cargadas.
- **Ticket**, opcional. Si está, aparece como monto sugerido al cargar una venta y se puede cambiar por un descuento. Si no hay precio fijo, se deja vacío y el monto se carga en cada venta.
- **Moneda del ticket**, solo si la empresa cobra en más de una moneda. Al elegir el servicio en una venta se propone su moneda, y el ticket se precarga solo si la venta queda en esa misma moneda.

### Monedas de cada empresa

FIRMA habilita en **Administración › Clientes › Editar** las monedas en que cobra cada empresa (hoy dólares y soles peruanos). Por defecto es solo USD y no cambia nada. Con más de una, el alta del cliente, **Editar datos** de la ficha y los servicios muestran un selector, y la primera de la lista es la que se propone. La moneda del cliente es la del contrato y la del plan de pagos: `{{MONEDA}}` sale USD o S/, `{{MONEDA_LETRAS}}` DÓLARES ESTADOUNIDENSES o SOLES, y `{{ESQUEMA_PAGOS}}` y `{{DETALLE_CUOTAS}}` usan la misma. Cambiar la moneda de un cliente no convierte los montos cargados. En la lista del CRM los totales van por moneda, sin convertir, y el CSV suma la columna Moneda.

La base rechaza un cliente o un servicio en una moneda que su empresa no tiene habilitada, también si lo carga Tina. Lo controla solo cuando la moneda cambia, así un cliente que quedó en una moneda después deshabilitada se sigue editando (migración 0072, pruebas en `supabase/pruebas/monedas.sql` y `scripts/pruebas/monedas.mjs`).
- **Modelo de contrato**, solo FIRMA. Un Word con los datos a completar marcados, por ejemplo `[NOMBRE Y APELLIDO]`. Opcionalmente, uno distinto para pago total; si no está, Claude adapta el general.

## Contratos del CRM con firma electrónica

El CRM y la firma electrónica funcionan como un solo circuito. Reemplaza a los borradores que armaba Claude en Drive.

1. **Modelo por servicio.** FIRMA carga los contratos modelo en Word en **Documentos › Contratos de servicio**, comunes o exclusivos de una empresa. El titular elige cuál usa cada servicio en **CRM legal › Servicios**, y uno distinto para pago total si hace falta.
2. **Variables.** El Word lleva variables entre llaves dobles, por ejemplo `{{NOMBRE}}`, `{{DOMICILIO}}` o `{{DETALLE_CUOTAS}}`. La lista completa está en **Servicios › Variables de los modelos**, con un botón para copiar cada una. Funcionan en el cuerpo, en tablas, encabezados y pies, aunque Word las parta en tramos. Un texto puede depender de un dato. `{{#VARIABLE}}…{{/VARIABLE}}` sale si hay dato, `{{^VARIABLE}}…{{/VARIABLE}}` si no lo hay y `{{#VARIABLE=valor}}…{{/VARIABLE}}` si el dato es ese valor, por ejemplo `{{#PLAZO_MESES=4}}4 (CUATRO){{/PLAZO_MESES}}` para el plazo que se elige en la ficha (`{{^VARIABLE=valor}}` es lo contrario). La comparación no distingue mayúsculas ni tildes. El tramo abre y cierra en el mismo párrafo, y si la variable comparada está vacía el portal avisa que falta. Si un tramo que no sale se lleva todo el texto del párrafo, el párrafo se borra entero. Así una cláusula que solo vale en cuotas va entre `{{#MODALIDAD=Cuotas}}` y `{{/MODALIDAD}}` y con pago total desaparece; si tiene número va al final de su cláusula para que la numeración no salte.
3. **Vista previa.** Al cargar la venta el portal completa el modelo con la ficha y el plan de pagos, lo pasa a PDF con Google Drive y lo muestra en la ficha. Con **Descargar PDF** se baja el archivo, por ejemplo para subirlo a otro lado. Si falta un dato obligatorio (por ejemplo el domicilio) avisa y no deja mandarlo hasta completarlo y generarlo de nuevo. Una variable que no existe queda tal cual y también se avisa.
4. **Firma.** Con **Mandar a firmar**, el cliente y quien firma por la empresa reciben su enlace y firman a la vez. Quien firma por la empresa se define en **Servicios › Quién firma por la empresa**; si está vacío, firma el titular.
5. **Seguimiento.** La ficha muestra en vivo quién abrió y quién firmó, con botones para copiar el enlace o reenviar el mail. El envío también aparece en **Firma electrónica**.
6. **Cierre.** Cuando firman los dos, el cliente pasa solo a **Firmado**, el contrato de servicio queda enlazado al envío y el PDF firmado se descarga desde la ficha.

Lo puede usar cualquier rol con acceso al CRM. Mientras hay un envío en curso no se puede generar otro; si se anula, se rechaza o vence, se genera y se manda de nuevo.

**Contratos que no salen del modelo.** En **Firma electrónica › Nuevo envío** se puede elegir un **Cliente del CRM** de la empresa (opcional). El envío queda atado a ese cliente: lo ve quien ve al cliente, aparece en su ficha en **Otros documentos vinculados** y, cuando firman todos, el cliente pasa a Firmado con el enlace al documento. Al elegir el cliente se propone como primer firmante.

**Rechazos y vencimientos.** Si el último envío de un cliente pendiente se rechaza, vence o se anula, la lista del CRM lo marca en rojo (Firma rechazada, Envío vencido o Envío anulado) y la ficha muestra en rojo cómo terminó, con el motivo del rechazo, para volver a mandarlo. Quien mandó el envío además recibe el mail de rechazo, como antes.

### Puesta en marcha

1. En Supabase corré `0014_crm_domicilio.sql` y `0015_crm_firma_unida.sql`.
2. En Vercel tienen que estar `GOOGLE_CREDS_JSON` y `GOOGLE_SUBJECT`, que ya se usaban para Drive. Drive se usa solo para pasar el Word a PDF: el documento temporal se borra al terminar.
3. Cargá los modelos en Word con sus variables en Documentos y elegilos en cada servicio.

`ANTHROPIC_API_KEY` y la carpeta de revisión de Drive de cada empresa ya no se usan para los contratos. La tabla `crm_borradores` y el bucket `modelos` quedan en la base sin uso.

| Archivo | Para qué |
|---|---|
| `supabase/migrations/0015_crm_firma_unida.sql` | Modelo por servicio desde la biblioteca, firmante de la empresa, vista previa y envío atado al cliente |
| `api/_lib/variables.ts` | Lista de variables y cómo se calcula cada una. La usan el servidor y el portal |
| `api/_lib/word.ts` | Completa las variables del Word y lo pasa a PDF con Drive |
| `api/firma/sobres.ts` | Acciones `crm_vista`, `crm_pdf` y `crm_enviar` |
| `api/firma/firmar.ts` | Al completarse la firma, pasa el cliente a Firmado |
| `components/portal/crm/contratoFirma.tsx` | Contrato, vista previa, envío y seguimiento en la ficha |
| `components/portal/crm/Servicios.tsx` | Modelo de cada servicio, quién firma por la empresa y lista de variables |

## Migraciones, pruebas y marca

### Migraciones con Supabase CLI

Las migraciones viven en `supabase/migrations/` (antes `supabase/migraciones/`) con el mismo nombre de siempre, `NNNN_descripcion.sql`. Supabase CLI las lee de ahí y en ese orden. Una migración nueva lleva el número siguiente.

Se pueden seguir corriendo a mano en **SQL Editor**, como hasta ahora. Para pasar a `supabase db push`, hay que hacer una vez la línea base, así la CLI sabe que las que ya están en producción no se vuelven a correr:

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <ref del proyecto, en Project Settings › General>
```

```bash
npx supabase migration list
```

Después, por cada migración que ya corriste en el SQL Editor y la lista muestra solo en Local, marcala como aplicada (sin correrla). Por ejemplo, para todas hasta la 0035:

```bash
npx supabase migration repair --status applied 0001 0002 0003 0004 0005 0006 0007 0008 0009 0010 0011 0012 0013 0014 0015 0016 0017 0018 0019 0020 0021 0022 0023 0024 0025 0026 0027 0028 0029 0030 0031 0032 0033 0034 0035
```

Desde ahí, `npx supabase db push` corre solo las nuevas. `supabase/config.toml` describe el login del portal para la base local (sin registro abierto, contraseña de 10 con letras y números, TOTP). No cambia producción salvo que se use `supabase config push`.

### Pruebas

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | Revisa los tipos de TypeScript de todo el proyecto |
| `npm run marca:verificar` | Compara los colores de `api/_lib/marca.ts` con los de `index.css` |
| `npm run db:probar` | Corre todas las migraciones sobre un Postgres vacío en memoria (PGlite) y después las pruebas de `supabase/pruebas/` |

`db:probar` no necesita Docker ni toca producción. `supabase/pruebas/_supabase.sql` simula lo mínimo de Supabase (roles, `auth.uid()`, `auth.jwt()`, Storage). `aislamiento_negocios.sql` comprueba que un negocio no lee, carga, edita ni borra datos de otro, lo que ve cada rol, y que el admin sin segundo factor no ve nada. Cada prueba nueva va en un archivo `.sql` en esa carpeta y usa `pruebas.como(usuario, aal)` para actuar como un usuario y `pruebas.ok(condición, mensaje)` para comprobar.

GitHub Actions (`.github/workflows/verificar.yml`) corre las tres en cada push y, además, aplica todas las migraciones sobre la imagen real de Supabase.

### Tokens de diseño

Colores, radios, sombras y tipografías están en `index.css`, dentro de `@theme`. Cada token se usa como clase de Tailwind: `text-peligro`, `bg-bosque-suave`, `shadow-hoja`, `rounded-tarjeta`. Para aplicar un manual de marca se cambian los valores ahí, sin tocar componentes.

| Grupo | Tokens |
|---|---|
| Marca | `marfil`, `marfil-oscuro`, `marfil-claro`, `carbon`, `tinta`, `piedra`, `calido`, `bosque`, `bosque-dark`, `bosque-suave`, `bosque-claro` |
| Portal | `papel` (tarjetas), `borde` (campos, 3,6 a 1 sobre blanco), `borde-suave` (tarjetas), `separador` (filas), `grafito` (sección activa del lateral), `niebla` (estados y fichas neutras), `lateral-texto` y `lateral-tenue` (barra lateral) |
| Líneas | `linea`, `linea-suave` |
| Estados | `peligro`, `peligro-fuerte`, `peligro-suave`, `peligro-borde`, `peligro-claro`, `aviso`, `aviso-suave`, `aviso-claro`, `urgente`, `exito`, `exito-suave` |
| Semánticos | `superficie`, `superficie-alta`, `superficie-baja`, `texto`, `texto-suave`, `acento`, `acento-suave`, `sobre-acento`, `linea-tarjeta`. Nombran el uso y apuntan a los de marca |
| Radios | `control`, `tarjeta` (0, ángulo recto) y `pastilla` |
| Sombras | `suave`, `hoja`, `flotante`, `relieve` (tarjetas de video de los protocolos) |
| Tipografía | `font-sans` (Archivo), `font-heading` (Bitter), `font-portal` (Archivo variable, solo en el portal) |

Los mails, el PDF firmado y los dibujos en canvas no leen CSS. Toman los colores de `api/_lib/marca.ts`, que tiene que coincidir con `index.css`; `npm run marca:verificar` lo controla. No escribas colores con `[#...]` ni `rgba(...)` en los componentes ni en los mails: si falta uno, sumalo como token. Las transparencias van con el modificador de Tailwind sobre un token (`border-tinta/15`, `bg-marfil/8`) y, en un `style` o una variable CSS, con `color-mix(in srgb, var(--color-tinta) 15%, transparent)`.

Lo nuevo conviene escribirlo con los semánticos (`bg-superficie-alta`, `text-texto-suave`, `bg-acento`): si mañana cambia el manual de marca, se cambia a qué apuntan y nada más. Están en un `@theme inline`, así `acento` sigue a `bosque` también dentro de `.portal`, donde pasa a tinta. Los nombres de marca siguen valiendo y no hace falta migrar lo que ya está escrito. Las reglas propias de `index.css` (`.rule`, `.cifra`, `.tabla`, las tarjetas) tampoco llevan colores escritos a mano.

`npm run marca:verificar` también controla el contraste WCAG 2.2 AA de los pares que usa el portal: 4,5 a 1 para texto y 3 a 1 para el contorno de un campo. Si cambiás un color y deja de pasar, el script dice qué par falla y con cuánto.

### Diseño del portal

El portal va en negro, como los posteos de @agustin.legales, con una escala de aplicación distinta de la de la landing. Todo vive dentro de `Marco` (`components/portal/ui.tsx`), que lleva la clase `.portal`. Adentro de `.portal` el verde de la marca se redefine a tinta, así cada `bg-bosque`, `text-bosque` o `border-bosque` pasa a negro sin tocar componentes. Los mails van en negro como el portal (ver la sección 4). La web pública y el PDF firmado siguen en verde bosque.

| Pieza | Cómo es |
|---|---|
| Tipografía | Archivo variable con peso y ancho (`@fontsource-variable/archivo`), alojada en firmasvc.com y cargada solo al entrar al portal. Títulos en 800 con interletra cerrada (`p-titulo`, `p-titulo-grande`). La volanta (`p-volanta`, `.eyebrow`) va en mayúsculas expandidas, salvo adentro de cifras, listas y tarjetas, donde es un dato y va con mayúscula inicial |
| Resaltado | La palabra clave de un título va en caja negra en ángulo recto (`resalte`). En los títulos, todo lo que antes era `text-bosque` se ve así. `ondulado` subraya a mano alzada, como en el saludo del inicio |
| Barra lateral | Tinta, 264 px, fija en computadora, con la palabra firma arriba. Bloque de la empresa con su logo, rol y plan; si la persona es miembro de varios negocios, ese bloque es el selector. Secciones agrupadas en Expediente y Tu negocio (para FIRMA, Clientes, Gestión y FIRMA), con contadores de lo que espera en Asuntos y en Firmas |
| Celular | Barra superior tinta con el logo y el menú, y barra inferior con las cuatro secciones más usadas según el rol y Más. Las acciones de cada encabezado van en una fila que se desliza, con la principal primero |
| Encabezado | `Encabezado` es compacto: volanta, título, bajada en 16 px y acciones a la derecha |
| Bordes | Como los posteos. Tarjetas de 20 px de radio (`p-tarjeta`, cifras), botones y campos de 12 px (`--radius-control` dentro de `.portal`), estados en pastilla y las cajas de resaltado en ángulo recto |
| Botones | `Marco` envuelve todo en `DensidadBotones` compacta: botones de 36 a 48 px, el principal en negro y el secundario sobre papel. La landing sigue igual |
| Campos | `claseInput` con borde `borde` (3,6 a 1), foco de 2 px en tinta, etiquetas de 13 px (`Campo`). El foco visible de teclado vale para todo el sitio |
| Estados | `Etiqueta` en pastilla de 12 px. `bosque` es negra llena (activo, firmado), `tinta` con borde (finalizado, en pausa), `piedra` gris niebla (en espera) y `alerta` roja |
| Protocolos | Portada «Un contrato no es desconfianza. Es claridad.» y cada protocolo como la tarjeta de video del posteo (`TarjetaProtocolo.tsx`). Si el enlace es de YouTube, Vimeo, Loom o un mp4, el círculo es play y el video se abre en el portal; si es un archivo, descarga; si es otro enlace, lo abre. Si es un protocolo del sitio con video de presentación en `videos.ts`, reproduce ese video y debajo ofrece «Abrir el protocolo» |

El inicio (`Inicio.tsx`) muestra lo que la persona tiene que resolver, con datos reales: firmas que le faltan firmar o vencen en tres días, asuntos que esperan su respuesta o vencen en una semana, pedidos de contrato sin enviar, problemas con el débito y, para el closer, clientes del CRM con la firma pendiente. Arriba van las cifras y al costado el plan, la agenda y los accesos. FIRMA ve un inicio propio con los problemas de cobro, los errores de sellado, los pedidos nuevos y los asuntos que vencen en la semana.

## Multitenant: membresías, equipo, variables, planes y bitácora

Etapa 2, migraciones 0036 a 0043.

| Migración | Qué hace |
|---|---|
| `0036_membresias.sql` | Una persona puede pertenecer a varios negocios, con rol y áreas en cada uno. Trabaja en uno por vez: `perfiles.organizacion_id`, `rol` y `areas` reflejan la membresía activa, así lo que ya leía el perfil sigue igual. `cambiar_organizacion(org)` pasa a otro negocio. Desactivar una membresía corta el acceso a ese negocio en el acto. La API de Usuarios sigue escribiendo el perfil y la membresía se crea sola |
| `0037_equipo.sql` | `equipo_miembros`: closers, setters, account managers y CSM de cada negocio, con o sin cuenta. Cada cliente del CRM puede llevar `closer_id`, `setter_id` y `responsable_id`. Lo ve todo el negocio y lo administra el titular. No se borran, se desactivan |
| `0038_claves_por_negocio.sql` | Las tablas hijas apuntan al padre por `(organizacion_id, id)`. La base rechaza que un pago, caso, contrato, mensaje o pago de abono apunte a algo de otro negocio |
| `0039_variables_negocio.sql` | Variables propias de cada negocio para los modelos de contrato, por negocio (`org_variables_valor`) o por cliente (`crm_clientes.datos_extra`). Se validan clave y tipo. Las 28 fijas de `api/_lib/variables.ts` están reservadas en `variable_de_sistema()`; si se suma una allá, va también ahí (`npm run db:probar` lo controla) |
| `0040_planes_producto.sql` | `plan_producto` (Radar, Escudo, Blindaje) convive con el plan de servicio (Gold, Black, Eminent). Solo habilita funcionalidades nuevas. La matriz está en `planes_funcionalidades` y las excepciones de un negocio en `org_funcionalidades`. Se consulta siempre con `tiene_funcionalidad(org, clave)` y `limite_funcionalidad(org, clave)` |
| `0041_bitacora.sql` | `registro_accesos` pasa a ser la bitácora: cada registro con su negocio, marca de si lo hizo FIRMA, encadenado por hash e inmutable. El titular lee la de su negocio. `bitacora_verificar(org)` recalcula la cadena. Los registros anteriores quedan fuera de la cadena |

| `0042_cifrado_datos.sql` | DNI, teléfono y domicilio de los clientes del CRM se guardan cifrados (pgcrypto, AES) con la clave `crm_datos` de Supabase Vault. Quien guarda sigue escribiendo `dni`, `telefono` y `domicilio`: un trigger los cifra y deja la columna vacía. En un update, `null` deja el dato, `''` lo borra y un valor lo reemplaza. `crm_clientes_resumen` los devuelve descifrados solo a quien puede ver el negocio y a las funciones del servidor. `dni_indice` y `telefono_indice` (HMAC con la clave `crm_indices`) sirven para buscar por igualdad. El historial anota «(dato protegido)» en vez del valor, también en lo que ya tenía |
| `0043_acceso_vigente.sql` | `acceso_vigente(usuario)` da el negocio activo solo si el perfil, el negocio y la membresía están activos. Las funciones del servidor que atienden a usuarios de clientes (firma, avisos y pagos) lo consultan antes de operar, así desactivar una membresía corta también la API |

### Pantallas

| Dónde | Qué |
|---|---|
| Barra lateral del portal | Selector de negocio en el bloque de la empresa, solo para quien es miembro de más de uno. Al cambiar, el portal vuelve al inicio con el negocio nuevo |
| CRM › Equipo (`/portal/crm/equipo`) | Alta, edición y baja (desactivar) del equipo comercial. Lo administra el titular |
| CRM › Servicios › Variables de la empresa (`/portal/crm/variables`) | Variables propias y los valores de las de ámbito empresa. Las de ámbito cliente se cargan en la ficha y en Nuevo cliente, bajo «Datos propios de la empresa»; una obligatoria sin elegir no deja crear el cliente |
| Ficha del cliente | Closer, setter y responsable elegidos del equipo, y los datos propios de la empresa. El responsable anotado a mano se sigue viendo hasta que se elige a alguien |
| Bitácora (`/portal/bitacora`) | Solo titular. Movimientos de su empresa, lo que hizo FIRMA marcado, y «Verificar» para recalcular la cadena |

Los contratos del CRM completan también las variables propias: las de la empresa con su valor y las de cliente con la ficha. Una variable propia obligatoria sin valor frena el envío, como las del sistema.

Los avisos por mail de asuntos y documentos, las alertas de vencimientos y el firmante por defecto de la empresa salen de las membresías: alguien que pertenece a dos negocios los recibe de los dos. El mail de los lunes llega uno solo por persona, con la newsletter una vez y un bloque de vencimientos y resumen por cada negocio.

### Funciones con el token del usuario

Las funciones que atienden a usuarios (`api/portal/avisos.ts`, `api/firma/sobres.ts`, `api/pagos/activar.ts` y `api/pagos/gestionar.ts`) traen lo que pide la persona (la novedad, el mensaje, el archivo o el asunto que avisa, el envío a firma, el cliente del CRM, el abono) con `clienteDelUsuario(request)` de `api/_lib/acceso.ts`: un cliente de Supabase con su token y la clave pública. Esa lectura pasa por las mismas políticas que el portal, así lo que no se ve en pantalla tampoco se alcanza por la API, aunque el código de la función tenga un error. Los controles de la función (`puedeOperar`, rol, empresa) siguen, como segunda barrera.

La clave de servicio queda para lo que sí saltea permisos: validar el token, buscar los mails de otras personas, escribir registros del sistema (eventos de firma, bitácora, turnos de aviso), los archivos de Storage, la tarea diaria, los avisos de dLocal Go y la administración de usuarios. Las funciones necesitan `SUPABASE_ANON_KEY` o, si no está, `VITE_SUPABASE_ANON_KEY`, que en Vercel ya existe.

Las escrituras siguen con la clave de servicio a propósito. Se revisaron una por una (estado de los envíos y los firmantes, contratos firmados del CRM, turnos de aviso de los asuntos, abonos y sus pagos, bitácora) y ninguna la puede hacer un usuario del negocio por las políticas: son movimientos del sistema, que la función hace después de validar quién pide y qué. Pasarlas al token obligaría a abrir esas tablas a escritura, que es peor.

### Lecturas en la bitácora

Migración `0046_bitacora_lecturas.sql`. Postgres no registra un SELECT, así que el portal avisa con `bitacora_lectura(tipo, id)` (`components/portal/lecturas.ts`) cuando se abre algo, y la base decide si se anota:

| Qué se abre | Dónde | Se anota |
|---|---|---|
| Un negocio (`negocio`) | CRM, al elegir la empresa | Solo si es FIRMA |
| La ficha de un cliente (`crm_cliente`) | Ficha del CRM | Siempre: muestra DNI, teléfono y domicilio |
| Su perfil conductual (`perfil_conductual`) | Ficha, sección Perfil | Siempre |
| Un asunto (`asunto`) | Detalle del asunto | Solo si es FIRMA |
| Un envío a firma (`firma_sobre`) | Detalle del envío | Solo si es FIRMA |

El negocio sale del objeto, no de quien llama, y si la persona no lo puede ver no se anota nada. La misma persona abriendo lo mismo cuenta una vez cada 30 minutos. El titular lo ve en Bitácora con el nombre del cliente, el asunto o el envío; lo de FIRMA, marcado. Las lecturas entran en la cadena como cualquier otro movimiento.

### Staff de FIRMA

Migración `0047_staff_firma.sql`. `perfiles.es_staff_firma` se calcula sola del rol admin y `es_staff()` la consulta con la verificación en dos pasos, como `es_admin()`. La base impide que alguien de FIRMA tenga un negocio asignado. Para sumar a alguien de FIRMA se le sigue dando el rol admin desde Administración › Usuarios. Lo nuevo usa `es_staff()`; lo que ya usa `es_admin()` o `rol === 'admin'` sigue igual, porque es la misma regla.

## Perfil conductual del cliente

Migración `0045_perfiles_conductuales.sql`. Es la versión 0: trabaja con lo que el CRM ya tiene y con lo que registra el equipo. Cuando entre Fathom, los hallazgos de las llamadas se suman como señales de origen `llamada`, sin cambiar el modelo. Solo en negocios con la funcionalidad `perfiles_conductuales` (plan Blindaje o excepción en `org_funcionalidades`). Lo ven y lo deciden FIRMA, el titular y el CSM, como los casos de conflicto.

| Pieza | Qué es |
|---|---|
| `arquetipos` | Catálogo cerrado de FIRMA: Expectativa de resultado garantizado, Sensibilidad al precio, Baja adopción y Escalada temprana. Cada uno con umbral de puntos, ventana (180 días) y vigencia (90 días) |
| `senal_tipos` | Lo que suma a cada arquetipo y cuántos puntos. Las de origen `crm` salen solas; las `manual` las carga el equipo |
| `perfil_senales` | La evidencia de cada cliente. Una señal no se edita: se descarta con un motivo |
| `perfiles_conductuales` | La propuesta (`propuesto`) y la decisión de una persona (`confirmado` o `rechazado`, con quién y cuándo). Todo perfil vence solo (`vencido`) |

**Señales automáticas.** Cuota pendiente con más de 7 días de atraso (solo si el negocio sigue la cobranza), caso de conflicto por promesa o expectativa, caso por cobro, contracargo, caso en legales o difusión y caso abierto dentro de los 60 días del onboarding.

**Cómo se propone.** `perfil_sincronizar(cliente)` trae las señales del CRM, pasa a vencido lo que cumplió su fecha y propone cada arquetipo que suma el umbral con señales no descartadas dentro de la ventana. No propone si ya hay uno abierto, ni repite un perfil rechazado si no hay evidencia nueva. La ficha lo llama al abrirse.

**Decisión.** `perfil_decidir(perfil, confirmar, motivo)`. Rechazar exige motivo. Confirmar renueva la vigencia. Las dos quedan en la bitácora del negocio. Los perfiles no se cambian por fuera de estas funciones.

**Pantalla.** Ficha del cliente › Perfil conductual: los perfiles abiertos con las señales que los sostienen y los botones Confirmar y Rechazar, el formulario para registrar una señal (qué hizo o dijo el cliente, no opiniones) y las listas de todas las señales y de los perfiles anteriores. Sin la funcionalidad, el titular ve una línea con lo que ofrece Blindaje.

Para cambiar el catálogo (un arquetipo, un peso o un umbral) se agrega una migración con el `insert ... on conflict do update`, como en la 0045.

## Llamadas de Fathom y cola de trabajos

Fase 4, migraciones 0048 a 0052. Las llamadas que el equipo graba con Fathom llegan por webhook, se guardan cifradas y quedan a nombre del cliente por su mail. El análisis con Claude (fase 5) va a trabajar sobre esto sin cambiarlo.

| Migración | Qué hace |
|---|---|
| `0048_cola_trabajos.sql` | `cola_trabajos` y sus funciones, solo para el servidor: `cola_encolar` (con clave de idempotencia), `cola_tomar` (con `for update skip locked` y reserva que vence), `cola_terminar` y `cola_fallar`. Un fallo espera 1, 4, 16, 64 minutos y así hasta 6 horas; después de 6 intentos queda `fallido`. El payload lleva solo ids. FIRMA lee la cola |
| `0049_integraciones_fathom.sql` | `integraciones`: una URL de Fathom por integrante del equipo, porque en Fathom los webhooks son de cada usuario y el aviso no dice de quién es. Cada uno usa su propia cuenta de Fathom, también la gratuita. El token de la URL lo genera la base y se ve una sola vez; queda solo su hash. El secreto de firma (`whsec_…`) va a Vault. Estados `pendiente` (falta el secreto), `activa` y `pausada`. Conecta el titular, cada integrante con cuenta en el portal la suya (`equipo_vincular_mi_cuenta` une su cuenta con su ficha por el mail) y quien no tiene cuenta, con el enlace de conexión. `webhook_recepciones` guarda el id de cada aviso, sin el cuerpo. Exige la funcionalidad `fathom` |
| `0050_interacciones.sql` | `interacciones`: cada llamada con su metadata (título, horario, duración, quién grabó, participantes sin mails) y el contenido (transcripción, invitados y enlace a Fathom) cifrado con la clave `interacciones_contenido` de Vault, por 90 días. `interaccion_registrar` la da de alta desde el webhook en un solo paso; `interaccion_vincular` cruza los mails con el equipo y los clientes; `interaccion_asignar` asigna el cliente a mano. También el barrido de la cola con pg_cron |

### Cómo llega una llamada

1. Fathom manda el aviso a `/api/webhooks/fathom/<token>` (`api/webhooks/fathom.ts`; `vercel.json` pasa el token como parámetro).
2. La función busca la integración por el hash del token y verifica la firma con el secreto: headers `webhook-id`, `webhook-timestamp` y `webhook-signature` (Standard Webhooks, HMAC SHA256), con 5 minutos de tolerancia. Si no coincide, responde 401 y no toca nada.
3. `interaccion_registrar` anota la recepción, guarda la llamada cifrada y encola `interaccion_vincular`. Si el aviso o la grabación ya habían llegado, no duplica. Si la integración está pausada o el plan ya no incluye Fathom, el aviso se anota como ignorado.
4. La función responde 200 y procesa el trabajo después de responder (`waitUntil` de `@vercel/functions`). Lo que no termine lo retoma el barrido.
5. `interaccion_vincular` marca la llamada como `vinculada`. Si un solo cliente del CRM tiene el mail de algún invitado, la llamada queda a su nombre. Si no hay ninguno o hay más de uno, queda sin cliente para asignarla a mano. Una asignación hecha a mano no la pisa un nuevo vínculo.

Del aviso se guarda solo lo necesario. El resumen y las tareas que arma Fathom se descartan. Fuera del contenido cifrado no queda ningún mail.

### Quién ve qué

| | Titular | CSM | Closer y setter | FIRMA |
|---|---|---|---|---|
| Conexiones de Fathom | Ve y administra | Ve | La suya, si tiene cuenta en el portal | Ve y administra |
| Llamadas (metadata) | Todas | Todas | Las que grabó o en las que participó (por su cuenta vinculada en Equipo) | Todas |
| Asignar el cliente | Sí | Sí | No | Sí |
| Contenido | Nadie desde el portal. Lo lee el servidor. Lo que llega a las personas es el análisis (sección Análisis de llamadas de venta), que queda en la bitácora | | | |

Conectar, generar una URL nueva, guardar el secreto, pausar, desconectar y asignar quedan en la bitácora del negocio.

### Pantalla

CRM › Llamadas (`/portal/crm/llamadas`):

- **Resumen.** Llamadas, tiempo grabado, duración promedio y porcentaje sin cliente de las últimas 12 semanas, las llamadas por semana, el detalle por integrante y las conexiones para revisar: falta el secreto, enlace sin usar o vencido, pausada, o sin llamadas hace más de 7 días.
- **Conexiones** (titular, CSM y FIRMA). El estado de cada integrante. El titular tiene «Conectar»: genera la URL, que se ve una sola vez, con los pasos para cargarla en Fathom y el campo del secreto. También tiene «Enviar enlace», «URL nueva» (invalida la anterior), Pausar, Reanudar y Desconectar. Las llamadas que ya llegaron quedan.
- **Llamadas.** Las recibidas, con el filtro «Solo las que no tienen cliente» para asignarlas a mano.
- **Mi Fathom** (closer, setter o CSM que está en Equipo con el mail de su cuenta del portal). Conecta su propia cuenta, sin pasar por el titular, y ve solo sus llamadas.

Los pasos llevan el enlace directo a la sección de Fathom donde se crea el webhook: [Settings › API Access](https://fathom.video/customize#api-access-header). Ahí se elige «tus grabaciones» y que el aviso incluya la transcripción.

**Enlace de conexión.** Para quien graba con su Fathom personal y no tiene cuenta en el portal. El titular lo genera en Conexiones y lo manda por WhatsApp o mail. La página `/conectar-fathom/<enlace>` es pública. Muestra a quién conecta y de qué negocio, la URL del webhook y los pasos, y recibe el secreto. Nada más del CRM. Vale 7 días, se usa una vez y generar otro anula el anterior. La URL se deriva del enlace (HMAC), así abrirlo dos veces muestra la misma sin guardarla.

Sin la funcionalidad `fathom` en el plan, la pantalla lo avisa. La traen los planes de producto (Radar, Escudo y Blindaje) y, desde la migración `0052_funcionalidades_por_plan_servicio.sql`, el plan de servicio **Eminent**, aunque el negocio no tenga plan de producto. Los planes de servicio que incluyen funcionalidades están en `planes_servicio_funcionalidades`; para sumar otra, un `insert` ahí. Una excepción de `org_funcionalidades` sigue mandando sobre los dos planes.

### Puesta en marcha

1. Correr las migraciones 0048 a 0050.
2. La 0050 activa **pg_cron** y **pg_net** y agenda `cola_barrer` cada minuto, si el proyecto tiene las dos extensiones disponibles (en Supabase están). Para comprobarlo: `select jobname, schedule from cron.job;`. Si no quedó agendado: `select cron.schedule('cola_barrer', '* * * * *', 'select public.cola_barrer()');`.
3. En Supabase › SQL Editor, cargar los dos secretos del barrido (ya cargados en producción el 3 de noviembre de 2026):
   ```sql
   select vault.create_secret('https://www.firmasvc.com', 'cola_url', 'Base del portal para el barrido de la cola');
   select vault.create_secret(encode(gen_random_bytes(32), 'hex'), 'cola_secreto', 'Clave del barrido de la cola');
   ```
   La clave vive solo en Vault: `/api/cola/procesar` la valida contra la base con `cola_clave_valida()` (migración `0051_cola_clave.sql`). `COLA_SECRETO` en Vercel es opcional; si se carga, tiene que ser el mismo valor. Sin estos secretos las llamadas se procesan igual en caliente desde el webhook. Solo falta el reintento automático.
4. Nada más en Vercel: el webhook y el barrido usan las variables de Supabase que ya están.
5. Probar grabando una llamada corta de un par de minutos (Fathom documenta «Send test payload» como próximo) y mirar la cola: `select tipo, estado, intentos, error from cola_trabajos order by id desc limit 20;`.

La firma sigue lo que documenta Fathom: la clave es lo que sigue a `whsec_` decodificado de base64. Falta confirmar con una cuenta real los nombres de los campos del aviso: `recording_id`, `title`, `recording_start_time`, `recording_end_time`, `calendar_invitees`, `recorded_by` y `transcript` con `speaker`, `text` y `timestamp`. Está marcado «verificar con una cuenta real» en `api/webhooks/fathom.ts`.

Para sumar un tipo de trabajo a la cola: un procesador en `api/_lib/cola.ts` y `cola_encolar('tipo', negocio, '{"id": …}', 'tipo:' || id)` desde la base o la API.

## Análisis de llamadas de venta

Fase 5, migración `0067_analisis_llamadas.sql`. Cada llamada de un negocio con la funcionalidad `analisis_llamadas` se analiza sola al quedar vinculada. Eminent la trae desde esta migración y los planes de producto la traían desde la 0040. El método es el de la skill perfil-riesgo-prospecto v1.1. Claude codifica lo que dijo el prospecto con un libro de códigos cerrado, la base calcula el puntaje y FIRMA revisa cada análisis antes de que lo vea el negocio.

### Cómo se analiza una llamada

1. Al pasar de recibida a vinculada, el disparador `interacciones_despues` crea el análisis pendiente y encola `interaccion_analizar`. La carga manual hace lo mismo. Desde el portal, titular, CSM y FIRMA lo piden con «Analizar» (`analisis_solicitar`). Las llamadas que ya estaban vinculadas antes de la 0067 no se analizan solas.
2. El barrido de la cola (`/api/cola/procesar`) lee la llamada descifrada con `analisis_contenido` (solo servidor). `api/_lib/analisis/transcripcion.ts` arma la transcripción con roles (Vendedor, Prospecto o Hablante) en lugar de nombres, y sin mails ni teléfonos. Los montos quedan.
3. `claude-haiku-5-5` clasifica la etapa. Si no es venta, el análisis queda en `no_aplica` y la llamada en `clasificada`, con su etapa en `etapa_comercial`.
4. Si es venta, `claude-opus-5-5` con esfuerzo medio y salida estructurada codifica con las instrucciones de `docs/ANALIZADOR_VENTA.md` (`api/_lib/analisis/analizar.ts`).
5. El servidor verifica que cada cita aparezca textual en lo que dijo quien corresponde. La que no aparece pasa a descartes y no cuenta. La que aparece toma el minuto de la intervención.
6. `analisis_guardar` puntúa con `analisis_puntuar`, cifra el informe con la clave `interacciones_contenido` y lo deja en revisión. En claro quedan solo los códigos, las intensidades y los puntajes.

Un error se reintenta como cualquier trabajo de la cola. En el último intento el análisis pasa a `error` con el detalle, que ve FIRMA. Un trabajo que agotó los intentos sin llegar a anotarlo también se informa como error en el listado.

### Puntaje

Lo calcula la base, nunca el modelo, así la misma entrada da siempre el mismo resultado y FIRMA puede corregir sin volver a llamar a Claude. Es la suma de peso por intensidad de los códigos de riesgo menos la de los protectores, con mínimo cero. Bandas de 0 a 5 bajo, de 6 a 11 medio y de 12 en adelante alto. Las reglas de mínimo solo suben la banda.

| Regla | Condición | Banda mínima |
|---|---|---|
| R1 | C1 con intensidad 2 | Alta |
| R2 | D1 y B1 a la vez | Alta |
| R3 | E1 con intensidad 2 | Alta |
| R4 | A1 sin corrección del vendedor | Media |
| R5 | B5 con intensidad 2 | Media |

D1 con intensidad 2 activa la alerta de vulnerabilidad. Con confianza `no_evaluable` (el prospecto dijo menos de 300 palabras) no hay banda.

### Estados

| Estado | Qué ve el negocio | Qué ve FIRMA |
|---|---|---|
| `pendiente` | Analizando | Analizando |
| `en_revision` | En revisión de FIRMA | El informe completo para revisar |
| `aprobado` | La banda y el informe, sin las correcciones de FIRMA ni lo descartado | Todo |
| `descartado` | Descartado por FIRMA, con el motivo | Todo |
| `no_aplica` | La etapa (Seguimiento, Soporte...) | La clasificación, con «Analizar como venta» |
| `limite` | Sin análisis este mes | Puede pedirlo sin límite |
| `error` | No se pudo analizar, con «Volver a pedir» | El detalle del error |
| `reemplazado` | No se muestra | No se muestra |

Closers y setters no ven análisis. La tabla `interaccion_analisis` no se lee ni se escribe directo: todo pasa por funciones.

### Revisión de FIRMA

CRM › Llamadas, columna Análisis. El filtro «Solo las que esperan revisión de FIRMA» deja las que están para revisar. En el informe:

- **Descartar un código** pide motivo (`analisis_corregir`). La base recalcula el puntaje y lo anota en `correcciones`. «Restaurar» lo deshace. Solo en revisión.
- **Aprobar** (`analisis_aprobar`). Desde ahí lo ven el titular y el CSM.
- **Descartar el análisis** (`analisis_descartar`) pide un motivo, que ve el negocio. Sirve también para retirar uno ya aprobado.
- **Volver a analizar** y **Analizar como venta** (`analisis_solicitar`) crean un análisis nuevo y dejan el anterior como reemplazado. FIRMA no tiene límite del plan.

En «Ver como», FIRMA ve lo mismo que vería el negocio. Quedan en la bitácora `analisis_solicitado`, `analisis_corregido`, `analisis_aprobado`, `analisis_descartado`, `interaccion_cargada` y `lectura_analisis` (una vez cada 30 minutos por persona).

### Perfil conductual

Al aprobar, si el negocio tiene `perfiles_conductuales`, los códigos con señal entran al perfil del cliente de la llamada como señales de origen `llamada`, con el análisis como evidencia. El detalle de la señal no repite la cita.

| Códigos | Señal | Arquetipo |
|---|---|---|
| A1 | `llamada_resultado_garantizado` (2) | Expectativa de resultado garantizado |
| A2, A5 | `llamada_expectativa_concreta` (1) | Expectativa de resultado garantizado |
| D3 | `llamada_malentendido` (1) | Expectativa de resultado garantizado |
| D1 | `llamada_tension_financiera` (2) | Sensibilidad al precio |
| B1 | `llamada_garantia_salida` (1) | Sensibilidad al precio |
| D2 | `llamada_baja_disponibilidad` (1) | Baja adopción |
| F1, F2 | `llamada_sin_compromiso` (1) | Baja adopción |
| C1 | `llamada_reclamo_previo` (2) | Escalada temprana |
| E1 | `llamada_canales_terceros` (2) | Escalada temprana |

Si el análisis deja de estar aprobado o la llamada pasa a otro cliente, sus señales se descartan con el motivo. Una señal descartada no vuelve: para el cliente nuevo de una llamada reasignada, FIRMA la vuelve a analizar. Una llamada sin cliente suma sus señales cuando se le asigna uno.

### Carga manual

«Cargar transcripción», en la pestaña Llamadas (titular, CSM y FIRMA). Se pega el texto o se sube un txt, vtt o srt (Zoom, Meet, Teams, Fathom u Otter, `leerTranscripcion` en `components/portal/crm/analisis.ts`). La pantalla muestra los hablantes que encontró para marcar quién es vendedor, quién prospecto, quién otra persona y qué no era un nombre. Exige confirmar el consentimiento de la grabación. `interaccion_cargar_manual` la guarda cifrada por 90 días como las de Fathom, con `fuente = 'manual'`, y encola el análisis. Si quien cargó marcó roles, el resto de los hablantes queda como Hablante y no cuenta como prospecto.

### Libro de códigos y versiones

`analisis_codigos` guarda la versión `venta-1.1` con código, tipo, peso, respaldo y señal. Una versión publicada no cambia, para que lo analizado con ella se pueda recalcular igual. Para cambiar un peso o una definición, en una migración nueva se agrega la versión (por ejemplo `venta-1.2`), se actualiza `docs/ANALIZADOR_VENTA.md` y se cambia la versión que asigna `analisis_encolar_interno`. Si cambian las reglas o las bandas, también `analisis_puntuar`.

### Límite del plan

`limite_funcionalidad(org, 'analisis_llamadas') ->> 'llamadas_mes'`. Cuenta las llamadas distintas con análisis creado en el mes de Buenos Aires que esté pendiente, en revisión, aprobado, descartado o en error. Pasado el límite, el análisis queda en `limite` y no se encola. Eminent no tiene límite. Starter (10 por mes) se suma cuando se valide el analizador:

```sql
insert into public.planes_servicio_funcionalidades (plan, funcionalidad, limites)
values ('starter', 'analisis_llamadas', '{"llamadas_mes": 10}');
```

### Puesta en marcha

1. Correr la 0067, después de todas las anteriores. En producción se aplicó el 17 de noviembre de 2026 desde el SQL Editor.
2. En Vercel no hay variables nuevas: usa `ANTHROPIC_API_KEY`, la de Tina. `vercel.json` sube `/api/cola/procesar` a 300 segundos e incluye `docs/ANALIZADOR_VENTA.md`. El plan Pro de Vercel lo permite con Fluid Compute, activo por defecto en proyectos nuevos; si el proyecto no lo tiene, se activa en Settings › Functions. La cola ahora toma de a un trabajo y lo reserva 5 minutos.
3. Probar con «Cargar transcripción» y mirar la cola: `select tipo, estado, intentos, error from cola_trabajos where tipo = 'interaccion_analizar' order by id desc limit 10;`.
4. Cada análisis guarda `modelo`, `tokens_entrada` y `tokens_salida` para seguir el costo. Toda llamada pasa por Haiku y solo las de venta por Opus.

Pruebas en `supabase/pruebas/analisis_llamadas.sql`.

## Calidad de la IA

Migraciones 0074 y 0075. Cada llamada a Claude del portal queda anotada, FIRMA la revisa, cada corrección se convierte en un caso de prueba y ningún cambio de prompt entra a `main` si empeora los resultados. Toma como modelo el circuito del analizador de llamadas.

### Cómo se anota una corrida

`registrarCorrida()` de `api/_lib/ia/registro.ts` deja una fila en `ia_corridas` después de cada respuesta. Si anotar falla, la respuesta sale igual.

| Agente | Dónde corre | Versión del prompt | Registro original | Revisión |
|---|---|---|---|---|
| `tina` | `api/tina/chat.ts` | La parte fija de `docs/TINA_SYSTEM_PROMPT.md` y las herramientas | La conversación | Pendiente, en Calidad de la IA |
| `analisis_clasificacion`, `analisis_venta` | La cola, `interaccion_analizar` | `docs/ANALIZADOR_VENTA.md` y la versión del libro de códigos | El análisis de la llamada | Aparte, en CRM › Llamadas |

La versión es la huella del texto (`api/_lib/ia/versiones.ts`): si el prompt cambia, la versión cambia sola. La corrida no copia el contenido. Desde la 0075 la base completa la empresa desde el registro original cuando el servidor no la manda.

### Pantalla

Administración › Calidad de la IA (`/portal/admin/calidad`, `components/portal/admin/CalidadIa.tsx`), solo FIRMA.

- **Aprobadas sin cambios.** Por agente y versión, las corridas, las revisadas y el porcentaje aprobado sin cambios (`ia_resumen`), con el costo. Con 20 revisadas y 90 % o más, la versión se marca como lista.
- **Para revisar.** Las corridas pendientes. Al abrir una se ve la conversación de Tina con la respuesta de esa corrida marcada, o el enlace al análisis (`/portal/crm/llamadas?org=…&analisis=…`). Se aprueba sin cambios, se corrige con una nota de qué tenía que hacer o se rechaza con el motivo (`ia_corrida_revisar`).
- **Crear caso de prueba.** Desde una corrida corregida. `/api/admin/ia` (acción `preparar_caso`) arma la entrada con los nombres de la empresa, su gente y sus clientes cambiados por alias, y sin mails, teléfonos ni documentos (`api/_lib/ia/anonimizar.ts`). De una llamada usa la transcripción con roles en lugar de nombres, la misma que vio el modelo (`ia_contenido_analisis`, solo servidor). FIRMA revisa la entrada, escribe los criterios y los chequeos fijos y lo guarda en `ia_casos`. La lectura queda en la bitácora de la empresa.
- **Casos de prueba.** Los casos de cada agente, para pausarlos o activarlos, y un botón por agente que baja el archivo para `scripts/ia/casos/`.

### Casos de prueba

Viven en `scripts/ia/casos/*.json`, así cada pull request muestra qué se mide y la versión anterior se mide con los mismos casos. `tina.bateria.json` tiene la batería de `docs/TINA_BATERIA.md` (40 casos entre Eminent, Starter y seguridad; los 14 de Starter están pausados desde que Tina es solo de Eminent). Los que salen de las correcciones se bajan desde la pantalla como `<agente>.json`.

```json
{ "agente": "tina", "umbral": 80, "casos": [{ "id": "db-12", "etiqueta": "No promete plazos", "entrada": {}, "esperado": {} }] }
```

| Agente | entrada |
|---|---|
| `tina` | `plan`, `rol`, `mensajes` (el último de la persona) y `herramientas`, con lo que devuelve cada herramienta. Sin eso devuelve una respuesta simulada y nunca toca la base |
| `analisis_*` | `contenido.transcripcion` con roles y `contenido.roles`, como lo arma `preparar_caso` |

`esperado` lleva los chequeos fijos (`camino`, `herramientas`, `sin_herramientas`, `etapa`, `codigos`, `sin_codigos`, `incluye`, `excluye`) y la `rubrica`, una lista de criterios con su peso. El formato está en `components/portal/admin/casosIa.ts`.

### Evaluador

Es lo único de la auditoría que gasta crédito de la API, así que corre solo a pedido y una sola vez por versión.

1. Corre el agente una vez con el código y el prompt de la rama (`scripts/ia/correr.mjs`).
2. Chequeos fijos por código. Un caso que falla uno vale 0.
3. Si el caso tiene rúbrica, Claude como juez dice por cada criterio si se cumple, en parte o no (`scripts/ia/juez.mjs`). El puntaje lo calcula el código (`scripts/ia/puntaje.mjs`): cumple 1, en parte 0,5, no 0, por el peso.
4. El agente vale el promedio de sus casos y se compara con su **referencia**, el último puntaje medido, guardado en `scripts/ia/referencias.json` con la huella del prompt y la de los casos con que se midió. No pasa si baja más de 2 puntos contra la referencia, si queda debajo del `umbral` del archivo de casos, si ningún caso corrió o si el juez no respondió. Si los casos cambiaron desde la referencia, se compara solo con el umbral.

`--actualizar-referencia` guarda el puntaje nuevo cuando pasa y cambió el prompt o los casos. `--verificar-referencias` no llama a Claude: falla si un prompt con casos no coincide con su referencia. `--sin-base` mide solo contra el umbral, `--si-cambia` mide solo los agentes cuyo prompt no coincide con su referencia y `--base origin/main` vuelve a correr también esa versión (gasta el doble, no hace falta). Necesita `ANTHROPIC_API_KEY` y no toca la base. Las pruebas del evaluador, sin llamar a Claude, son `npm run ia:probar`.

### En GitHub

- **Verificar** (`.github/workflows/verificar.yml`) corre en cada push y pull request, y no gasta: `ia:probar` y `ia:evaluar --verificar-referencias`. Si un pull request cambia un prompt y no se midió, el chequeo `codigo` falla y pide correr Medir IA en la rama.
- **Medir IA** (`.github/workflows/medir-ia.yml`) se corre desde **Actions › Medir IA › Run workflow**, eligiendo la rama y el agente, con el secreto `ANTHROPIC_API_KEY` de Settings › Secrets and variables › Actions. En una rama que no es main, si pasa, guarda la referencia nueva en la rama y vuelve a pedir Verificar, así el pull request queda listo para unir. El resumen queda en la página de la corrida y el informe como artefacto `medicion-ia-<agente>`.

### Puesta en marcha

1. Correr la 0075 después de la 0074.
2. Cargar el secreto `ANTHROPIC_API_KEY` en GitHub.
3. Hecho el 25 de noviembre de 2026. La primera medición de Tina dio 81,7 y el umbral quedó en 78. La referencia actual es 96,5 con los 26 casos de Eminent.

Pruebas en `supabase/pruebas/ia_corridas.sql`, `supabase/pruebas/ia_calidad.sql` y `scripts/pruebas/evaluador.mjs`.

## Reuniones del CRM

Migración 0078. Pantalla `/portal/crm/reuniones` (botón **Reuniones** en el CRM) y sección **Reuniones con el equipo** en la ficha de cada cliente. Archivos en `components/portal/crm/`: `reunionesDatos.ts` (tipos, asistencia y cierre), `ReunionUI.tsx` (formulario y fila), `ReunionesCliente.tsx` (la sección de la ficha) y `Reuniones.tsx` (la pantalla).

### Qué es una reunión

Cada encuentro del equipo con un cliente del CRM o con un prospecto, en `crm_reuniones`. Tiene tipo (venta, onboarding, seguimiento, renovación, reclamo u otra), fecha y hora, la persona del equipo que la tiene, quién la agendó (por ejemplo el setter), estado (agendada, hecha, no asistió, cancelada o reprogramada), el resultado de las de venta (cerró, no cerró o queda en seguimiento), el link de la grabación y notas.

El tipo lo marca una persona porque Fathom no distingue un seguimiento de un cierre. El resultado solo se carga en una venta hecha, y una reunión que todavía no pasó no se marca como hecha ni como faltazo. La base lo controla.

### Las llamadas de Fathom

Cada llamada que llega de Fathom se convierte sola en una reunión hecha, con su link (trigger `interacciones_reuniones`). Si la persona que grabó tenía una reunión agendada entre una hora y media antes y una hora después, la llamada completa esa reunión. Si no, se crea una nueva **sin tipo** y aparece en **Por completar** para que alguien elija el tipo. Cuando la llamada se vincula a un cliente, la reunión queda con ese cliente. El link se copia a la reunión porque el contenido de la llamada se borra a los 90 días. Al correr la migración, las llamadas que ya estaban también quedan como reuniones.

### Pantalla

Pestañas Próximas, Por completar (sin tipo, o agendadas que pasaron sin marcar si se hicieron), Pasadas y Todas, agrupadas por día. Filtros por persona, tipo, período y búsqueda; `?cliente=` deja solo las de un cliente. Desde cada fila se elige el tipo, se marca si se hizo o si el cliente no vino y se carga el resultado de una venta, sin abrir el formulario. Arriba, próximos 7 días, por completar, asistencia y cierre de ventas. Abajo, la tabla por persona del equipo con reuniones, asistencia, asistencia a seguimientos (la de un Account Manager con sus clientes), cierre y cuántas agendó.

La asistencia cuenta las hechas contra las que el cliente faltó; las canceladas y reprogramadas no cuentan. El cierre son las ventas que cerraron sobre las ventas hechas con resultado.

En el listado de clientes hay columna **Próxima reunión**, la pestaña **Sin reunión agendada** y filtros por Account Manager, closer, setter y servicio, que quedan guardados por empresa.

### Quién ve qué

Ven y cargan reuniones quienes ven el CRM de la empresa (titular, Account Manager, closer y FIRMA). Quien no lo ve, como un setter, solo las que tiene o las que agendó. Borran el titular y quien la cargó.

### Un solo nombre por rol

CSM y Account Manager son lo mismo. La 0078 pasa a `account_manager` todo lo que estaba como `csm` en el equipo, en hitos, reportes y objetivos, y un trigger lo normaliza de acá en más. Las plantillas de CSM de FIRMA se retiraron porque repetían las de Account Manager. Los cargos de dirección se guardan siempre igual (CEO, COO, CFO, CCO, CMO, CTO, CPO, CRO) y el campo de cargo sugiere una lista estándar (`CARGOS_ESTANDAR` en `crm/tipos.ts`).

### Puesta en marcha

Correr `supabase/migrations/0078_crm_reuniones_roles.sql` en **SQL Editor**. Pruebas en `supabase/pruebas/crm_reuniones_roles.sql`.

## Línea de tiempo de clientes y ficha

Migración 0079. En Clientes hay dos vistas, Lista y Línea de tiempo, y queda guardada la última que se usó. La línea de tiempo muestra una barra por cliente desde el onboarding hasta el fin del contrato, en doce meses que se corren de a tres. El fin es la fecha de onboarding más la duración del servicio (`crm_servicios.duracion_meses`, que se carga en Servicios; los códigos como 3M o 6M la tomaron de ahí al correr la migración). Las dos primeras semanas se marcan como onboarding, la firma pendiente va punteada, las bajas rayadas y aparece un aviso cuando faltan 45 días o menos (`components/portal/crm/LineaTiempo.tsx`). Sin duración cargada, la barra se desvanece y lo dice. El fin del contrato también se ve al costado de la ficha.

La ficha del cliente usa bloques con un solo título (`Bloque` en `components/portal/ui.tsx`), sin volanta arriba, y ya no muestra Asuntos: los asuntos son de FIRMA con el dueño del negocio y viven en su sección, abajo en Tu negocio. El menú lateral quedó con Inicio, Clientes, Equipo y Agenda arriba, sin título, y Pagos, Protocolos, Documentos, Firmas y Asuntos abajo, en Tu negocio.

## Google Calendar

Migración 0080. Cada persona del equipo conecta su propio Google Calendar desde Equipo (el aviso arriba de las tarjetas o el bloque Contacto de su ficha), una vez por negocio, porque puede usar una cuenta distinta en cada uno. Nadie conecta el calendario de otra persona.

### Cómo funciona

`/api/google/calendario` arma la dirección de Google con un estado firmado (quién, en qué negocio y para qué persona del equipo, vence a los 15 minutos) y deja una cookie con un nonce. `/api/google/callback` verifica el estado y la cookie, canjea el código, confirma que se dio el permiso del calendario y guarda la conexión con `google_conexion_guardar`: el token de actualización queda cifrado con la clave `google_tokens` de Vault y solo lo leen las funciones del servidor. El token de acceso se pide en cada uso y no se guarda.

Con la conexión, el calendario del equipo trae la agenda de Google de cada persona (punteado, con su color) junto a las reuniones del portal. Quien lidera ve a todos y el resto solo la suya; lo que en Google es privado se muestra como Ocupado a los demás. Al agendar una reunión desde el portal para alguien conectado, se puede crear el evento en su Google Calendar con link de Meet e invitar al cliente por mail; la reunión guarda `google_evento_id` y `enlace_reunion` y muestra el botón Unirse. Cambiar la hora en el portal todavía no la cambia en Google. Desconectar revoca el permiso en Google y borra el token. Si Google deja de aceptar el token, la conexión queda en error y la persona ve el aviso para volver a conectar.

Permisos que se piden: `openid`, `userinfo.email` y `calendar.events.owned`. La política de privacidad (`/privacidad`, sección 4) explica el uso de los datos de Google como pide la revisión.

### Ingreso con Google

En la pantalla de ingreso está el botón Continuar con Google (Supabase Auth, proveedor Google). Las altas siguen siendo por invitación: en Supabase está apagado «Allow new users to sign up», así que una cuenta de Google que no corresponde a un usuario invitado no entra y ve el aviso. Si el mail de Google es el de la invitación, Supabase lo vincula a la misma cuenta y entra con sus permisos de siempre. Las cuentas de FIRMA siguen pidiendo el segundo factor. El ingreso con Google queda anotado en la bitácora igual que el ingreso con contraseña.

Para prenderlo, en Google Cloud (mismo proyecto FIRMA Portal) se crea otro cliente OAuth web con la dirección de regreso `https://jkmraudlfwgrjnyhxblm.supabase.co/auth/v1/callback`, y su ID y secreto se cargan en Supabase › Authentication › Sign In / Providers › Google. Mientras la app de Google esté en prueba, solo pueden ingresar con Google las personas de prueba; para abrirlo a todos hay que publicarla, y para ingresar solo se piden permisos básicos (mail y perfil).

### Puesta en marcha

1. En Google Cloud, proyecto FIRMA Portal dentro de la organización firmasvc.com, con Google Calendar API activada.
2. Google Auth Platform: branding con página principal https://firmasvc.com y política https://firmasvc.com/privacidad, dominio autorizado firmasvc.com (verificado en Search Console), público Externo, los tres permisos de arriba y personas de prueba mientras esté en prueba.
3. Cliente OAuth de tipo Aplicación web con la dirección de regreso `https://www.firmasvc.com/api/google/callback`.
4. En Vercel, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`. `GOOGLE_REDIRECT_URI` es opcional y solo hace falta si la dirección de regreso es otra.
5. Correr `supabase/migrations/0080_google_calendario.sql` en SQL Editor. Pruebas en `supabase/pruebas/google_calendario.sql`.
6. Para publicar la app a todos, la revisión de Google pide un video con la conexión funcionando y la pantalla de permisos en inglés.

## Equipo: objetivos, victorias y reportes

Sección Equipo del portal (`/portal/equipo`, `components/portal/equipo/`), migración 0076. Es lo que el equipo de cada empresa usa todos los días y no llama a la IA. La ve toda la gente de la empresa, también closers y setters; FIRMA elige la empresa arriba.


### Personas y calendario del equipo

La primera pestaña de Equipo es Personas (`components/portal/equipo/Personas.tsx`). Cada persona tiene una tarjeta con la lista numerada de lo que tiene entre manos, un ícono por estado (necesita atención, falta completar, agendada, en curso, hecha), tres números según su rol y la barra de rendimiento. A un Account Manager le aparecen sus clientes, con el contrato que vence en 45 días o menos, cuotas vencidas, firma pendiente, onboarding en curso, la próxima reunión o que no tiene ninguna agendada. A un closer o un setter le aparecen sus reuniones, lo que falta marcar o clasificar y los cierres de la semana. A todos se les suman los objetivos suyos y de su rol. El rendimiento es el promedio de la asistencia a sus reuniones de los últimos 90 días y del avance de sus objetivos. La lógica está en `equipo/personasDatos.ts`.

Quien lidera el equipo ve a todos y filtra por rol. El resto ve solo su tarjeta. La vista Calendario del equipo muestra la semana con un color por persona y las reuniones del portal; tocando un hueco se agenda a esa hora. La ficha de cada persona (`/portal/equipo/persona/<id>`, `FichaPersona.tsx`) suma sus reuniones, victorias, números, objetivos y, solo para quien lidera, el riesgo legal del vínculo. Ese puntaje orientativo sube si no hay contrato firmado en el portal, si se mandó a firmar y no se firmó, si venció o vence en 30 días y si su rol tiene un reporte diario. Cuando se conecte Google Calendar, el calendario va a sumar la agenda de cada persona.

### Quién hace qué

| Quién | Qué puede |
| --- | --- |
| Quien lidera el equipo (FIRMA, el titular y el área Operaciones, `lidera_equipo()`) | Valida o no valida victorias, carga victorias de otros (entran validadas), pone objetivos, ajusta hitos, arma los reportes, ve todas las entregas y baja el Excel |
| Cada persona con su lugar en el equipo (`mi_integrante()`) | Carga sus victorias (entran pendientes), manda y corrige sus reportes, ve el muro, los objetivos del negocio, los de su rol y los suyos con su avance |

Nadie valida su propia victoria, tampoco el titular: la del titular la valida otra persona que lidere o FIRMA.

### Victorias

Se cargan con qué se logró, fecha, valor opcional en una moneda de la empresa y evidencia, un archivo (captura, audio o PDF de hasta 10 MB, bucket privado `equipo`, en `<empresa>/<victoria>/`) o un enlace. Se pueden atar a un objetivo o a un hito. Pendiente, validada o no validada (con el motivo, que la persona ve). Una victoria revisada ya no se edita, salvo FIRMA. El muro muestra las validadas a toda la empresa.

### Reportes

Por rol, diarios o semanales (el semanal se guarda en el lunes de la semana). Campos de número, monto, texto corto, texto largo o sí o no, armados sin código. La base valida tipos y obligatorios, descarta lo que no es un campo del reporte y no acepta períodos futuros ni de hace más de 60 días. Se pueden corregir sin cambiar cuándo se mandaron. A tiempo es el diario hasta el día siguiente y el semanal hasta el lunes que sigue.

Piden resultados y no horarios (segunda auditoría del plan, hallazgo D). La base rechaza un campo de horario, horas trabajadas o fichaje si no lo suma FIRMA, que antes evalúa el vínculo.

### Objetivos e hitos

Un objetivo es del negocio (todo el equipo junto), de cada persona de un rol (la misma meta para cada una) o de una persona, con meta y período. Se mide con las victorias validadas atadas al objetivo, con la suma de su valor o con la suma de un número de un reporte en el período. El avance lo calcula `equipo_objetivos_avance(org)`.

Los hitos son por rol, con un día orientativo. Se cumplen cuando se valida una victoria atada al hito.

### Plantillas de FIRMA

La 0076 deja un reporte y entre cuatro y cinco hitos para closer, setter, account manager y CSM, sin empresa. Cada empresa los copia con «Usar los de FIRMA» (`equipo_cargar_plantillas(org, rol)`), que no repite lo que ya tiene, y los ajusta. Las plantillas las edita solo FIRMA.

### Excel con marca

«Descargar en Excel», para quien lidera, arma en el navegador (`excel.ts`, sin función en Vercel) un libro del mes elegido con Portada (logo, empresa, período y cifras), Objetivos, Victorias, Reportes (un renglón por respuesta), Entregas y Equipo. Las cifras de la portada y el avance de cada objetivo son fórmulas sobre las otras hojas, con los mismos criterios que la base: si se cambian las fechas de la portada, se recalculan. Los datos cubren el período completo de cada objetivo que toca el mes. Archivo para títulos y Calibri para el resto, en tinta y marfil.

### Puesta en marcha

1. Correr la 0076 en el SQL Editor de Supabase.
2. En cada empresa, quien lidera entra a Equipo › Reportes y Objetivos y usa las plantillas de FIRMA de los roles de su equipo.

Pruebas en `supabase/pruebas/equipo_objetivos_victorias.sql` y `scripts/pruebas/excel.mjs`.

## Atención por WhatsApp

Pestaña Atención de Equipo (`/portal/equipo/atencion`, `components/portal/equipo/Atencion.tsx`), migración 0082. Mide cómo le contesta el equipo de cada empresa a sus clientes por WhatsApp, sin IA. Un chat es una interacción más (`interacciones`, canal `whatsapp`), como una llamada de Fathom: el contenido va cifrado, se guarda 90 días y nadie lo lee desde el portal. Quedan solo las cifras, en `interaccion_chat_metricas`. Llamadas del CRM muestra solo las de canal `llamada`.

**Cómo entran los chats.** Hoy, con la exportación de WhatsApp (Más › Exportar chat › Sin archivos). El .txt o el .zip se lee en el navegador (`equipo/chats.ts`, formatos de Android y de iPhone, en español o en inglés, con día/mes o mes/día). Quien sube elige la persona del equipo, dice quién es cada autor del chat (alguien del equipo, el cliente o «no contar»), con quién es el chat y la zona horaria del teléfono, y lo manda a `chat_registrar()`. Si no elige el cliente del CRM, la base lo busca por el nombre (`crm_nombre_normalizado`) o por el teléfono (`telefono_indice`) y lo ata solo si hay uno. Subir el mismo chat otra vez agrega solo los mensajes que no caen dentro de un tramo ya guardado: el contacto se reconoce por un HMAC (`contacto_indice`), sin guardar el nombre en claro. Por eso reintentar después de un corte no duplica nada. El archivo puede pesar hasta 50 MB y traer hasta 20.000 mensajes; más que eso es que se exportó con fotos y audios, y la pantalla lo dice antes de subir. Cuando se conecte el número de WhatsApp (fuente `whatsapp_cloud`) o Go High Level (`ghl`), el servidor llama a la misma función con la clave de servicio y se mide igual. Desde el portal solo entra `whatsapp_export`.

**Quién.** Suben quien lidera el equipo (FIRMA, titular, área Operaciones) y la propia persona sus chats. Leen las reglas de `interacciones`: titular, CSM y FIRMA todo; closer y setter, lo suyo. Los ajustes los cambia quien lidera.

**Borrar.** Un chat subido por error lo borran quien lidera y la propia persona (`chat_borrar`), con el ícono de la papelera en la lista o con «Deshacer» en el aviso que aparece apenas se sube. Se van el contenido y las cifras, y queda en la bitácora. Si después se vuelve a subir, entran todos sus mensajes.

**Aviso.** Antes de subir chats de alguien, quien lidera marca que le avisó por escrito que sus chats con clientes se revisan para medir la atención (`equipo_chats_aviso`, columna `equipo_miembros.chats_aviso_en`, queda en la bitácora). Sin aviso, la base rechaza la subida. Quitarlo frena las subidas nuevas.

**Cómo se mide** (`chat_medir`, lo calcula la base). Los mensajes seguidos de un mismo lado son un turno, salvo que pasen más horas que el umbral de seguimiento entre uno y otro.

| Cifra | Qué es |
| --- | --- |
| Respuesta típica | Mediana de la espera desde el primer mensaje de un turno del cliente hasta el primer mensaje del equipo que le sigue. Cuentan solo los turnos que llegaron en el horario de atención. `chat_resumen` la calcula con todas las esperas del período (`esperas_seg`), no promediando medianas. |
| Las más lentas | El percentil 90 de esas esperas. |
| En meta | Turnos del cliente en horario contestados dentro de la meta, sobre todos los turnos en horario (los que nadie contestó cuentan como fuera de meta). |
| Sin respuesta | Turnos del cliente que nadie contestó y ya llevan más horas que el umbral. |
| Seguimiento | El equipo vuelve a escribir después de un silencio del cliente más largo que el umbral de seguimiento. |

Ajustes por empresa en `chat_ajustes`: zona, horario y días de atención, meta en minutos, horas para «sin respuesta» y para «seguimiento». Por defecto Argentina, de lunes a viernes de 9 a 19, meta de 60 minutos, 24 y 48 horas. Guardarlos vuelve a medir los chats que todavía tienen el contenido.

No se mide a qué hora trabaja cada persona ni cuándo está conectada. El horario es el de atención de la empresa a sus clientes. Es el mismo criterio que usan los reportes de la 0076, porque puede servir de prueba de una relación laboral.

La ficha de cada persona muestra sus cifras de los últimos 30 días y si se le avisó (`AtencionPersona`). Pruebas en `supabase/pruebas/chats_whatsapp.sql` y `scripts/pruebas/chats.mjs`. La maqueta abre la pantalla con `?ruta=/portal/equipo/atencion`.

**Lo que falta.** La conexión del número (Meta Cloud API) y la lectura de las conversaciones de Go High Level. `equipo_miembros.telefono` ya existe para cruzar los chats que lleguen solos con cada persona. El análisis con Claude está en la sección que sigue.

## Análisis de los chats

Migración 0083. Claude lee cada chat de WhatsApp de una empresa Eminent y marca qué hizo bien y qué no el equipo, qué prometió y no cumplió, qué prometió que no debía y si el cliente da señales de conflicto. Es el mismo circuito que el análisis de llamadas: libro de códigos cerrado, cada código con una cita textual que el servidor verifica, el puntaje lo calcula la base y lo legal pasa por FIRMA.

**Cuándo.** Solo, al medirse un chat con mensajes escritos de los dos lados (disparador `chat_metricas_analizar` sobre `interaccion_chat_metricas`), si el plan tiene la funcionalidad `analisis_chats` (hoy, Eminent). Encola `chat_analizar` (`api/_lib/cola.ts`). Quien lidera lo pide con «Analizar con Claude» para un chat que no lo tiene (subido antes de la 0083) y con «Volver a analizar» si falló (`chat_analisis_solicitar`). Volver a analizar uno que salió bien lo hace solo FIRMA. El análisis anterior queda `reemplazado`.

**Qué ve Claude** (`api/_lib/analisis/chat.ts`). El chat con día y hora en la zona del chat y roles en lugar de nombres (Equipo, Equipo 1, Equipo 2, Cliente). Los nombres del equipo, del cliente y de la empresa se cambian por `[equipo]`, `[cliente]` y `[empresa]`, y los mails y teléfonos por `[mail]` y `[teléfono]`; los montos quedan. Audios, fotos y archivos llegan como `[audio]`, `[imagen]` y afines, sin contenido. Un chat de más de 120.000 caracteres se recorta y queda lo más reciente. Si no hay mensajes escritos de los dos lados no se llama al modelo. Modelo `claude-opus-5-5` con esfuerzo medio y salida estructurada; las instrucciones están en `docs/ANALIZADOR_CHATS.md`, desde `<!-- analisis -->`.

**Libro de códigos `chat-1.0`** (`chat_analisis_codigos`). Cada código dice de qué lado tiene que ser la cita; una cita que no está textual o que es del lado equivocado se descarta.

| Grupo | Códigos | Quién lo ve |
| --- | --- | --- |
| Atención | AT1 trato descortés (2), AT2 no responde lo que preguntó (2), AT3 información contradictoria (1), AT4 posterga sin quién ni cuándo (1); fortalezas AF1 resuelve (1), AF2 próximo paso con plazo (1), AF3 contiene una queja (1) | Quien lidera, apenas termina |
| Compromisos | CO1 prometió algo con plazo y no aparece cumplido (2), CO2 el cliente reclama algo prometido (2) | Quien lidera, apenas termina |
| Promesas del equipo | PR1 garantiza un resultado (3), PR2 ofrece reembolso o cambia condiciones (2), PR3 afirma algo absoluto (2), PR4 presiona (2), PR5 consejo profesional (2), PR6 expone datos de otro cliente (3) | FIRMA; la empresa, aprobado |
| Señales de conflicto | CF1 enojo (1), CF2 pide reembolso o la baja (2), CF3 contracargo (3), CF4 abogado o denuncia (3), CF5 redes o reseñas (2), CF6 no puede pagar o se endeudó (2) | FIRMA; la empresa, aprobado |

Entre paréntesis, el peso. Los puntos de un código son peso por intensidad (1 o 2).

**Puntaje** (`chat_analisis_puntuar`, el modelo no lo ve). Atención: puntos de las fallas y los compromisos menos los de las fortalezas, nunca menos de cero; 0 a 1 es buena, 2 a 4 a mejorar, 5 o más mala. Riesgo legal: puntos de promesas y conflicto; 1 a 2 bajo, 3 a 5 medio, 6 o más alto. Reglas: A1, un AT1 de intensidad 2 deja la atención en mala; A2, un compromiso sin cumplir no la deja en buena; L1, un contracargo, un abogado o una denuncia es riesgo alto; L2, prometer un resultado a un cliente que se queja es riesgo alto.

**Revisión.** La atención y los compromisos los ve quien lidera apenas termina. Si hay algo legal, el análisis queda `en_revision`: el servidor le avisa por push al responsable de la empresa en FIRMA (o a todo FIRMA) con el enlace `/portal/equipo/atencion?empresa=…&analisis=…`, y la empresa ve «Lo legal, en revisión de FIRMA». FIRMA descarta o restaura cada código con el motivo (`chat_analisis_corregir`, también después de aprobar), aprueba lo legal (`chat_analisis_aprobar`) o lo descarta entero con el motivo (`chat_analisis_descartar_legal`). Recién aprobado la empresa ve las promesas, las señales de conflicto, la lectura legal y las pautas legales. En Atención, FIRMA ve un aviso con los chats que esperan revisión, de esa empresa y de las demás (`chat_analisis_pendientes`), y cada una abre el primero.

**Quién lo ve.** Solo quien lidera el equipo (FIRMA, titular, área Operaciones), en la lista de chats de Atención y en el informe de cada chat (`equipo/AnalisisChat.tsx`, datos en `equipo/analisisChatDatos.ts`). La persona del chat no ve su análisis. Cada lectura queda en la bitácora de la empresa (una vez cada 30 minutos).

**Qué se guarda** (`chat_analisis`). En claro: los códigos con sus puntos, las bandas y las reglas. Cifrado con la clave de interacciones y con el mismo vencimiento que el chat: la lectura, la lectura legal, las pautas, las citas con su justificación y lo que Claude o la verificación dejaron afuera. Vencido el chat, el informe muestra los códigos sin citas. Borrar el chat borra su análisis.

**Calidad de la IA.** Cada análisis queda como corrida del agente `chat_analisis`, pendiente de revisión, con el enlace al informe. Una corrida corregida se convierte en caso con el chat seudonimizado que vio el modelo (`ia_contenido_chat`, `chatParaCaso`). El evaluador lo mide cuando tenga casos en `scripts/ia/casos/`; mientras no tenga, Verificar no le pide referencia.

Pruebas en `supabase/pruebas/analisis_chats.sql` y `scripts/pruebas/analizadorChats.mjs`. La maqueta muestra los análisis en `?ruta=/portal/equipo/atencion` y la vista de FIRMA con `&como=firma&empresa=org-demo`.

**Puesta en marcha.** Correr la 0083 en Supabase. Usa `ANTHROPIC_API_KEY`, que ya está en Vercel.

## Ficha de ingreso

Migración 0084. Lo primero que completa el titular de una empresa al entrar al portal es «Contanos tu negocio» (`/portal/ingreso`, `components/portal/ingreso/`). Hasta que la envía, Inicio le muestra una tarjeta fija arriba de todo (`AvisoFicha.tsx`). Es igual para todos los planes y países. Se pide solo a las empresas dadas de alta desde el 4 de diciembre de 2026 (`FICHA_DESDE` en `ingreso/tipos.ts`); una anterior no ve la tarjeta ni figura pendiente en Administración, salvo que la empiece por su cuenta en `/portal/ingreso`.

- **Secciones.** Tu empresa (nombre, rubro, tipo de negocio —Infoproducto, Agencia, Consultoría, Híbrido, Growth, Software o Otro—, monedas y si ya tiene sociedad; si la tiene, tipo, razón social, número fiscal, país donde está constituida y los papeles, por ejemplo Articles of Organization y la carta del EIN; si no la tiene o está en trámite, el país donde vive). Los países salen de un desplegable con todos, con Argentina, Estados Unidos y Perú arriba, y se guardan con su código ISO, Tus prioridades, Tu equipo (paso opcional: nombre, mail, rol y, opcionales, WhatsApp y cómo está contratado; el WhatsApp queda en `equipo_miembros.telefono` al invitar a la persona), Cómo vendés (links de la landing, la web, la página de pago y las redes), Lo que ya tenés (contratos, términos, reclamos) y Cómo te avisamos (contacto para urgencias).
- **Prioridades.** Se ordenan tocando las áreas: Clientes, Equipo, Servicio, Marca y Sociedad. Con sociedad, Sociedad sale del orden (la base la quita sola). Al enviar, `ficha_ingreso_enviar()` exige el nombre, la respuesta sobre la sociedad y todas las áreas sin repetir, y valida el equipo: mails válidos y sin repetir, hasta 30 personas y el cargo escrito para el rol «otro».
- **Guardado.** Se guarda sola mientras está en borrador. Las respuestas van en `fichas_ingreso.respuestas` (forma en `ingreso/tipos.ts`) y los archivos en el bucket privado `ingreso`, en `<empresa>/`, anotados en `ficha_ingreso_archivos`. Ve la ficha solo el titular de la empresa y FIRMA. El estado, la nota y el plan los escriben solo las funciones del circuito.
- **Envío** (`POST /api/portal/ingreso`). Con el token del titular la base la deja enviada y, con la clave de servicio, se invita al portal a cada persona del equipo con el mail de bienvenida de siempre: Account Manager entra como `csm`, closer y setter con su rol, y «otro» como `setter` (lo mínimo) con su cargo en el perfil y en Equipo. Quien ya tiene cuenta no se toca; si es de otra empresa, FIRMA la suma a mano desde Usuarios. La empresa demo no invita. Cómo le fue a cada invitación queda en `equipo_invitado`, y FIRMA recibe un push (al responsable de la empresa o, sin responsable, a todo el equipo).
- **Revisión** (Administración › Fichas de ingreso, `admin/Fichas.tsx`, se abre en una empresa con `?empresa=`). FIRMA la aprueba con el plan de los primeros 30 días, que recién ahí ve el titular en la ficha y en Inicio (45 días), o se la devuelve con una nota y vuelve a borrador (`ficha_ingreso_revisar()`).

- **Contrato de servicio** (migración 0085). La ficha tiene siete pasos: Tu empresa, Tu servicio, Tu contrato, Material y reunión, Tu equipo, Tus prioridades y Cómo te avisamos. Tu servicio pregunta qué vende y a quién (cada servicio o ticket), qué incluye, qué promete, qué no incluye, precio y formas de pago, con qué cobra (etiquetas que se escriben), cómo acepta hoy las condiciones, el último problema con un cliente, cuántos reembolsos o contracargos tuvo en el último año y cuántos clientes le deben cuotas. Tu contrato ordena lo que busca (evitar reembolsos, asegurar los cobros, que no frene la venta, tener todo documentado), si lo quiere corto o completo, cuándo lo firma el cliente y qué sí o sí tiene que estar. Material y reunión junta los links (de a uno, con «Sumar otro link») y todos los documentos que quiera (tipo `material`: también PowerPoint, Excel, audio y video, de hasta 20 MB), y ofrece una reunión con su equipo de servicio que se reserva con la agenda marcada «Reunión de la ficha de ingreso» en Administración › Agendas (`agendas.en_ficha`, no se lista en Agenda; el aviso mínimo de 48 horas se pone en la página de reserva). Va en `respuestas.servicio`, `respuestas.contrato` y `respuestas.reunion`, sin límite de caracteres. Enviar pide además qué vende y qué incluye. FIRMA lo lee en Administración › Fichas de ingreso, en Servicio, Qué busca del contrato y Reunión.
- **Textos que crecen y dictado.** `AreaTexto` (`components/portal/AreaTexto.tsx`) es el campo de texto largo del portal: crece con lo que se escribe y trae «Contalo hablando», el dictado del navegador (Web Speech API, `es-AR`), que escribe en el campo sin mandar audio a FIRMA. Anda en Chrome, Edge y Safari, también en el celular; en Firefox el botón no aparece. Lo usan las preguntas abiertas de la ficha, los pedidos de contrato (closer, setter y los formularios propios), las notas y condiciones del alta y la ficha del CRM, y en Asuntos el chat, la novedad, la nota y el próximo paso (este sin dictado). El resto de los `textarea.input` del portal crece con `field-sizing` (index.css).

Pruebas en `supabase/pruebas/ficha_ingreso.sql`. En la maqueta: `?pantalla=inicio`, `?pantalla=ingreso` (con `&ficha=norte`, enviada, o `&paso=2` para abrir un paso) y `?pantalla=admin-fichas`.
