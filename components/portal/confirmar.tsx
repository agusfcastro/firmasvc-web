import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertDialog } from '@heroui/react';
import { claseBotonHero } from '../Button';

/**
 * Confirmación con el AlertDialog de HeroUI, en lugar de window.confirm. Se usa igual:
 *
 *   if (!(await confirmar({ titulo: '¿Eliminar «Contrato»?', detalle: 'Deja de estar disponible.', accion: 'Eliminar' }))) return;
 *
 * Es para lo que no se puede volver atrás: el título dice qué se hace y el detalle qué se pierde.
 * Lo que se puede revertir no se confirma, se ofrece «Deshacer» (docs/AUDITORIA_CALIDAD.md, capa 1).
 * La ventana se monta sola la primera vez, fuera del árbol de la pantalla, así sirve en cualquier lado.
 */
export interface OpcionesConfirmar {
  titulo: string;
  detalle?: React.ReactNode;
  /** Texto del botón que confirma. Nombra la acción: «Eliminar», «Publicar», no «Aceptar». */
  accion: string;
  /** Por defecto la acción es destructiva y va en rojo. Con false, va en tinta (publicar, activar). */
  peligro?: boolean;
  cancelar?: string;
}

type Pedido = OpcionesConfirmar & { responder: (si: boolean) => void };

let mostrar: ((p: Pedido) => void) | null = null;
const enEspera: Pedido[] = [];

const Ventana: React.FC<{ nodo: Element }> = ({ nodo }) => {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [abierta, setAbierta] = useState(false);

  useEffect(() => {
    mostrar = (p) => {
      setPedido(p);
      setAbierta(true);
    };
    const pendiente = enEspera.shift();
    if (pendiente) mostrar(pendiente);
    return () => {
      mostrar = null;
    };
  }, []);

  function cerrar(si: boolean) {
    pedido?.responder(si);
    setAbierta(false);
  }

  const peligro = pedido?.peligro !== false;
  return (
    <AlertDialog.Backdrop isOpen={abierta} onOpenChange={(v) => !v && cerrar(false)} isDismissable isKeyboardDismissDisabled={false} UNSTABLE_portalContainer={nodo}>
      <AlertDialog.Container size="sm">
        <AlertDialog.Dialog>
          <AlertDialog.Header>
            <AlertDialog.Icon status={peligro ? 'danger' : 'default'} />
            <AlertDialog.Heading>{pedido?.titulo}</AlertDialog.Heading>
          </AlertDialog.Header>
          {pedido?.detalle && (
            <AlertDialog.Body>
              <p className="text-[14.5px] leading-relaxed text-piedra">{pedido.detalle}</p>
            </AlertDialog.Body>
          )}
          <AlertDialog.Footer>
            <button type="button" autoFocus={peligro} className={claseBotonHero('light')} onClick={() => cerrar(false)}>
              {pedido?.cancelar ?? 'Cancelar'}
            </button>
            <button type="button" autoFocus={!peligro} className={peligro ? 'button button--danger button--md' : claseBotonHero('primary')} onClick={() => cerrar(true)}>
              {pedido?.accion}
            </button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
};

function montar() {
  if (typeof document === 'undefined' || document.getElementById('firma-confirmar')) return;
  const nodo = document.createElement('div');
  nodo.id = 'firma-confirmar';
  nodo.className = 'portal';
  document.body.appendChild(nodo);
  createRoot(nodo).render(<Ventana nodo={nodo} />);
}

export function confirmar(opciones: OpcionesConfirmar): Promise<boolean> {
  return new Promise((resolver) => {
    const pedido: Pedido = { ...opciones, responder: resolver };
    if (mostrar) mostrar(pedido);
    else {
      enEspera.push(pedido);
      montar();
    }
  });
}

/** Si hay una confirmación en pantalla. Sirve para que un Escape propio de la pantalla no la atraviese. */
export const confirmacionAbierta = (): boolean => Boolean(document.querySelector('#firma-confirmar [role="alertdialog"]'));
