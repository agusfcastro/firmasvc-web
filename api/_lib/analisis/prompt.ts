/**
 * Instrucciones de los analizadores. Las fuentes son docs/ANALIZADOR_VENTA.md
 * y docs/ANALIZADOR_CHATS.md (vercel.json las incluye en /api/cola/procesar).
 * En el de llamadas, después del primer «---», la clasificación va entre
 * «<!-- clasificacion -->» y «<!-- analisis -->» y el análisis, desde ahí
 * hasta el final. En el de chats, el análisis va desde «<!-- analisis -->»
 * hasta el final. Se leen una vez por instancia de la función.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ARCHIVO = 'docs/ANALIZADOR_VENTA.md';
const ARCHIVO_CHATS = 'docs/ANALIZADOR_CHATS.md';
const MARCA_CLASIFICACION = '<!-- clasificacion -->';
const MARCA_ANALISIS = '<!-- analisis -->';

let cache: { clasificacion: string; analisis: string } | null = null;
let cacheChats: string | null = null;

function leerDoc(archivo = ARCHIVO): string {
  const candidatos = [path.join(process.cwd(), archivo)];
  try {
    candidatos.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..', archivo));
  } catch {
    // Sin import.meta.url (por ejemplo, empaquetado): queda solo process.cwd().
  }
  for (const c of candidatos) {
    try {
      return readFileSync(c, 'utf8');
    } catch {
      // Probar el siguiente.
    }
  }
  throw new Error(`No se encontró ${archivo}.`);
}

/** Las dos partes del documento. */
export function partesDelAnalizador(): { clasificacion: string; analisis: string } {
  if (cache) return cache;
  const doc = leerDoc();
  // Las marcas cuentan después del primer «---»: antes está la explicación para personas.
  const separador = doc.indexOf('\n---\n');
  const c = separador < 0 ? -1 : doc.indexOf(MARCA_CLASIFICACION, separador);
  const a = c < 0 ? -1 : doc.indexOf(MARCA_ANALISIS, c);
  if (c < 0 || a < 0 || a < c) throw new Error(`${ARCHIVO} no tiene el formato esperado.`);
  const clasificacion = doc.slice(c + MARCA_CLASIFICACION.length, a).trim();
  const analisis = doc.slice(a + MARCA_ANALISIS.length).trim();
  if (!clasificacion || !analisis) throw new Error(`${ARCHIVO} tiene una parte vacía.`);
  cache = { clasificacion, analisis };
  return cache;
}

/** El analizador de chats (migración 0083): lo que sigue a «<!-- analisis -->» después del primer «---». */
export function promptDelAnalizadorDeChats(): string {
  if (cacheChats) return cacheChats;
  const doc = leerDoc(ARCHIVO_CHATS);
  const separador = doc.indexOf('\n---\n');
  const a = separador < 0 ? -1 : doc.indexOf(MARCA_ANALISIS, separador);
  if (a < 0) throw new Error(`${ARCHIVO_CHATS} no tiene el formato esperado.`);
  const analisis = doc.slice(a + MARCA_ANALISIS.length).trim();
  if (!analisis) throw new Error(`${ARCHIVO_CHATS} está vacío.`);
  cacheChats = analisis;
  return cacheChats;
}
