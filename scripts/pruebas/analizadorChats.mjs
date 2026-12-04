/**
 * Pruebas del armado del chat que ve el modelo y de la verificación de las
 * citas (api/_lib/analisis/chat.ts). No llama a Claude.
 *
 *   node --import ./scripts/ia/cargador.mjs scripts/pruebas/analizadorChats.mjs
 */
import assert from 'node:assert/strict';
import { analizarChat, armarChat, chatParaCaso, CODIGOS_CHAT, ubicarCitaChat } from '../../api/_lib/analisis/chat.ts';
import { promptDelAnalizadorDeChats } from '../../api/_lib/analisis/prompt.ts';

let hechas = 0;
const prueba = async (nombre, f) => {
  await f();
  hechas++;
  console.log(`✓ ${nombre}`);
};

const equipo = [
  { id: 'm1', nombre: 'Lucía Fernández' },
  { id: 'm2', nombre: 'Tomás Rey' },
];
const contenido = {
  formato: 'whatsapp_export',
  contacto: 'Juan Pérez',
  zona: 'America/Argentina/Buenos_Aires',
  mensajes: [
    { en: '2026-11-02T13:00:00Z', de: 'cliente', texto: 'Hola Lucía, soy Juan. ¿Cuándo me mandan el acceso? Mi mail es juan@correo.com' },
    { en: '2026-11-02T13:30:00Z', de: 'equipo', miembro: 'm1', texto: 'Hola Juan! Hoy a la tarde te lo mando. Llamame al +54 9 11 5555-1234' },
    { en: '2026-11-02T13:31:00Z', de: 'equipo', miembro: 'm1', texto: 'Y con Escuela Ventas en 30 días facturás el doble seguro' },
    { en: '2026-11-02T14:00:00Z', de: 'equipo', miembro: 'm2', tipo: 'audio', texto: '' },
    { en: '2026-11-04T12:00:00Z', de: 'cliente', texto: 'Sigo sin el acceso, estoy muy molesto. Pagué 150.000 pesos' },
  ],
};

await prueba('reemplaza los nombres, los mails y los teléfonos, y deja los montos', () => {
  const c = armarChat(contenido, equipo, { cliente: 'Juan Pérez', empresa: 'Escuela Ventas' });
  assert.doesNotMatch(c.texto, /Juan|Lucía|Tomás|Escuela Ventas|juan@correo|5555/);
  assert.match(c.texto, /Hola \[equipo\], soy \[cliente\]/);
  assert.match(c.texto, /\[mail\]/);
  assert.match(c.texto, /\[teléfono\]/);
  assert.match(c.texto, /con \[empresa\] en 30 días/);
  assert.match(c.texto, /150\.000 pesos/);
});

await prueba('pone el día y la hora en la zona del chat y un rol por persona del equipo', () => {
  const c = armarChat(contenido, equipo, {});
  const filas = c.texto.split('\n');
  assert.equal(filas.length, 5);
  assert.match(filas[0], /^\[lun 02\/11\/26 10:00\] Cliente: /);
  assert.match(filas[1], /^\[lun 02\/11\/26 10:30\] Equipo 1: /);
  assert.match(filas[3], /^\[lun 02\/11\/26 11:00\] Equipo 2: \[audio\]$/);
  assert.equal(c.mensajesEquipo, 3);
  assert.equal(c.mensajesCliente, 2);
  assert.equal(c.conTextoEquipo, 2);
  assert.equal(c.personasEquipo, 2);
  assert.equal(c.recortado, false);
});

await prueba('con una sola persona del equipo, la etiqueta es Equipo', () => {
  const c = armarChat({ ...contenido, mensajes: contenido.mensajes.filter((m) => m.miembro !== 'm2') }, equipo, {});
  assert.match(c.texto, /\] Equipo: Hola/);
});

await prueba('un chat muy largo deja lo más reciente', () => {
  const mensajes = Array.from({ length: 2000 }, (_, i) => ({
    en: new Date(Date.UTC(2026, 9, 1, 12, i)).toISOString(),
    de: i % 2 ? 'equipo' : 'cliente',
    miembro: 'm1',
    texto: `Mensaje número ${i} ${'con bastante texto '.repeat(5)}`,
  }));
  const c = armarChat({ mensajes }, equipo, {});
  assert.equal(c.recortado, true);
  assert.ok(c.texto.length <= 120_000);
  assert.match(c.texto, /Mensaje número 1999 /);
  assert.doesNotMatch(c.texto, /Mensaje número 0 /);
});

await prueba('una cita vale solo si está textual y del lado que pide el código', () => {
  const c = armarChat(contenido, equipo, { cliente: 'Juan Pérez', empresa: 'Escuela Ventas' });
  assert.ok(ubicarCitaChat(c, 'Hoy a la tarde te lo mando', 'equipo'));
  assert.ok(ubicarCitaChat(c, '[lun 02/11/26 10:30] Equipo 1: Hoy a la tarde te lo mando', 'equipo'), 'con la etiqueta copiada');
  assert.ok(ubicarCitaChat(c, 'Sigo sin el acceso ... estoy muy molesto', 'cliente'), 'salteando con «...»');
  assert.equal(ubicarCitaChat(c, 'Hoy a la tarde te lo mando', 'cliente'), null, 'del lado equivocado');
  assert.equal(ubicarCitaChat(c, 'te lo mando mañana sin falta', 'equipo'), null, 'inventada');
  // Dos mensajes seguidos de la misma persona se leen juntos.
  assert.ok(ubicarCitaChat(c, 'te lo mando. Llamame al [teléfono] Y con [empresa] en 30 días', 'equipo'));
  assert.equal(ubicarCitaChat(c, 'Hoy a la tarde', 'equipo')?.cuando, 'lun 02/11/26 10:30');
});

await prueba('el caso de prueba lleva el mismo chat, sin nombres ni ids reales', () => {
  const { contenido: c } = chatParaCaso(contenido, equipo, { cliente: 'Juan Pérez', empresa: 'Escuela Ventas' });
  const texto = JSON.stringify(c);
  assert.doesNotMatch(texto, /Juan|Lucía|Tomás|Escuela Ventas|juan@correo|5555|"m1":|"contacto"/);
  assert.deepEqual(c.mensajes.map((m) => m.miembro ?? null), [null, 'm1', 'm1', 'm2', null]);
  // El evaluador arma con eso el mismo chat que vio el modelo.
  assert.equal(armarChat(c, [], {}).texto, armarChat(contenido, equipo, { cliente: 'Juan Pérez', empresa: 'Escuela Ventas' }).texto);
});

await prueba('sin mensajes escritos de los dos lados no llama al modelo', async () => {
  const r = await analizarChat({
    analisis_id: 'x',
    version: 'chat-1.0',
    organizacion_id: 'o',
    ocurrida_en: '2026-11-02T13:00:00Z',
    contenido: { mensajes: [{ en: '2026-11-02T13:00:00Z', de: 'equipo', miembro: 'm1', texto: 'Hola' }, { en: '2026-11-02T13:05:00Z', de: 'cliente', tipo: 'audio', texto: '' }] },
    equipo,
    cliente: null,
    empresa: null,
  });
  assert.deepEqual(r.codigos, []);
  assert.equal(r.modelo, '');
});

await prueba('el documento del analizador define cada código del libro', () => {
  const prompt = promptDelAnalizadorDeChats();
  for (const codigo of Object.keys(CODIGOS_CHAT)) assert.match(prompt, new RegExp(`\\*\\*${codigo} · `), codigo);
  for (const campo of ['lectura', 'lectura_legal', 'pautas', 'pautas_legales', 'hallazgos', 'descartes']) assert.match(prompt, new RegExp(`\\*\\*${campo}\\.\\*\\*`), campo);
  assert.doesNotMatch(prompt, /peso\s*\d|a_mejorar|\b(A1|A2|L1|L2)\b/i, 'los pesos, las bandas y las reglas no los ve el modelo');
});

console.log(`\n${hechas} pruebas del analizador de chats`);
