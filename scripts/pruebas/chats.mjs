/**
 * Pruebas del lector de chats exportados de WhatsApp
 * (components/portal/equipo/chats.ts, migración 0082).
 *
 *   node scripts/pruebas/chats.mjs
 */
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';

const { leerChat, leerArchivo, armarContenido, aIso, tipoDe, duracionCorta, mediana } = await import('../../components/portal/equipo/chats.ts');

let hechas = 0;
const prueba = async (nombre, f) => {
  await f();
  hechas++;
  console.log(`✓ ${nombre}`);
};

const ANDROID = [
  '02/11/26, 09:58 - Los mensajes y las llamadas están cifrados de extremo a extremo. Nadie fuera de este chat puede leerlos.',
  '02/11/26, 10:00 - Juan Pérez: Hola',
  '02/11/26, 10:05 - Juan Pérez: ¿Está?',
  '02/11/26, 10:30 - Ana Closer: Hola Juan, ¿cómo estás?',
  'Te cuento cómo sigue:',
  'mañana te paso la propuesta',
  '02/11/26, 13:00 - Ana Closer: <Multimedia omitido>',
  '02/11/26, 13:01 - Ana Closer: PTT-20261102-WA0001.opus (archivo adjunto)',
  '13/11/26, 22:00 - Juan Pérez: Se eliminó este mensaje',
  '13/11/26, 22:01 - Juan Pérez: ok: dale',
].join('\n');

const IPHONE = [
  '‎[2/11/26, 10:00:12 a. m.] Juan Pérez: Hola',
  '[2/11/26, 1:30:00 p. m.] Ana Closer: Buenas tardes',
  '[2/11/26, 12:05:00 a. m.] Ana Closer: Medianoche',
  '‎[2/11/26, 1:31:00 p. m.] Ana Closer: ‎imagen omitida',
].join('\r\n');

const INGLES = ['11/13/26, 9:15 PM - Ana: Hi', '11/13/26, 9:20 PM - Bob: Hello'].join('\n');

await prueba('Android en español: autores, renglones que siguen y avisos del sistema', () => {
  const c = leerChat(ANDROID, 'Chat de WhatsApp con Juan Pérez.txt');
  assert.equal(c.contactoDelArchivo, 'Juan Pérez');
  assert.equal(c.formatoFecha, 'dmy');
  assert.equal(c.mensajes.length, 6, 'descarta el aviso de cifrado y el mensaje eliminado');
  assert.deepEqual(c.autores.map((a) => a.nombre), ['Juan Pérez', 'Ana Closer'], 'con empate, en el orden en que aparecen');
  assert.equal(c.mensajes[2].texto, 'Hola Juan, ¿cómo estás?\nTe cuento cómo sigue:\nmañana te paso la propuesta');
  assert.equal(c.mensajes[3].tipo, 'otro');
  assert.equal(c.mensajes[4].tipo, 'audio');
  assert.equal(c.mensajes[4].texto, '', 'de un adjunto no se guarda el nombre del archivo');
  assert.equal(c.mensajes[5].texto, 'ok: dale', 'los dos puntos del mensaje quedan en el texto');
  assert.deepEqual(c.mensajes[5].local, { a: 2026, m: 11, d: 13, h: 22, mi: 1, s: 0 });
});

await prueba('iPhone con a. m. y p. m. y caracteres invisibles', () => {
  const c = leerChat(IPHONE);
  assert.equal(c.mensajes.length, 4);
  assert.equal(c.mensajes[0].local.h, 10);
  assert.equal(c.mensajes[1].local.h, 13);
  assert.equal(c.mensajes[2].local.h, 0);
  assert.equal(c.mensajes[3].tipo, 'imagen');
  assert.equal(c.mensajes[0].autor, 'Juan Pérez');
});

await prueba('en inglés con el mes primero', () => {
  const c = leerChat(INGLES, 'WhatsApp Chat with Bob.txt');
  assert.equal(c.formatoFecha, 'mdy');
  assert.deepEqual(c.mensajes[0].local, { a: 2026, m: 11, d: 13, h: 21, mi: 15, s: 0 });
  assert.equal(c.contactoDelArchivo, 'Bob');
});

await prueba('la hora se lee en la zona elegida', () => {
  const l = { a: 2026, m: 11, d: 2, h: 10, mi: 0, s: 0 };
  assert.equal(aIso(l, 'America/Argentina/Buenos_Aires'), '2026-11-02T13:00:00.000Z');
  assert.equal(aIso(l, 'America/Lima'), '2026-11-02T15:00:00.000Z');
  assert.equal(aIso({ a: 2026, m: 7, d: 1, h: 10, mi: 0, s: 0 }, 'America/New_York'), '2026-07-01T14:00:00.000Z', 'con horario de verano');
  assert.equal(aIso(l, 'America/New_York'), '2026-11-02T15:00:00.000Z', 'sin horario de verano');
});

await prueba('el contenido para la base marca equipo y cliente y saca a los ignorados', () => {
  const c = leerChat(ANDROID);
  const contenido = armarContenido(c, { 'Ana Closer': { tipo: 'equipo', miembro: 'm1' }, 'Juan Pérez': { tipo: 'ignorar' } }, 'America/Argentina/Buenos_Aires', ' Juan ');
  assert.equal(contenido.contacto, 'Juan');
  assert.equal(contenido.mensajes.length, 3);
  assert.ok(contenido.mensajes.every((m) => m.de === 'equipo' && m.miembro === 'm1'));
  const ambos = armarContenido(c, { 'Ana Closer': { tipo: 'equipo', miembro: 'm1' }, 'Juan Pérez': { tipo: 'cliente' } }, 'America/Argentina/Buenos_Aires', 'Juan');
  assert.equal(ambos.mensajes[0].de, 'cliente');
  assert.equal(ambos.mensajes[0].miembro, undefined);
  assert.equal(ambos.mensajes[0].en, '2026-11-02T13:00:00.000Z');
});

await prueba('el .zip de WhatsApp se abre y se lee el _chat.txt', async () => {
  const zip = zipSync({ '_chat.txt': strToU8(IPHONE), 'IMG-0001.jpg': new Uint8Array([1, 2, 3]) });
  const archivo = new File([zip], 'WhatsApp Chat - Juan Pérez.zip');
  const c = await leerArchivo(archivo);
  assert.equal(c.mensajes.length, 4);
  assert.equal(c.contactoDelArchivo, 'Juan Pérez');
  await assert.rejects(leerArchivo(new File(['hola'], 'otra.txt')), /No encontramos mensajes/);
});

await prueba('tipos, duraciones y mediana', () => {
  assert.equal(tipoDe('documento omitido'), 'documento');
  assert.equal(tipoDe('video omitido'), 'video');
  assert.equal(tipoDe('Hola, te mando el link'), 'texto');
  assert.equal(duracionCorta(1800), '30 min');
  assert.equal(duracionCorta(7500), '2 h 5 min');
  assert.equal(duracionCorta(3 * 86400), '3 días');
  assert.equal(duracionCorta(null), '—');
  assert.equal(mediana([1800, 7200]), 4500, 'igual que percentile_cont de la base');
  assert.equal(mediana([5, 1, 3]), 3);
  assert.equal(mediana([]), null);
});

console.log(`\n${hechas} pruebas del lector de chats`);
