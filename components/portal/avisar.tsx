import React from 'react';
import { createRoot } from 'react-dom/client';
import { Toast, toast } from '@heroui/react';

/**
 * Avisos flotantes con el Toast de HeroUI, para contar que algo salió bien sin mover la pantalla:
 *
 *   avisar('Documento eliminado.');
 *   avisar(`Acceso de ${email} desactivado.`, { deshacer: () => activar(email) });
 *
 * El texto dice qué pasó con el dato concreto («Contrato enviado a firma a Juan Pérez»), no «Listo».
 * Con `deshacer` el aviso suma el botón y dura más. Los errores no van acá: quedan en la pantalla,
 * al lado de lo que falló, con qué hacer (docs/AUDITORIA_CALIDAD.md, capa 1).
 * La región se monta sola la primera vez, fuera del árbol de la pantalla.
 */
export interface OpcionesAviso {
  detalle?: React.ReactNode;
  deshacer?: () => void;
  /** info para lo que no es un resultado (por ejemplo, «Copiado»). Por defecto, éxito. */
  tipo?: 'ok' | 'info';
}

function montar() {
  if (typeof document === 'undefined' || document.getElementById('firma-avisos')) return;
  const nodo = document.createElement('div');
  nodo.id = 'firma-avisos';
  nodo.className = 'portal';
  document.body.appendChild(nodo);
  createRoot(nodo).render(<Toast.Provider placement="bottom" maxVisibleToasts={3} />);
}

export function avisar(texto: string, { detalle, deshacer, tipo = 'ok' }: OpcionesAviso = {}): void {
  if (!texto) return;
  montar();
  const opciones = {
    description: detalle,
    timeout: deshacer ? 10000 : 5000,
    actionProps: deshacer
      ? {
          children: 'Deshacer',
          variant: 'tertiary' as const,
          onPress: () => {
            toast.close(id);
            deshacer();
          },
        }
      : undefined,
  };
  const id = tipo === 'info' ? toast.info(texto, opciones) : toast.success(texto, opciones);
}
