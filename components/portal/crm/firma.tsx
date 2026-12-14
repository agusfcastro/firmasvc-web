import React, { useEffect, useState } from 'react';
import { Check, Circle, ClipboardCopy } from 'lucide-react';
import { claseBotonHero } from '../../Button';

/** Copiar al portapapeles, con el botón que se usa en el CRM y en el panel. */

export async function copiarAlPortapapeles(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Respaldo para navegadores que no dan acceso al portapapeles.
    try {
      const area = document.createElement('textarea');
      area.value = texto;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** Botón de portapapeles. En la tabla va solo el ícono, en la ficha con texto. */
export const BotonCopiar: React.FC<{ texto: string; etiqueta?: string; descripcion: string; variante?: 'icono' | 'claro' }> = ({ texto, etiqueta, descripcion, variante = 'icono' }) => {
  const [estado, setEstado] = useState<'' | 'ok' | 'error'>('');

  useEffect(() => {
    if (!estado) return;
    const t = window.setTimeout(() => setEstado(''), 2000);
    return () => window.clearTimeout(t);
  }, [estado]);

  const Icono = estado === 'ok' ? Check : ClipboardCopy;
  const clase =
    variante === 'icono'
      ? claseBotonHero(estado === 'ok' ? 'primary' : 'ghost', 'md', false, true)
      : `${claseBotonHero('light', 'md')} !bg-marfil !text-tinta hover:!bg-white`;

  return (
    <button
      type="button"
      title={estado === 'ok' ? 'Copiado' : descripcion}
      aria-label={descripcion}
      onClick={async (e) => {
        e.stopPropagation();
        setEstado((await copiarAlPortapapeles(texto)) ? 'ok' : 'error');
      }}
      className={clase}
    >
      <Icono size={variante === 'icono' ? 16 : 16} aria-hidden="true" />
      {variante !== 'icono' && (estado === 'ok' ? 'Copiado' : estado === 'error' ? 'No se pudo copiar' : etiqueta)}
      <span className="sr-only" aria-live="polite">
        {estado === 'ok' ? 'Link copiado' : estado === 'error' ? 'No se pudo copiar el link' : ''}
      </span>
    </button>
  );
};

/**
 * Viñetas del estado de una firma: si ya firmó el cliente y, abajo, si está
 * completo (listado de Clientes) o si firmó la empresa (panel de Firmas).
 */
export const EstadoFirmaVinetas: React.FC<{
  cliente: boolean;
  /** Segunda viñeta: en Clientes «Completo»; en Firmas «Firmado por la empresa». null la oculta. */
  segunda: { texto: string; hecho: boolean } | null;
}> = ({ cliente, segunda }) => {
  const vineta = (hecho: boolean, texto: string) => (
    <li className={`flex items-center gap-1.5 whitespace-nowrap ${hecho ? 'text-tinta' : 'text-piedra'}`}>
      {hecho ? (
        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-bosque text-white shrink-0">
          <Check size={11} strokeWidth={3} aria-hidden="true" />
        </span>
      ) : (
        <Circle size={16} className="shrink-0 text-piedra/60" aria-hidden="true" />
      )}
      <span className={hecho ? 'font-medium' : ''}>{texto}</span>
      <span className="sr-only">{hecho ? ': sí' : ': todavía no'}</span>
    </li>
  );
  return (
    <ul className="flex flex-col gap-1 text-[13px] leading-tight">
      {vineta(cliente, 'Firmado por el cliente')}
      {segunda && vineta(segunda.hecho, segunda.texto)}
    </ul>
  );
};
