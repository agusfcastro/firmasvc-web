import React, { useCallback, useEffect, useState } from 'react';
import { FileSignature, PenLine, ShieldCheck, Type, X } from 'lucide-react';
import { Button } from '../../Button';
import { Aviso, Campo, Etiqueta, claseInput } from '../ui';
import { Opciones } from '../campos';
import { Ventana } from '../ventana';
import { avisar } from '../avisar';
import { llamarSobres } from './api';
import { Lienzo, nombreComoImagen } from '../../firma/Lienzo';

/**
 * «Para firmar» en el inicio del titular: los envíos donde figura como
 * firmante, para firmarlos sin salir del portal y sin el código por mail.
 * La sesión iniciada con su mail es lo que prueba quién firma. Cada contrato
 * se abre (queda registrado), se firma uno por uno con la firma y el mismo
 * consentimiento que por el enlace, y lleva su hash y su constancia
 * (api/firma/firmar.ts, desdeElPortal). Nunca se firma nada sin abrirlo.
 */

interface PendienteFirma {
  firmante_id: string;
  titulo: string;
  emisor: string;
  vence_en: string;
  creado_en: string;
  paginas: number;
  pedir_documento: boolean;
  nombre: string;
  otros: { nombre: string; estado: string }[];
}

interface Abierto {
  pdf: string;
  sha256: string;
  consentimiento: string;
  pedir_documento: boolean;
}

const RUTA = '/api/firma/firmar';

const diasPara = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);

export const ParaFirmar: React.FC<{ nombre: string }> = ({ nombre }) => {
  const [lista, setLista] = useState<PendienteFirma[] | null>(null);
  const [elegido, setElegido] = useState<PendienteFirma | null>(null);

  const cargar = useCallback(async () => {
    const r = await llamarSobres<{ pendientes: PendienteFirma[] }>({ accion: 'portal_pendientes' }, RUTA);
    setLista(r.ok ? r.datos.pendientes : []);
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!lista?.length) return null;

  return (
    <section className="p-tarjeta">
      <div className="p-tarjeta-cabeza">
        <h2>Para firmar</h2>
        <span className="min-w-[22px] h-[22px] px-1.5 grid place-items-center rounded-pastilla bg-tinta text-marfil text-[12px] font-bold tabular-nums">{lista.length}</span>
      </div>
      <ul className="divide-y divide-separador">
        {lista.map((p) => {
          const dias = diasPara(p.vence_en);
          return (
            <li key={p.firmante_id} className="px-5 desk:px-6 py-4 flex flex-wrap items-center gap-x-4 gap-y-3">
              <span className="w-10 h-10 rounded-[12px] grid place-items-center bg-niebla text-tinta shrink-0">
                <FileSignature size={20} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="flex-1 min-w-[220px]">
                <p className="font-medium text-[15px] leading-snug">{p.titulo}</p>
                <p className="text-[13px] text-piedra">
                  {p.emisor} · {p.paginas} {p.paginas === 1 ? 'hoja' : 'hojas'}
                  {p.otros.length > 0 && ` · también firma ${p.otros.map((o) => o.nombre).join(', ')}`}
                </p>
              </div>
              <Etiqueta tono={dias <= 3 ? 'alerta' : 'aviso'}>{dias <= 0 ? 'Vence hoy' : dias === 1 ? 'Vence mañana' : `Vence en ${dias} días`}</Etiqueta>
              <Button size="sm" onClick={() => setElegido(p)}>
                <PenLine size={15} aria-hidden="true" /> Revisar y firmar
              </Button>
            </li>
          );
        })}
      </ul>
      {elegido && (
        <VentanaFirma
          pendiente={elegido}
          nombre={nombre}
          alCerrar={() => setElegido(null)}
          alFirmar={() => {
            avisar(`Firmaste ${elegido.titulo}.`);
            setLista((l) => (l ?? []).filter((x) => x.firmante_id !== elegido.firmante_id));
            setElegido(null);
            void cargar();
          }}
        />
      )}
    </section>
  );
};

/** La firma de la sesión: después del primer contrato se ofrece la misma, sin volver a dibujarla. */
let firmaGuardada: { imagen: string; tipo: 'dibujada' | 'escrita' } | null = null;

const VentanaFirma: React.FC<{ pendiente: PendienteFirma; nombre: string; alCerrar: () => void; alFirmar: () => void }> = ({ pendiente, nombre, alCerrar, alFirmar }) => {
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const [modo, setModo] = useState<'misma' | 'escrita' | 'dibujada'>(firmaGuardada ? 'misma' : 'escrita');
  const [dibujo, setDibujo] = useState<string | null>(null);
  const [escrito, setEscrito] = useState(nombre);
  const [documento, setDocumento] = useState('');
  const [acepto, setAcepto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Abrir el documento queda registrado en el envío, igual que por el enlace.
  useEffect(() => {
    let vivo = true;
    void llamarSobres<Abierto>({ accion: 'portal_ver', firmante_id: pendiente.firmante_id }, RUTA).then((r) => {
      if (!vivo) return;
      if (r.ok) setAbierto(r.datos);
      else setError(r.error);
    });
    return () => {
      vivo = false;
    };
  }, [pendiente.firmante_id]);

  const imagen = modo === 'misma' ? firmaGuardada?.imagen ?? null : modo === 'dibujada' ? dibujo : nombreComoImagen(escrito);
  const tipo = modo === 'misma' ? firmaGuardada?.tipo ?? 'escrita' : modo;
  const faltaDocumento = Boolean(abierto?.pedir_documento) && documento.replace(/\D/g, '').length < 6;

  async function firmar() {
    if (!abierto || !imagen) return;
    setOcupado(true);
    setError(null);
    const r = await llamarSobres(
      { accion: 'portal_firmar', firmante_id: pendiente.firmante_id, sha256: abierto.sha256, imagen, tipo, documento: documento || undefined, acepto: true },
      RUTA,
    );
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    firmaGuardada = { imagen, tipo };
    alFirmar();
  }

  return (
    <Ventana etiquetadaPor="titulo-para-firmar" alCerrar={alCerrar} bloqueada={ocupado} tamano="lg" className="max-h-[94vh] overflow-y-auto flex flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="titulo-para-firmar" className="text-[20px] font-semibold">
            {pendiente.titulo}
          </h2>
          <p className="text-[13.5px] text-piedra leading-[1.45]">
            Lo manda {pendiente.emisor}. Firmás con tu sesión del portal, sin código por mail. Queda registrado igual que por el enlace y el PDF final sale con su constancia.
          </p>
        </div>
        <button type="button" onClick={alCerrar} disabled={ocupado} aria-label="Cerrar" className="w-9 h-9 -mr-2 -mt-1 grid place-items-center rounded-control hover:bg-marfil-oscuro shrink-0">
          <X size={18} />
        </button>
      </div>

      {abierto ? (
        <>
          <iframe title={`Vista del documento ${pendiente.titulo}`} src={abierto.pdf} className="w-full h-[48vh] min-h-[320px] border border-borde-suave bg-white" />
          <p className="text-[12px] text-piedra break-all">
            Huella del documento (SHA-256): <span className="font-mono">{abierto.sha256}</span>
          </p>

          <Opciones
            etiqueta="Cómo firmar"
            className="self-start"
            valor={modo}
            alCambiar={setModo}
            opciones={[
              ...(firmaGuardada ? [{ valor: 'misma' as const, texto: <><ShieldCheck size={15} aria-hidden="true" /> La misma de recién</> }] : []),
              { valor: 'escrita' as const, texto: <><Type size={15} aria-hidden="true" /> Escribir</> },
              { valor: 'dibujada' as const, texto: <><PenLine size={15} aria-hidden="true" /> Dibujar</> },
            ]}
          />
          {modo === 'misma' && firmaGuardada && (
            <div className="bg-white border border-tinta/22 h-24 flex items-center justify-center overflow-hidden">
              <img src={firmaGuardada.imagen} alt="Tu firma" className="max-h-20" />
            </div>
          )}
          {modo === 'dibujada' && <Lienzo alCambiar={setDibujo} />}
          {modo === 'escrita' && (
            <div className="flex flex-col gap-3">
              <Campo etiqueta="Tu nombre completo">
                <input value={escrito} onChange={(e) => setEscrito(e.target.value.slice(0, 80))} className={claseInput} autoComplete="name" />
              </Campo>
              <div className="bg-white border border-tinta/22 h-24 flex items-center px-6 overflow-hidden">
                <span className="text-[40px] leading-none truncate" style={{ fontFamily: '"Snell Roundhand", "Segoe Script", "Brush Script MT", "Apple Chancery", Georgia, serif', fontStyle: 'italic' }}>
                  {escrito || ' '}
                </span>
              </div>
            </div>
          )}

          {abierto.pedir_documento && (
            <Campo etiqueta="Tu número de documento">
              <input value={documento} onChange={(e) => setDocumento(e.target.value.slice(0, 40))} className={claseInput} inputMode="numeric" />
            </Campo>
          )}

          <label className="flex items-start gap-3 text-[13.5px] leading-[1.5] cursor-pointer">
            <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} className="mt-1 w-4 h-4 accent-bosque shrink-0" />
            {abierto.consentimiento}
          </label>
        </>
      ) : (
        !error && <p className="eyebrow text-piedra">Abriendo el documento</p>
      )}

      {error && <Aviso tipo="error">{error}</Aviso>}

      {abierto && (
        <Button type="button" fullWidth disabled={ocupado || !acepto || !imagen || faltaDocumento} onClick={() => void firmar()}>
          <ShieldCheck size={17} /> {ocupado ? 'Firmando' : 'Leí y firmo'}
        </Button>
      )}
    </Ventana>
  );
};
