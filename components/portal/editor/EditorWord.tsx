import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Bold, Italic, Redo2, Underline, Undo2 } from 'lucide-react';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { FORMATOS_ASUNTO } from '../asuntos';
import { armarDocumento, editarParrafo, formatearParrafo, leerDocumento, limpiar, parrafoBorrado, parrafoNuevo, type Documento, type Estilo, type Marca } from './wordXml';
import { cargarFuentesDocumentos } from './fuentes';

/**
 * Editor de un Word, para los asuntos (solo FIRMA) y el contrato de la
 * ficha del CRM. El documento se dibuja igual que en el visor
 * (docx-preview) y se edita de corrido, como en Word: se escribe en
 * cualquier lado, se seleccionan varios párrafos para borrarlos o
 * pegar encima, Enter abre un párrafo y Borrar o Suprimir en el borde
 * lo une con el vecino. Al guardar no se convierte nada: se toma el
 * Word original y se le cambia solo el texto de los párrafos tocados
 * (wordXml.ts), así el formato queda intacto. Los párrafos con campos,
 * notas o imágenes quedan fijos: se ven pero no se editan, y una
 * selección que los cruza no borra nada.
 *
 * Negrita, cursiva y subrayado se marcan en pantalla con un tramo
 * data-fmt-b/i/u y al guardar se escriben en los w:r del párrafo
 * (formatearParrafo). Deshacer y rehacer usan un historial propio con
 * fotos de las hojas, porque el del navegador no sabe de los párrafos
 * que arma el editor.
 */
export interface EditorWordRef {
  /** El Word con los cambios que hay en pantalla. */
  armar: () => Blob;
}

interface Estado {
  zip: Record<string, Uint8Array>;
  doc: Documento;
  /** Los párrafos del archivo que se pueden editar. Los que ya no están en pantalla se borraron. */
  editables: Set<number>;
}

const EDITABLE = 'parrafo-editable';

/** El último tramo con letra de un párrafo dibujado, para que lo nuevo se vea igual. */
function molde(p: HTMLElement): HTMLElement {
  const tramos = p.querySelectorAll<HTMLElement>('span');
  const ultimo = tramos.length ? (tramos[tramos.length - 1].cloneNode(false) as HTMLElement) : document.createElement('span');
  ultimo.removeAttribute('id');
  return ultimo;
}

/** Letras del párrafo antes de un punto dado. */
function letrasHasta(p: HTMLElement, nodo: Node, offset: number): number {
  const antes = document.createRange();
  antes.selectNodeContents(p);
  antes.setEnd(nodo, offset);
  return antes.toString().length;
}

/** Cuántas letras hay antes del cursor dentro del párrafo, o null si el cursor no está ahí. */
function letrasAntes(p: HTMLElement): number | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
  const r = sel.getRangeAt(0);
  if (!p.contains(r.startContainer)) return null;
  return letrasHasta(p, r.startContainer, r.startOffset);
}

function ponerCursor(p: HTMLElement, letras: number) {
  const sel = window.getSelection();
  if (!sel) return;
  const r = document.createRange();
  const recorrido = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let falta = letras;
  let puesto = false;
  for (let n = recorrido.nextNode() as Text | null; n; n = recorrido.nextNode() as Text | null) {
    if (falta <= n.length) {
      r.setStart(n, falta);
      puesto = true;
      break;
    }
    falta -= n.length;
  }
  if (!puesto) {
    // Sin texto todavía: adentro del último tramo, para que lo escrito tome su formato.
    r.selectNodeContents(p.querySelector('span:last-of-type') ?? p);
    r.collapse(letras === 0);
  } else r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
}

const parrafoDe = (n: Node | null): HTMLElement | null => {
  const el = n instanceof Element ? n : n?.parentElement ?? null;
  return el?.closest<HTMLElement>(`p.${EDITABLE}`) ?? null;
};

/** Un párrafo nuevo, vacío o con texto, justo después de p y con su formato. */
function parrafoTras(p: HTMLElement, texto: string): HTMLElement {
  const tramo = molde(p);
  tramo.textContent = texto;
  const nuevo = p.cloneNode(false) as HTMLElement;
  nuevo.removeAttribute('id');
  delete nuevo.dataset.idx;
  // Va después del párrafo original que tiene delante y copia su formato.
  nuevo.dataset.tras = p.dataset.idx ?? p.dataset.tras;
  nuevo.dataset.fuente = p.dataset.idx ?? p.dataset.fuente;
  // Lo que se escriba fuera del tramo (pasa en un párrafo vacío) se ve con la misma letra.
  const vivo = [...p.querySelectorAll<HTMLElement>('span')].pop();
  if (vivo) {
    const letra = getComputedStyle(vivo);
    for (const prop of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'color'] as const) nuevo.style[prop] = letra[prop];
  }
  nuevo.append(tramo);
  p.after(nuevo);
  return nuevo;
}

/** Suma al final de p el texto de otro párrafo, con la letra de p. */
function sumarTexto(p: HTMLElement, texto: string) {
  if (!texto) return;
  const tramo = molde(p);
  tramo.textContent = texto;
  p.append(tramo);
}

/** Se puede borrar salvo que sea el único párrafo de su celda o de la hoja. */
const sePuedeBorrar = (p: HTMLElement) => (p.parentElement?.querySelectorAll(':scope > p').length ?? 0) > 1;

/**
 * Borra lo seleccionado, aunque abarque varios párrafos: el primero se
 * queda con lo que había antes de la selección y lo que queda del
 * último. Devuelve dónde queda el cursor, o null si la selección
 * cruza algo que no se edita (un párrafo fijo, una tabla, otra celda).
 */
function borrarRango(r: Range): { p: HTMLElement; letras: number } | null {
  const ini = parrafoDe(r.startContainer);
  const fin = parrafoDe(r.endContainer);
  if (!ini || !fin) return null;
  const letras = letrasHasta(ini, r.startContainer, r.startOffset);
  if (ini === fin) {
    r.deleteContents();
    return { p: ini, letras };
  }
  if (ini.parentElement !== fin.parentElement) return null;
  const medio: HTMLElement[] = [];
  for (let n = ini.nextElementSibling; n && n !== fin; n = n.nextElementSibling) {
    if (!(n instanceof HTMLElement) || !n.matches(`p.${EDITABLE}`)) return null;
    medio.push(n);
  }
  const cola = document.createRange();
  cola.setStart(r.startContainer, r.startOffset);
  cola.setEnd(ini, ini.childNodes.length);
  cola.deleteContents();
  const cabeza = document.createRange();
  cabeza.setStart(fin, 0);
  cabeza.setEnd(r.endContainer, r.endOffset);
  cabeza.deleteContents();
  for (const m of medio) m.remove();
  sumarTexto(ini, fin.textContent ?? '');
  fin.remove();
  return { p: ini, letras };
}

const ESTILO_CSS: Record<Estilo, { prop: 'fontWeight' | 'fontStyle' | 'textDecorationLine'; si: string; no: string }> = {
  b: { prop: 'fontWeight', si: 'bold', no: 'normal' },
  i: { prop: 'fontStyle', si: 'italic', no: 'normal' },
  u: { prop: 'textDecorationLine', si: 'underline', no: 'none' },
};

/** Si la letra ya tiene ese estilo, según cómo se ve. */
function tieneEstilo(el: Element, estilo: Estilo): boolean {
  const c = getComputedStyle(el);
  if (estilo === 'b') return Number(c.fontWeight) >= 600 || c.fontWeight === 'bold';
  if (estilo === 'i') return c.fontStyle === 'italic' || c.fontStyle === 'oblique';
  // El subrayado no se hereda en el estilo calculado: se mira hacia arriba hasta el párrafo.
  for (let n: Element | null = el; n && !n.matches('article'); n = n.parentElement) if (getComputedStyle(n).textDecorationLine.includes('underline')) return true;
  return false;
}

/** Las marcas de formato de un párrafo, leídas de los tramos data-fmt-* que tiene adentro. */
function marcasDe(p: HTMLElement): Marca[] {
  if (!p.querySelector('[data-fmt-b],[data-fmt-i],[data-fmt-u]')) return [];
  const marcas: Marca[] = [];
  const abiertas: Partial<Record<Estilo, Marca>> = {};
  let pos = 0;
  const recorrido = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  for (let n = recorrido.nextNode() as Text | null; n; n = recorrido.nextNode() as Text | null) {
    for (const estilo of ['b', 'i', 'u'] as const) {
      const duenio = n.parentElement?.closest<HTMLElement>(`[data-fmt-${estilo}]`);
      const valor = duenio && p.contains(duenio) ? duenio.getAttribute(`data-fmt-${estilo}`) === '1' : null;
      const abierta = abiertas[estilo];
      if (abierta && (valor === null || abierta.valor !== valor || abierta.hasta !== pos)) {
        marcas.push(abierta);
        delete abiertas[estilo];
      }
      if (valor === null) continue;
      const sigue = abiertas[estilo];
      if (sigue) sigue.hasta = pos + n.length;
      else abiertas[estilo] = { desde: pos, hasta: pos + n.length, estilo, valor };
    }
    pos += n.length;
  }
  for (const m of Object.values(abiertas)) if (m) marcas.push(m);
  return marcas;
}

/** Pone o saca un estilo en lo seleccionado, párrafo por párrafo. Devuelve si cambió algo. */
function aplicarEstilo(r: Range, raiz: HTMLElement, estilo: Estilo): boolean {
  const parrafos = [...raiz.querySelectorAll<HTMLElement>(`p.${EDITABLE}`)].filter((p) => r.intersectsNode(p));
  // Las letras seleccionadas, para saber si ya están todas con el estilo: entonces se saca.
  const letras: Text[] = [];
  for (const p of parrafos) {
    const recorrido = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let n = recorrido.nextNode() as Text | null; n; n = recorrido.nextNode() as Text | null) if (n.length && r.intersectsNode(n)) letras.push(n);
  }
  if (!letras.length) return false;
  const valor = !letras.every((n) => n.parentElement && tieneEstilo(n.parentElement, estilo));
  const css = ESTILO_CSS[estilo];
  const envueltos: HTMLElement[] = [];
  for (const p of parrafos) {
    const tramo = document.createRange();
    tramo.selectNodeContents(p);
    if (p.contains(r.startContainer)) tramo.setStart(r.startContainer, r.startOffset);
    if (p.contains(r.endContainer)) tramo.setEnd(r.endContainer, r.endOffset);
    if (tramo.collapsed || !tramo.toString()) continue;
    const contenido = tramo.extractContents();
    const envoltorio = document.createElement('span');
    envoltorio.setAttribute(`data-fmt-${estilo}`, valor ? '1' : '0');
    envoltorio.style[css.prop] = valor ? css.si : css.no;
    envoltorio.append(contenido);
    // Lo de adentro deja de decidir este estilo: manda el envoltorio.
    for (const el of envoltorio.querySelectorAll<HTMLElement>('*')) {
      el.removeAttribute(`data-fmt-${estilo}`);
      el.style[css.prop] = '';
    }
    tramo.insertNode(envoltorio);
    envueltos.push(envoltorio);
  }
  if (!envueltos.length) return false;
  // La selección queda sobre lo que se formateó, para poder seguir.
  const sel = window.getSelection();
  const nueva = document.createRange();
  nueva.setStartBefore(envueltos[0]);
  nueva.setEndAfter(envueltos[envueltos.length - 1]);
  sel?.removeAllRanges();
  sel?.addRange(nueva);
  return true;
}

/** Una foto de las hojas y del cursor, para deshacer. */
interface Foto {
  hojas: string[];
  cursor: { i: number; letras: number } | null;
}

export const EditorWord = forwardRef<
  EditorWordRef,
  {
    blob: Blob;
    alEditar: () => void;
    /** Cuántos párrafos quedaron editables y cuántos fijos. */
    alListo: (editables: number, fijos: number) => void;
    alError: () => void;
  }
>(({ blob, alEditar, alListo, alError }, ref) => {
  const [cuerpo, setCuerpo] = useState<HTMLDivElement | null>(null);
  const estilos = useRef<HTMLDivElement>(null);
  const estado = useRef<Estado | null>(null);
  const avisos = useRef({ alEditar, alListo, alError });
  avisos.current = { alEditar, alListo, alError };
  // Lo que usan los botones de arriba; lo completa el efecto del teclado.
  const acciones = useRef<{ estilo: (e: Estilo) => void; deshacer: () => void; rehacer: () => void } | null>(null);
  const [pila, setPila] = useState({ atras: 0, adelante: 0 });
  const [listo, setListo] = useState(false);

  useImperativeHandle(
    ref,
    () => ({
      armar: () => {
        const e = estado.current;
        if (!e || !cuerpo) throw new Error('El documento todavía no terminó de abrir.');
        const salida: string[] = [];
        const nuevos = new Map<number, string[]>();
        const vistos = new Set<number>();
        let anterior: number | null = null;
        for (const p of cuerpo.querySelectorAll<HTMLElement>(`p.${EDITABLE}`)) {
          let texto = (p.textContent ?? '').replace(/\n$/, '');
          const idx = p.dataset.idx ? Number(p.dataset.idx) : null;
          // Un párrafo con su lugar en el archivo, la primera vez que aparece.
          if (idx !== null && !vistos.has(idx)) {
            vistos.add(idx);
            const original = e.doc.parrafos[idx];
            // El navegador escribe los espacios del final como duros: vuelven a ser comunes.
            if (texto !== original.texto && !original.texto.includes('\u00a0')) texto = texto.replace(/\u00a0/g, ' ');
            salida[idx] = formatearParrafo(editarParrafo(original.xml, texto), marcasDe(p));
            anterior = idx;
            continue;
          }
          // Uno nuevo va detrás del original que tiene delante, con su formato.
          const tras = p.dataset.tras ? Number(p.dataset.tras) : idx ?? anterior;
          if (tras === null) continue;
          const fuente = p.dataset.fuente ? Number(p.dataset.fuente) : tras;
          const nuevo = formatearParrafo(parrafoNuevo(e.doc.parrafos[fuente].xml, texto.replace(/\u00a0/g, ' ')), marcasDe(p));
          nuevos.set(tras, [...(nuevos.get(tras) ?? []), nuevo]);
        }
        for (const i of e.editables) if (!vistos.has(i)) salida[i] = parrafoBorrado(e.doc.parrafos[i].xml);
        for (const [i, lista] of nuevos) salida[i] = (salida[i] ?? e.doc.parrafos[i].xml) + lista.join('');
        const zip = { ...e.zip, 'word/document.xml': strToU8(armarDocumento(e.doc, salida)) };
        return new Blob([zipSync(zip)], { type: FORMATOS_ASUNTO.docx });
      },
    }),
    [cuerpo],
  );

  // Abre el Word, lo dibuja y empareja cada párrafo dibujado con el suyo dentro del archivo.
  useEffect(() => {
    if (!cuerpo || !estilos.current) return;
    let vivo = true;
    const est = estilos.current;
    void (async () => {
      const zip = unzipSync(new Uint8Array(await blob.arrayBuffer()));
      const xml = zip['word/document.xml'];
      if (!xml) throw new Error('Sin documento');
      const doc = leerDocumento(strFromU8(xml));
      const { renderAsync } = await import('docx-preview');
      // Las letras del Word (Archivo, Calibri) aunque no estén instaladas en la compu.
      cargarFuentesDocumentos();
      // Sin cortar en páginas: así cada párrafo del archivo se dibuja una sola vez.
      await renderAsync(blob, cuerpo, est, {
        className: 'docx',
        inWrapper: true,
        breakPages: false,
        ignoreLastRenderedPageBreak: true,
        renderComments: false,
        renderChanges: false,
        experimental: false,
      });
      if (!vivo) return;

      const dibujados = [...cuerpo.querySelectorAll<HTMLElement>('article p')].filter((p) => !p.parentElement?.closest('p'));
      const parejo = dibujados.length === doc.parrafos.length;
      const editables = new Set<number>();
      let j = 0;
      for (const p of dibujados) {
        const texto = p.textContent ?? '';
        let k = -1;
        if (parejo) k = j++;
        else {
          // Si la cuenta no coincide, se empareja solo lo que tiene el mismo texto, un poco más adelante.
          for (let n = j; n < Math.min(j + 8, doc.parrafos.length); n++) {
            if (doc.parrafos[n].editable && doc.parrafos[n].texto === texto && (texto !== '' || n === j)) {
              k = n;
              break;
            }
          }
          if (k !== -1) j = k + 1;
        }
        const par = k === -1 ? null : doc.parrafos[k];
        // Solo se edita si lo que se ve es exactamente lo que el motor leyó del archivo.
        if (par && par.editable && par.texto === texto) {
          p.dataset.idx = String(k);
          p.classList.add(EDITABLE);
          editables.add(k);
        } else {
          p.classList.add('parrafo-fijo');
          p.contentEditable = 'false';
          p.title = 'Este párrafo no se puede editar acá. Para cambiarlo, subí el Word de nuevo.';
        }
      }
      // La hoja entera se edita de corrido. Lo que no es un párrafo editable queda fijo.
      for (const hoja of cuerpo.querySelectorAll<HTMLElement>('article')) {
        hoja.contentEditable = 'true';
        hoja.spellcheck = true;
        hoja.lang = 'es';
        hoja.classList.add('hoja-editable');
      }
      estado.current = { zip, doc, editables };
      setListo(true);
      avisos.current.alListo(editables.size, dibujados.length - editables.size);
    })().catch(() => vivo && avisos.current.alError());
    return () => {
      vivo = false;
      estado.current = null;
      setListo(false);
      cuerpo.replaceChildren();
      est.replaceChildren();
    };
  }, [blob, cuerpo]);

  // Teclado, pegado y selecciones. El navegador escribe dentro de un párrafo; partir, unir y
  // borrar entre párrafos lo hace el editor, así cada párrafo sigue atado al suyo del archivo.
  useEffect(() => {
    if (!cuerpo) return;
    const editado = () => avisos.current.alEditar();

    /* Historial propio: una foto antes de cada cambio. Lo que se escribe seguido va en una sola. */
    const pasado: Foto[] = [];
    let futuro: Foto[] = [];
    let ultima = 0;
    let ultimoTipo = '';
    const hojas = () => [...cuerpo.querySelectorAll<HTMLElement>('article.hoja-editable')];
    const contar = () => setPila({ atras: pasado.length, adelante: futuro.length });
    const foto = (): Foto => {
      const sel = window.getSelection();
      let cursor: Foto['cursor'] = null;
      if (sel?.rangeCount) {
        const r = sel.getRangeAt(0);
        const p = parrafoDe(r.startContainer);
        if (p) cursor = { i: [...cuerpo.querySelectorAll(`p.${EDITABLE}`)].indexOf(p), letras: letrasHasta(p, r.startContainer, r.startOffset) };
      }
      return { hojas: hojas().map((h) => h.innerHTML), cursor };
    };
    const apuntar = (tipo = 'cambio') => {
      const ahora = Date.now();
      if (tipo === 'escribir' && ultimoTipo === 'escribir' && ahora - ultima < 1500) {
        ultima = ahora;
        return;
      }
      pasado.push(foto());
      if (pasado.length > 200) pasado.shift();
      futuro = [];
      ultima = ahora;
      ultimoTipo = tipo;
      contar();
    };
    const volver = (f: Foto) => {
      hojas().forEach((h, i) => {
        if (f.hojas[i] !== undefined) h.innerHTML = f.hojas[i];
      });
      const p = f.cursor ? cuerpo.querySelectorAll<HTMLElement>(`p.${EDITABLE}`)[f.cursor.i] : null;
      if (p && f.cursor) {
        p.closest<HTMLElement>('article')?.focus({ preventScroll: true });
        ponerCursor(p, f.cursor.letras);
        p.scrollIntoView({ block: 'nearest' });
      }
      ultimoTipo = '';
      editado();
      contar();
    };
    const deshacer = () => {
      const f = pasado.pop();
      if (!f) return;
      futuro.push(foto());
      volver(f);
    };
    const rehacer = () => {
      const f = futuro.pop();
      if (!f) return;
      pasado.push(foto());
      volver(f);
    };
    const estilo = (e: Estilo) => {
      const r = rango();
      if (!r || r.collapsed) return;
      const antes = foto();
      if (aplicarEstilo(r, cuerpo, e)) {
        pasado.push(antes);
        futuro = [];
        ultimoTipo = '';
        editado();
        contar();
      }
    };
    acciones.current = { estilo, deshacer, rehacer };

    const rango = () => {
      const sel = window.getSelection();
      return sel && sel.rangeCount && cuerpo.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0) : null;
    };
    /** Selección que abarca más de un párrafo, o que empieza o termina fuera de uno editable. */
    const cruzada = (r: Range) => !r.collapsed && (parrafoDe(r.startContainer) !== parrafoDe(r.endContainer) || !parrafoDe(r.startContainer));

    /** Borra la selección si la hay. Devuelve el párrafo donde queda el cursor, o null si no se pudo. */
    const despejar = (): HTMLElement | null => {
      const r = rango();
      if (!r) return null;
      if (r.collapsed) return parrafoDe(r.startContainer);
      apuntar();
      const quedo = borrarRango(r);
      if (!quedo) return null;
      ponerCursor(quedo.p, quedo.letras);
      editado();
      return quedo.p;
    };

    const partir = (p: HTMLElement) => {
      const r = rango();
      if (!r || !p.contains(r.startContainer)) return;
      apuntar('partir');
      const cola = document.createRange();
      cola.selectNodeContents(p);
      cola.setStart(r.startContainer, r.startOffset);
      const texto = cola.toString();
      cola.deleteContents();
      ponerCursor(parrafoTras(p, texto), 0);
      editado();
    };

    /** Une el párrafo b al final de a y deja el cursor en la unión. */
    const unir = (a: HTMLElement, b: HTMLElement) => {
      apuntar();
      const largo = (a.textContent ?? '').length;
      sumarTexto(a, b.textContent ?? '');
      b.remove();
      ponerCursor(a, largo);
      editado();
    };

    const escribir = (texto: string) => {
      if (texto) document.execCommand('insertText', false, texto);
    };

    const tecla = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      const r = rango();
      if (!r) return;
      if (e.metaKey || e.ctrlKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' || k === 'y') {
          e.preventDefault();
          if (k === 'y' || e.shiftKey) rehacer();
          else deshacer();
          return;
        }
        if (k === 'b' || k === 'i' || k === 'u') {
          e.preventDefault();
          estilo(k);
          return;
        }
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) return;
        const p = despejar();
        if (p) partir(p);
        return;
      }
      if ((e.key !== 'Backspace' && e.key !== 'Delete') || !r.collapsed) return;
      const p = parrafoDe(r.startContainer);
      if (!p) return e.preventDefault();
      const letras = letrasAntes(p);
      const largo = (p.textContent ?? '').length;
      if (e.key === 'Backspace' && letras === 0) {
        e.preventDefault();
        const anterior = p.previousElementSibling as HTMLElement | null;
        if (anterior?.matches(`p.${EDITABLE}`)) unir(anterior, p);
        else if (!(p.textContent ?? '') && sePuedeBorrar(p)) {
          // Vacío y sin uno editable arriba: se borra, salvo que sea el único de su celda o de la hoja.
          const vecino = p.nextElementSibling as HTMLElement | null;
          apuntar();
          p.remove();
          if (vecino?.matches(`p.${EDITABLE}`)) ponerCursor(vecino, 0);
          editado();
        }
      } else if (e.key === 'Delete' && letras === largo) {
        e.preventDefault();
        const siguiente = p.nextElementSibling as HTMLElement | null;
        if (siguiente?.matches(`p.${EDITABLE}`)) unir(p, siguiente);
      }
    };

    const antes = (e: InputEvent) => {
      const r = rango();
      if (!r) return;
      const t = e.inputType;
      // Deshacer del navegador no sabe de los párrafos que arma el editor: se apaga para no romper el documento.
      if (t === 'historyUndo' || t === 'historyRedo') {
        e.preventDefault();
        return t === 'historyUndo' ? deshacer() : rehacer();
      }
      if (t === 'formatBold' || t === 'formatItalic' || t === 'formatUnderline') {
        e.preventDefault();
        return estilo(t === 'formatBold' ? 'b' : t === 'formatItalic' ? 'i' : 'u');
      }
      if (t.startsWith('format') || t.startsWith('history') || t === 'insertFromDrop' || t === 'deleteByDrag') return e.preventDefault();
      if (t === 'insertParagraph' || t === 'insertLineBreak') {
        // En el celular el Enter llega por acá.
        e.preventDefault();
        const p = despejar();
        if (p) partir(p);
        return;
      }
      if (t === 'insertFromPaste') return; // Lo maneja pegar.
      if (r.collapsed && !parrafoDe(r.startContainer)) return e.preventDefault();
      if (!cruzada(r)) {
        // Lo escribe el navegador dentro del párrafo: se guarda la foto de antes.
        apuntar(r.collapsed && t === 'insertText' ? 'escribir' : 'cambio');
        return;
      }
      // Escribir o borrar sobre varios párrafos: se borra la selección acá y después se escribe.
      e.preventDefault();
      const p = despejar();
      if (p && t.startsWith('insert')) escribir(limpiar(e.data ?? e.dataTransfer?.getData('text/plain') ?? ''));
    };

    const pegar = (e: ClipboardEvent) => {
      if (!rango()) return;
      e.preventDefault();
      apuntar();
      let p = despejar();
      if (!p) return;
      // Cada renglón del texto pegado es un párrafo. Los renglones vacíos no cuentan.
      const renglones = (e.clipboardData?.getData('text/plain') ?? '').split(/\r\n|\r|\n/).map(limpiar).filter((l, i) => i === 0 || l.trim());
      renglones.forEach((l, i) => {
        if (i > 0 && p) {
          partir(p);
          p = parrafoDe(rango()?.startContainer ?? null);
        }
        escribir(l);
      });
      editado();
    };

    const soltar = (e: DragEvent) => e.preventDefault();

    cuerpo.addEventListener('input', editado);
    cuerpo.addEventListener('keydown', tecla);
    cuerpo.addEventListener('beforeinput', antes);
    cuerpo.addEventListener('paste', pegar);
    cuerpo.addEventListener('drop', soltar);
    return () => {
      cuerpo.removeEventListener('input', editado);
      cuerpo.removeEventListener('keydown', tecla);
      cuerpo.removeEventListener('beforeinput', antes);
      cuerpo.removeEventListener('paste', pegar);
      cuerpo.removeEventListener('drop', soltar);
      acciones.current = null;
    };
  }, [cuerpo]);

  // Los botones no le sacan la selección al documento.
  const sinFoco = (e: React.MouseEvent) => e.preventDefault();
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const atajo = mac ? '⌘' : 'Ctrl+';
  const boton = 'w-9 h-9 inline-flex items-center justify-center rounded-control text-tinta hover:bg-marfil-oscuro disabled:opacity-35 disabled:hover:bg-transparent';
  const botones: { titulo: string; icono: React.ReactNode; hacer: () => void; apagado?: boolean }[] = [
    { titulo: `Deshacer (${atajo}Z)`, icono: <Undo2 size={16} aria-hidden="true" />, hacer: () => acciones.current?.deshacer(), apagado: !pila.atras },
    { titulo: `Rehacer (${atajo}${mac ? '⇧Z' : 'Y'})`, icono: <Redo2 size={16} aria-hidden="true" />, hacer: () => acciones.current?.rehacer(), apagado: !pila.adelante },
    { titulo: `Negrita (${atajo}B)`, icono: <Bold size={16} aria-hidden="true" />, hacer: () => acciones.current?.estilo('b') },
    { titulo: `Cursiva (${atajo}I)`, icono: <Italic size={16} aria-hidden="true" />, hacer: () => acciones.current?.estilo('i') },
    { titulo: `Subrayado (${atajo}U)`, icono: <Underline size={16} aria-hidden="true" />, hacer: () => acciones.current?.estilo('u') },
  ];

  return (
    <div className="vista-word editor-word pb-4 tab:pb-6 px-3 tab:px-6">
      <div className="sticky top-0 z-10 flex justify-center pt-3 pb-3 tab:pt-4">
        <div role="toolbar" aria-label="Formato" className="flex items-center gap-0.5 p-1 bg-papel border border-borde rounded-control shadow-sm">
          {botones.map((b, i) => (
            <React.Fragment key={b.titulo}>
              {i === 2 && <span className="w-px h-5 mx-1 bg-borde" aria-hidden="true" />}
              <button type="button" onMouseDown={sinFoco} onClick={b.hacer} disabled={!listo || b.apagado} title={b.titulo} aria-label={b.titulo} className={boton}>
                {b.icono}
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>
      <div ref={estilos} hidden />

      <div className="relative w-fit min-w-full">
        <div ref={setCuerpo} />
      </div>
    </div>
  );
});
EditorWord.displayName = 'EditorWord';
