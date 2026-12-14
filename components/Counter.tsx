import React, { useEffect, useState } from 'react';

// Anclaje: $2.131.345 al 2026-12-14 13:00 UTC (10:00 hs ARG). Suma lo que
// facturan La Biblia de los Productos Digitales y ATV (≈ 700.000 USD) al valor
// que mostraba el contador en ese momento ($1.431.345).
// A partir de ese instante crece a razón de 700.000 USD por mes.
// Para "resetear" el piso, actualizá ANCHOR_DATE_MS a la fecha actual y
// ANCHOR_VALUE al número que querés mostrar en ese momento.
const ANCHOR_DATE_MS = Date.UTC(2026, 11, 14, 13, 0); // mes 0-indexed: 11 = diciembre
const ANCHOR_VALUE = 2_131_345;
const USD_PER_MONTH = 700_000;

const SECONDS_PER_MONTH = 30 * 24 * 3_600;
const USD_PER_SECOND = USD_PER_MONTH / SECONDS_PER_MONTH; // ≈ 0.27

const formatter = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const RULE = '1px solid color-mix(in srgb, var(--color-tinta) 15%, transparent)';

function getValueNow(): number {
  const elapsedSeconds = Math.max(0, (Date.now() - ANCHOR_DATE_MS) / 1000);
  return ANCHOR_VALUE + elapsedSeconds * USD_PER_SECOND;
}

export const Counter: React.FC = () => {
  const [value, setValue] = useState<number>(() => getValueNow());

  useEffect(() => {
    const id = window.setInterval(() => setValue(getValueNow()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // La parte entera lleva la jerarquía; los centavos aparecen más chicos
  // para no sobrecargar la lectura pero sí comunicar "está vivo".
  const [whole, cents] = formatter.format(value).split(',');

  const cifra = (
    <>
      <span
        className="font-heading font-extrabold text-tinta leading-none tracking-[-0.04em] tabular-nums whitespace-nowrap"
        style={{ fontSize: 'clamp(34px, 5.5vw, 60px)' }}
        aria-label={`${formatter.format(value)} dólares asegurados para clientes`}
      >
        <span className="text-piedra text-[0.5em] font-bold mr-2 align-middle">USD</span>
        {whole}
        <span className="text-[0.55em] opacity-70">,{cents}</span>
      </span>
      <span className="eyebrow stat-label text-piedra">Dólares asegurados para clientes</span>
    </>
  );

  return (
    <div
      className="mt-6 w-full max-w-[720px] mx-auto flex flex-col items-center gap-3 pt-6 text-center"
      style={{ borderTop: RULE }}
    >
      {cifra}
    </div>
  );
};
