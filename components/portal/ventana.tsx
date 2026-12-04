import React from 'react';
import { Drawer, Modal } from '@heroui/react';

/**
 * Ventanas del portal con el Modal y el Drawer de HeroUI. Traen lo que una ventana hecha a mano
 * suele olvidar: el foco queda adentro mientras está abierta y vuelve a donde estaba al cerrar,
 * el fondo no se desplaza, Escape y tocar afuera cierran, y lector de pantalla la anuncia.
 * La ventana se muestra mientras el componente está montado; para cerrarla, el que la usa deja de
 * montarla en alCerrar. Con `bloqueada` (por ejemplo, mientras guarda) no se cierra.
 *
 *   <Ventana etiqueta="Firmar el recibo" alCerrar={cerrar}>…</Ventana>
 *   <Hoja etiqueta="Menú del portal" alCerrar={cerrar}>…</Hoja>   // sube desde abajo
 */
interface PropsVentana {
  alCerrar: () => void;
  /** Nombre para el lector de pantalla, si no hay un título con id en etiquetadaPor. */
  etiqueta?: string;
  etiquetadaPor?: string;
  bloqueada?: boolean;
  /** auto: abajo en el celular y al centro en la computadora. */
  posicion?: 'auto' | 'top' | 'center';
  tamano?: 'xs' | 'sm' | 'md' | 'lg' | 'cover' | 'full';
  className?: string;
  children: React.ReactNode;
}

export const Ventana: React.FC<PropsVentana> = ({ alCerrar, etiqueta, etiquetadaPor, bloqueada, posicion = 'auto', tamano = 'md', className = '', children }) => (
  <Modal.Backdrop isOpen onOpenChange={(v) => !v && !bloqueada && alCerrar()} isDismissable={!bloqueada} isKeyboardDismissDisabled={bloqueada} className="portal">
    <Modal.Container placement={posicion} size={tamano}>
      <Modal.Dialog aria-label={etiquetadaPor ? undefined : etiqueta} aria-labelledby={etiquetadaPor} className={className}>
        {children}
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>
);

export const Hoja: React.FC<Omit<PropsVentana, 'posicion' | 'tamano'> & { lado?: 'bottom' | 'left' | 'right' }> = ({ alCerrar, etiqueta, etiquetadaPor, bloqueada, lado = 'bottom', className = '', children }) => (
  <Drawer.Backdrop isOpen onOpenChange={(v) => !v && !bloqueada && alCerrar()} isDismissable={!bloqueada} isKeyboardDismissDisabled={bloqueada} className="portal">
    <Drawer.Content placement={lado}>
      <Drawer.Dialog aria-label={etiquetadaPor ? undefined : etiqueta} aria-labelledby={etiquetadaPor} className={className}>
        {children}
      </Drawer.Dialog>
    </Drawer.Content>
  </Drawer.Backdrop>
);
