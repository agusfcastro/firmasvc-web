import React, { useEffect, useState } from 'react';
import { ArrowRight, ClipboardList } from 'lucide-react';
import { Button } from '../../Button';
import { navegar } from '../navegacion';
import { estadoFicha, type ResumenFicha } from './ingresoDatos';
import { pideFicha, tituloArea } from './tipos';

/** Días que el plan aprobado queda a la vista en Inicio. */
const DIAS_PLAN = 45;

/**
 * Tarjeta fija de Inicio para el titular (migración 0084), solo en las empresas nuevas (pideFicha). Hasta que envía la ficha de ingreso lo
 * invita a completarla; mientras FIRMA la revisa lo dice; aprobada, muestra el orden de prioridades
 * y lleva al plan de los primeros 30 días.
 */
export const AvisoFicha: React.FC<{ orgId: string; creadoEn: string | null | undefined }> = ({ orgId, creadoEn }) => {
  const [f, setF] = useState<ResumenFicha | null | 'error' | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    void estadoFicha(orgId).then((x) => vivo && setF(x));
    return () => {
      vivo = false;
    };
  }, [orgId]);

  // Mientras carga, o si falla (por ejemplo, sin la migración), no se muestra nada.
  if (f === undefined || f === 'error') return null;
  const ficha = f;
  // Una empresa anterior al corte no la ve, salvo que haya empezado la ficha.
  if (!ficha && !pideFicha(creadoEn)) return null;
  if (ficha?.estado === 'aprobada' && ficha.revisada_en && Date.now() - Date.parse(ficha.revisada_en) > DIAS_PLAN * 86_400_000) return null;

  const { titulo, texto, boton } =
    !ficha || ficha.estado === 'borrador'
      ? ficha?.nota_firma
        ? { titulo: 'Tu ficha tiene un cambio pendiente', texto: ficha.nota_firma, boton: 'Corregir la ficha' }
        : {
            titulo: 'Contanos tu negocio',
            texto: 'Tu empresa, tus prioridades y tu equipo, en unos 10 minutos. Con eso armamos tu plan de los primeros 30 días e invitamos a tu gente al portal.',
            boton: ficha ? 'Seguir completando' : 'Empezar',
          }
      : ficha.estado === 'enviada'
        ? { titulo: 'Estamos revisando tu ficha', texto: 'En pocos días te dejamos acá tu plan de los primeros 30 días.', boton: 'Ver lo que enviaste' }
        : { titulo: 'Tu plan de los primeros 30 días', texto: `Arrancamos por ${ficha.prioridades.map(tituloArea).join(', ').replace(/, ([^,]*)$/, ' y $1')}.`, boton: 'Ver el plan' };

  const destacada = !ficha || ficha.estado === 'borrador';

  return (
    <section className={`p-tarjeta flex flex-col tab:flex-row tab:items-center gap-4 px-5 py-4 desk:px-6 desk:py-5 ${destacada ? 'ring-1 ring-tinta' : ''}`}>
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <span aria-hidden="true" className="w-9 h-9 shrink-0 grid place-items-center rounded-full bg-tinta text-marfil">
          <ClipboardList size={16} />
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="font-bold text-[15.5px] tracking-[-0.01em] leading-9">{titulo}</h2>
          <p className="text-[13.5px] text-piedra mt-0.5 leading-snug">{texto}</p>
        </div>
      </div>
      <Button variant={destacada ? 'primary' : 'ghost'} size="sm" onClick={() => navegar('/portal/ingreso')} className="self-start tab:self-center shrink-0">
        {boton} <ArrowRight size={15} aria-hidden="true" />
      </Button>
    </section>
  );
};
