import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Aviso } from '../ui';
import { EditorWord, type EditorWordRef } from '../editor/EditorWord';
import { llamarSobres } from '../firmas/api';
import { confirmar, confirmacionAbierta } from '../confirmar';

/**
 * Edición del contrato del cliente desde la ficha del CRM, con el mismo
 * editor de los Word de los asuntos (components/portal/editor). Se edita
 * el Word que se armó con el modelo del servicio. Guardar borrador lo deja
 * guardado sin tocar el contrato; Publicar lo vuelve el contrato y el
 * servidor rehace el PDF que se manda a firmar (api/firma/sobres.ts,
 * acciones crm_word, crm_borrador y crm_publicar, migración 0086).
 */

const SALIR_SIN_GUARDAR = { titulo: '¿Salir sin guardar?', detalle: 'Tenés cambios sin guardar. Si salís, se pierden.', accion: 'Salir sin guardar' };
/** El servidor responde esto cuando otra persona guardó un borrador mientras se editaba. */
const OTRO_GUARDO = 'Otra persona guardó cambios en este contrato.';

/** El Word en base64, como lo espera el servidor. */
function enBase64(blob: Blob): Promise<string> {
  return new Promise((resolver, fallar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).replace(/^data:[^,]*,/, ''));
    lector.onerror = () => fallar(new Error('No se pudo leer el documento.'));
    lector.readAsDataURL(blob);
  });
}

export const EditorContrato: React.FC<{
  clienteId: string;
  nombre: string;
  alCerrar: () => void;
  /** Se guardó o descartó un borrador: la ficha vuelve a leer el estado. */
  alCambiar: () => void;
  /** Se publicó: el PDF ya es el nuevo. estado es listo o faltan_datos. */
  alPublicar: (estado: string, avisos: string[]) => void;
}> = ({ clienteId, nombre, alCerrar, alCambiar, alPublicar }) => {
  const [doc, setDoc] = useState<{ blob: Blob; visto: string | null; borrador: boolean } | null>(null);
  const [sucio, setSucio] = useState(false);
  const [fijos, setFijos] = useState(0);
  const [ocupado, setOcupado] = useState<'' | 'guardar' | 'publicar'>('');
  const [error, setError] = useState<string | null>(null);
  const [falloCarga, setFalloCarga] = useState<string | null>(null);
  const editor = useRef<EditorWordRef>(null);
  // Sube con Reintentar para volver a pedir el contrato.
  const [intento, setIntento] = useState(0);

  // Abre el borrador si hay uno, si no el contrato publicado.
  useEffect(() => {
    let vivo = true;
    setFalloCarga(null);
    setDoc(null);
    void (async () => {
      const r = await llamarSobres<{ url: string; borrador: boolean; borrador_en: string | null }>({ accion: 'crm_word', cliente_id: clienteId });
      if (!vivo) return;
      if (!r.ok) return setFalloCarga(r.error);
      try {
        const res = await fetch(r.datos.url);
        if (!res.ok) throw new Error();
        const blob = await res.blob();
        if (vivo) setDoc({ blob, visto: r.datos.borrador_en, borrador: r.datos.borrador });
      } catch {
        if (vivo) setFalloCarga('No se pudo abrir el contrato. Revisá la conexión y reintentá.');
      }
    })();
    return () => {
      vivo = false;
    };
  }, [clienteId, intento]);

  const cerrar = useCallback(async () => {
    if (sucio && !(await confirmar(SALIR_SIN_GUARDAR))) return;
    alCerrar();
  }, [sucio, alCerrar]);

  // La página de atrás no se mueve. Escape sale, preguntando si hay cambios sin guardar.
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmacionAbierta()) void cerrar();
    };
    window.addEventListener('keydown', tecla);
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener('keydown', tecla);
    };
  }, [cerrar]);

  // Con cambios sin guardar, el navegador pregunta antes de cerrar la pestaña.
  useEffect(() => {
    if (!sucio) return;
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [sucio]);

  const marcarSucio = useCallback(() => setSucio(true), []);
  const listo = useCallback((editables: number, sinEditar: number) => {
    setFijos(sinEditar);
    if (!editables) setError('Este contrato no se puede editar acá: sus párrafos tienen campos, notas o un formato que el editor no sabe conservar. Corregí el modelo en Documentos y generalo de nuevo.');
  }, []);
  const fallo = useCallback(() => setFalloCarga('No se pudo abrir el contrato para editarlo. Generalo de nuevo y volvé a intentar.'), []);

  async function guardar() {
    if (!doc || !editor.current) return;
    setError(null);
    setOcupado('guardar');
    try {
      const word = await enBase64(editor.current.armar());
      let r = await llamarSobres<{ borrador_en: string }>({ accion: 'crm_borrador', cliente_id: clienteId, word, visto: doc.visto });
      if (!r.ok && r.error === OTRO_GUARDO) {
        const pisar = await confirmar({ titulo: '¿Guardar tus cambios igual?', detalle: 'Otra persona guardó cambios en este contrato mientras lo editabas. Si seguís, se pierden los suyos.', accion: 'Guardar los míos' });
        if (!pisar) return setOcupado('');
        r = await llamarSobres<{ borrador_en: string }>({ accion: 'crm_borrador', cliente_id: clienteId, word, pisar: true });
      }
      if (!r.ok) throw new Error(r.error);
      setDoc((d) => d && { ...d, visto: r.ok ? r.datos.borrador_en : d.visto, borrador: true });
      setSucio(false);
      alCambiar();
    } catch (e) {
      setError((e as Error).message || 'No se pudo guardar el borrador.');
    }
    setOcupado('');
  }

  async function publicar() {
    if (!doc || !editor.current) return;
    if (
      !(await confirmar({
        titulo: '¿Publicar estos cambios en el contrato?',
        detalle: 'El contrato que se manda a firmar pasa a ser este. Rehacemos el PDF, tarda unos segundos.',
        accion: 'Publicar',
        peligro: false,
      }))
    )
      return;
    setError(null);
    setOcupado('publicar');
    try {
      const word = await enBase64(editor.current.armar());
      const r = await llamarSobres<{ estado: string; avisos: string[] }>({ accion: 'crm_publicar', cliente_id: clienteId, word });
      if (!r.ok) throw new Error(r.error);
      setSucio(false);
      alPublicar(r.datos.estado, r.datos.avisos ?? []);
    } catch (e) {
      setError((e as Error).message || 'No se pudo publicar.');
      setOcupado('');
    }
  }

  const botonBarra = 'inline-flex items-center gap-1.5 h-9 px-3.5 rounded-control text-sm font-medium disabled:opacity-50';
  let estado: string;
  if (ocupado === 'publicar') estado = 'Publicando y rehaciendo el PDF.';
  else if (sucio) estado = 'Hay cambios sin guardar.';
  else if (doc?.borrador) estado = 'Borrador guardado.';
  else estado = 'Todavía no cambiaste nada.';

  return (
    <div className="portal fixed inset-0 z-50 flex flex-col bg-marfil text-tinta" role="dialog" aria-modal="true" aria-label={`Editar el contrato de ${nombre}`}>
      <header className="flex items-center gap-3 px-4 tab:px-6 h-16 shrink-0 bg-papel border-b border-borde-suave">
        <button type="button" onClick={() => void cerrar()} className="inline-flex items-center gap-2 text-sm font-medium text-tinta hover:underline underline-offset-4">
          <ArrowLeft size={16} aria-hidden="true" />
          <span className="hidden tab:inline">Volver a la ficha</span>
        </button>
        <span className="flex-1 min-w-0 truncate font-semibold text-[15px] text-center tab:text-left tab:pl-4">Contrato de {nombre}</span>
      </header>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 tab:px-6 py-2.5 shrink-0 bg-marfil border-b border-borde-suave text-sm">
        <p className="flex-1 min-w-[220px] leading-[1.45] text-tinta">
          <strong>Estás editando.</strong> {estado} Escribí directo sobre el contrato, como en Word. Se manda a firmar recién cuando publiques.
          {fijos > 0 && (
            <span className="text-piedra">
              {' '}
              {fijos === 1 ? 'Hay un párrafo' : `Hay ${fijos} párrafos`} en gris que no se {fijos === 1 ? 'puede' : 'pueden'} editar acá.
            </span>
          )}
        </p>
        <button type="button" onClick={() => void guardar()} disabled={!doc || !sucio || ocupado !== ''} className={`${botonBarra} border border-tinta text-tinta`}>
          {ocupado === 'guardar' ? 'Guardando…' : 'Guardar borrador'}
        </button>
        <button type="button" onClick={() => void publicar()} disabled={!doc || (!sucio && !doc.borrador) || ocupado !== ''} className={`${botonBarra} bg-tinta text-marfil`}>
          {ocupado === 'publicar' ? 'Publicando…' : 'Publicar'}
        </button>
        <button type="button" onClick={() => void cerrar()} disabled={ocupado !== ''} className="text-sm text-piedra underline underline-offset-4 hover:text-tinta">
          Salir
        </button>
      </div>
      {error && (
        <div className="px-4 tab:px-6 py-2.5 shrink-0 bg-papel border-b border-borde-suave">
          <Aviso tipo="error">{error}</Aviso>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-auto bg-linea-suave">
        {falloCarga ? (
          <div className="p-8 flex flex-col items-start gap-3 text-sm text-piedra">
            <p>{falloCarga}</p>
            <button type="button" onClick={() => setIntento((n) => n + 1)} className={`${botonBarra} border border-tinta text-tinta`}>
              Reintentar
            </button>
          </div>
        ) : !doc ? (
          <div className="p-8 eyebrow text-piedra animate-pulse">Abriendo el contrato</div>
        ) : (
          <EditorWord ref={editor} blob={doc.blob} alEditar={marcarSucio} alListo={listo} alError={fallo} />
        )}
      </div>
    </div>
  );
};
