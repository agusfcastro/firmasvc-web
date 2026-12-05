import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';

/**
 * Texto largo del portal: crece con lo que se escribe, sin barra de desplazamiento ni tamaño fijo,
 * y suma «Contalo hablando», el dictado del navegador (Web Speech API, en español). El dictado no
 * manda audio a FIRMA: el navegador escribe el texto en el campo y la persona lo puede corregir.
 * Anda en Chrome, Edge y Safari, también en el celular; donde no existe (Firefox) el botón no aparece.
 *
 * Se usa como un <textarea>: recibe value y onChange. El dictado llama a onChange con
 * `{ target: { value } }`, igual que Selector de campos.tsx.
 */

type Props = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> & {
  value: string;
  /** Sin esto lleva el micrófono. */
  sinDictado?: boolean;
  /** Alto máximo antes de desplazar adentro, en píxeles. Sin esto crece sin límite. */
  altoMaximo?: number;
  /** Clases del contenedor, por ejemplo flex-1 dentro de una fila. */
  claseEnvoltura?: string;
};

interface Reconocimiento {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

function crearReconocimiento(): Reconocimiento | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocimiento; webkitSpeechRecognition?: new () => Reconocimiento };
  const Clase = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Clase ? new Clase() : null;
}

export const hayDictado = (): boolean => typeof window !== 'undefined' && Boolean((window as unknown as Record<string, unknown>).SpeechRecognition ?? (window as unknown as Record<string, unknown>).webkitSpeechRecognition);

/** Une lo que ya estaba con lo dictado: un espacio en el medio y mayúscula después de un punto o al empezar. */
function unir(base: string, dicho: string): string {
  const d = dicho.trim();
  if (!d) return base;
  const empieza = !base.trim() || /[.!?¿¡\n]\s*$/.test(base);
  const texto = empieza ? d.charAt(0).toUpperCase() + d.slice(1) : d;
  if (!base) return texto;
  return /\s$/.test(base) ? base + texto : `${base} ${texto}`;
}

export const AreaTexto: React.FC<Props> = ({ value, onChange, sinDictado, altoMaximo, claseEnvoltura = '', className = '', rows = 3, style, ...resto }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [puede, setPuede] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Reconocimiento | null>(null);
  const alCambiar = useRef(onChange);
  alCambiar.current = onChange;

  // Después de montar, así el HTML del servidor y el del navegador son iguales.
  useEffect(() => setPuede(!sinDictado && hayDictado()), [sinDictado]);
  useEffect(() => () => rec.current?.abort(), []);

  // Crece con el texto. Donde el navegador entiende field-sizing (index.css) lo hace solo; si no, se mide acá.
  const medir = () => {
    const el = ref.current;
    if (!el) return;
    if (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')) {
      // Con field-sizing el alto es el del contenido: solo el tope y el desplazamiento.
      if (altoMaximo) el.style.maxHeight = `${altoMaximo}px`;
      el.style.overflowY = el.scrollHeight > el.clientHeight + 1 ? 'auto' : 'hidden';
      return;
    }
    el.style.height = 'auto';
    const alto = el.scrollHeight + (el.offsetHeight - el.clientHeight);
    el.style.height = `${altoMaximo ? Math.min(alto, altoMaximo) : alto}px`;
    // Con un tope (altoMaximo o el max-height de index.css) lo que no entra se desplaza adentro.
    el.style.overflowY = el.scrollHeight > el.clientHeight + 1 ? 'auto' : 'hidden';
  };
  useLayoutEffect(medir, [value, altoMaximo]);

  // Si cambia el tamaño (girar el celular, abrir el panel, cargar la fuente), vuelve a medir.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let ancho = el.clientWidth;
    const o = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (el.clientWidth === ancho) return;
      ancho = el.clientWidth;
      medir();
    });
    o?.observe(el);
    void document.fonts?.ready.then(medir);
    return () => o?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [altoMaximo]);

  const emitir = (texto: string) => alCambiar.current?.({ target: { value: texto }, currentTarget: { value: texto } } as unknown as React.ChangeEvent<HTMLTextAreaElement>);

  const dictar = () => {
    if (escuchando) {
      rec.current?.stop();
      return;
    }
    const r = crearReconocimiento();
    if (!r) return;
    setError(null);
    const base = value;
    let finales = '';
    r.lang = 'es-AR';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let parcial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finales = `${finales} ${t}`;
        else parcial += ` ${t}`;
      }
      emitir(unir(base, `${finales}${parcial}`.replace(/\s+/g, ' ')));
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('Para dictar, permití el micrófono en tu navegador.');
      else if (e.error === 'no-speech') setError('No te escuchamos. Probá de nuevo más cerca del micrófono.');
      else if (e.error !== 'aborted') setError('El dictado se cortó. Probá de nuevo.');
    };
    r.onend = () => {
      setEscuchando(false);
      rec.current = null;
      // Queda lo último entendido, sin las partes que el navegador no confirmó.
      if (finales.trim()) emitir(unir(base, finales.replace(/\s+/g, ' ')));
      ref.current?.focus();
    };
    rec.current = r;
    try {
      r.start();
      setEscuchando(true);
    } catch {
      setError('No se pudo usar el micrófono.');
    }
  };

  return (
    <span className={`block ${claseEnvoltura}`}>
      <span className="relative block">
        <textarea
          ref={ref}
          rows={rows}
          value={value}
          onChange={onChange}
          className={`campo-crece ${className}`}
          style={{ ...style, resize: 'none', ...(puede ? { paddingBottom: '3.25rem' } : {}) }}
          {...resto}
        />
        {puede && (
          <button
            type="button"
            onClick={dictar}
            disabled={resto.disabled || resto.readOnly}
            aria-pressed={escuchando}
            className={`absolute left-2 bottom-2 inline-flex items-center gap-1.5 h-8 rounded-full border px-3 text-[13px] transition-colors disabled:opacity-50 ${
              escuchando ? 'bg-tinta text-marfil border-tinta' : 'bg-marfil/80 text-tinta border-borde-suave hover:border-tinta'
            }`}
          >
            {escuchando ? (
              <>
                <span className="w-2 h-2 rounded-full bg-[#E0533F] shadow-[0_0_0_4px_rgba(224,83,63,0.25)] animate-pulse" aria-hidden="true" /> Escuchando… tocá para terminar
              </>
            ) : (
              <>
                <Mic size={15} aria-hidden="true" /> Contalo hablando
              </>
            )}
          </button>
        )}
      </span>
      {error && (
        <span role="alert" className="block text-[12.5px] text-peligro mt-1.5">
          {error}
        </span>
      )}
    </span>
  );
};
