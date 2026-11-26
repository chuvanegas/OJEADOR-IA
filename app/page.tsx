"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buscarEnCatalogo,
  consultaEnVivo,
  describir,
  interpretar,
  type Interpretacion,
  type Providencia,
} from "@/lib/consulta";

const BACKEND = "https://buscadorjurisprudenciabackend.cortesuprema.gov.co";
const DIAS_NUEVA = 30;

interface Catalogo {
  actualizado: string;
  total: number;
  providencias: Providencia[];
}

interface BloqueVivo {
  estado: "cargando" | "ok" | "error";
  total?: number;
  estimado?: boolean;
  resultados?: Providencia[];
  error?: string;
  pagina?: number;
}

interface Mensaje {
  id: number;
  de: "yo" | "bot";
  texto: string;
  interp?: Interpretacion;
  catalogo?: Providencia[];
  vivo?: BloqueVivo;
  consultaVivo?: string;
}

const SUGERENCIAS = [
  "Tutelas contra Mallamas en 2024",
  "Novedades de Dusakawi",
  "Traslado de afiliados indígenas",
  "Anas Wayuu en la Sala Laboral",
  "EPSI desde 2022",
  "Nueva EPS negación de medicamentos",
];

const pdf = (ubicacion: string) => `${BACKEND}/document/descargar?path=${encodeURIComponent(ubicacion)}`;

const fechaCorta = (f: string) =>
  f ? new Date(`${f}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "";

const capital = (s: string) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : "");

const esNueva = (p: Providencia) =>
  !!p.agregado && Date.now() - new Date(`${p.agregado}T12:00:00`).getTime() < DIAS_NUEVA * 864e5;

// Sección de la providencia de donde viene el fragmento que entrega OJEADOR.
const ORIGEN: Record<string, string> = {
  antecedentes: "Antecedentes (hechos del caso)",
  consideraciones: "Consideraciones de la Corte",
  resolutivo: "Parte resolutiva",
  texto_providencia: "Fragmento de la providencia",
};

const nombreCorto = (c: string) => {
  const s = c.replace(/ \(.*\)$/, "").replace(/^Relacionadas: /, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function descargarCsv(filas: Providencia[], nombre: string) {
  const esc = (v: string) => `"${(v ?? "").replace(/"/g, '""')}"`;
  const cab = ["numerador", "fecha", "sala", "tipo", "clase", "ponente", "tema", "categorias", "pdf"];
  const lineas = filas.map((p) =>
    [p.numerador, p.fecha, p.sala, p.tipo, p.clase ?? p.clase_actuacion ?? "", p.ponente, p.tema, (p.categorias ?? []).join("; "), pdf(p.ubicacion)]
      .map(esc)
      .join(","),
  );
  const blob = new Blob(["﻿" + [cab.join(","), ...lineas].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Tarjeta({ p }: { p: Providencia }) {
  const [abierta, setAbierta] = useState(false);
  const clase = capital(p.clase ?? p.clase_actuacion ?? "");
  return (
    <article className="prov">
      <div className="prov-cab">
        <a className="prov-num" href={pdf(p.ubicacion)} target="_blank" rel="noopener noreferrer" title="Abrir el PDF oficial">
          {p.numerador}
        </a>
        {esNueva(p) && <span className="sello-nueva">Nueva</span>}
        <time className="prov-fecha" dateTime={p.fecha}>
          {fechaCorta(p.fecha)}
        </time>
      </div>
      <p className="prov-meta">
        <span className={`sala sala-${p.sala.toLowerCase()}`}>{capital(p.sala)}</span>
        <span>{clase || capital(p.tipo)}</span>
        {p.ponente && <span className="prov-ponente">{p.ponente.replace(/^DRA? /, "")}</span>}
      </p>
      {p.fragmento && !abierta && (
        <blockquote className="prov-cita" onClick={() => setAbierta(true)}>
          {p.fragmento}
        </blockquote>
      )}
      {abierta && (
        <dl className="ficha" id={`ficha-${p.id ?? p.numerador}`}>
          {p.decision && (
            <div>
              <dt>Decisión</dt>
              <dd>{capital(p.decision)}</dd>
            </div>
          )}
          {p.tema && (
            <div>
              <dt>Tema</dt>
              <dd>{p.tema.split(">>").map((t) => capital(t.trim())).join(" › ")}</dd>
            </div>
          )}
          {p.fragmento && (
            <div>
              <dt>{ORIGEN[p.origen ?? ""] ?? "Fragmento"}</dt>
              <dd className="serif">{p.fragmento}</dd>
            </div>
          )}
          {(p.resuelve ?? "").replace(/[.…\s]+$/, "").length > 40 && p.origen !== "resolutivo" && (
            <div>
              <dt>Lo que resolvió la Corte</dt>
              <dd className="serif">{p.resuelve}</dd>
            </div>
          )}
          {!!p.normas?.length && (
            <div>
              <dt>Normas citadas</dt>
              <dd>
                <ul>
                  {p.normas.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
          {(p.cui || p.radicado_cui) && (
            <div>
              <dt>Radicado</dt>
              <dd>{p.cui || p.radicado_cui}</dd>
            </div>
          )}
        </dl>
      )}
      <div className="prov-pie">
        <button
          type="button"
          className="prov-ver"
          aria-expanded={abierta}
          aria-controls={`ficha-${p.id ?? p.numerador}`}
          onClick={() => setAbierta(!abierta)}
        >
          {abierta ? "Ocultar resumen" : "Ver resumen"}
        </button>
        {(p.categorias ?? []).map((c) => (
          <span key={c} className="etiqueta">
            {nombreCorto(c)}
          </span>
        ))}
        <a className="prov-pdf" href={pdf(p.ubicacion)} target="_blank" rel="noopener noreferrer">
          Abrir PDF
        </a>
      </div>
    </article>
  );
}

function Lista({ items, paso = 6 }: { items: Providencia[]; paso?: number }) {
  const [n, setN] = useState(paso);
  return (
    <>
      <div className="lista">
        {items.slice(0, n).map((p, i) => (
          <Tarjeta key={`${p.id ?? p.numerador}-${i}`} p={p} />
        ))}
      </div>
      {n < items.length && (
        <button className="btn-texto" onClick={() => setN(n + 12)}>
          Mostrar {Math.min(12, items.length - n)} más de {items.length}
        </button>
      )}
    </>
  );
}

function RespuestaBot({ m, onVivo, onMasVivo }: { m: Mensaje; onVivo: () => void; onMasVivo: () => void }) {
  const cat = m.catalogo ?? [];
  const v = m.vivo;
  return (
    <div className="bot">
      <p className="bot-texto">{m.texto}</p>
      {m.interp && describir(m.interp) && <p className="bot-filtros">Entendí: {describir(m.interp)}</p>}

      {cat.length > 0 && (
        <section className="bloque">
          <div className="bloque-cab">
            <h3>
              Catálogo EPSI <span className="cuenta">{cat.length}</span>
            </h3>
            <button className="btn-texto" onClick={() => descargarCsv(cat, "providencias-epsi.csv")}>
              Descargar CSV
            </button>
          </div>
          <Lista items={cat} />
        </section>
      )}

      {!v && m.consultaVivo && (
        <button className="btn-borde" onClick={onVivo}>
          Buscar también en toda la Corte
        </button>
      )}

      {v && (
        <section className="bloque">
          <div className="bloque-cab">
            <h3>
              Toda la Corte, en vivo{" "}
              {v.estado === "ok" && (
                <span className="cuenta">
                  {v.estimado ? "+" : ""}
                  {(v.total ?? 0).toLocaleString("es-CO")}
                </span>
              )}
            </h3>
          </div>
          {v.estado === "cargando" && !v.resultados?.length && <p className="cargando">Consultando OJEADOR…</p>}
          {v.estado === "error" && (
            <p className="error">
              {v.error} <button className="btn-texto" onClick={onVivo}>Reintentar</button>
            </p>
          )}
          {!!v.resultados?.length && <Lista items={v.resultados} paso={8} />}
          {v.estado !== "error" && !!v.resultados?.length && v.resultados.length < (v.total ?? 0) && (
            <button className="btn-texto" disabled={v.estado === "cargando"} onClick={onMasVivo}>
              {v.estado === "cargando" ? "Cargando…" : "Traer 20 más de la Corte"}
            </button>
          )}
          {v.estado === "ok" && !v.resultados?.length && <p className="cargando">La Corte no devolvió resultados para esta consulta.</p>}
        </section>
      )}
    </div>
  );
}

export default function Pagina() {
  const [cat, setCat] = useState<Catalogo | null>(null);
  const [errorCat, setErrorCat] = useState("");
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [entrada, setEntrada] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const finRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(1);

  useEffect(() => {
    fetch("/epsi.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setCat)
      .catch((e) => setErrorCat(String(e)));
  }, []);

  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      const enCampo = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if ((e.key === "/" && !enCampo) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", atajo);
    return () => window.removeEventListener("keydown", atajo);
  }, []);

  const novedades = useMemo(() => {
    const P = cat?.providencias ?? [];
    return [...P]
      .sort((a, b) => (b.agregado ?? "").localeCompare(a.agregado ?? "") || b.fecha.localeCompare(a.fecha))
      .slice(0, 10);
  }, [cat]);

  const entidades = useMemo(() => {
    const c = new Map<string, number>();
    for (const p of cat?.providencias ?? []) for (const k of p.categorias ?? []) c.set(k, (c.get(k) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [cat]);

  const nuevasMes = useMemo(() => (cat?.providencias ?? []).filter(esNueva).length, [cat]);

  const actualizarBot = useCallback((id: number, f: (m: Mensaje) => Mensaje) => {
    setMensajes((prev) => prev.map((m) => (m.id === id ? f(m) : m)));
  }, []);

  const pedirVivo = useCallback(
    async (id: number, q: string, i: Interpretacion, pagina = 1) => {
      actualizarBot(id, (m) => ({ ...m, vivo: { ...(m.vivo ?? {}), estado: "cargando" } as BloqueVivo }));
      try {
        const u = new URLSearchParams({ q, pagina: String(pagina), orden: i.soloNuevas ? "recientes" : "relevancia" });
        if (i.sala) u.set("sala", i.sala);
        if (i.desde) u.set("desde", `${i.desde}-01-01`);
        if (i.hasta) u.set("hasta", `${i.hasta}-12-31`);
        const r = await fetch(`/api/buscar?${u}`);
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? `Error ${r.status}`);
        actualizarBot(id, (m) => ({
          ...m,
          vivo: {
            estado: "ok",
            total: d.total,
            estimado: d.total_es_estimado,
            pagina,
            resultados: pagina > 1 ? [...(m.vivo?.resultados ?? []), ...d.resultados] : d.resultados,
          },
        }));
      } catch (e) {
        actualizarBot(id, (m) => ({
          ...m,
          vivo: {
            ...(m.vivo ?? {}),
            estado: "error",
            error: `No se pudo consultar la Corte (${e instanceof Error ? e.message : String(e)}).`,
          },
        }));
      }
    },
    [actualizarBot],
  );

  function preguntar(texto: string) {
    const t = texto.trim();
    if (!t) return;
    setEntrada("");
    const i = interpretar(t);
    const enCat = cat ? buscarEnCatalogo(cat.providencias, i) : [];
    if (i.soloNuevas && enCat.length) enCat.sort((a, b) => (b.agregado ?? "").localeCompare(a.agregado ?? "") || b.fecha.localeCompare(a.fecha));
    const q = consultaEnVivo(t, i);
    const autoVivo = !i.indigena || enCat.length === 0;

    let respuesta: string;
    if (i.numerador && enCat.length) respuesta = `Esta es la providencia ${i.numerador}.`;
    else if (enCat.length) respuesta = `Encontré ${enCat.length} ${enCat.length === 1 ? "providencia" : "providencias"} en el catálogo EPSI, de la más reciente a la más antigua.`;
    else if (i.indigena) respuesta = "No encontré esto en el catálogo EPSI. Lo busco en toda la Corte.";
    else respuesta = "Busco esto en toda la Corte Suprema.";

    const idYo = idRef.current++;
    const idBot = idRef.current++;
    setMensajes((prev) => [
      ...prev,
      { id: idYo, de: "yo", texto: t },
      { id: idBot, de: "bot", texto: respuesta, interp: i, catalogo: enCat, consultaVivo: q },
    ]);
    if (autoVivo) pedirVivo(idBot, q, i);
    requestAnimationFrame(() => document.getElementById(`m-${idYo}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <div className="pagina">
      <header className="barra">
        <div className="marca">
          <span className="marca-sello" aria-hidden="true" />
          <div>
            <h1>Ojeador EPSI</h1>
            <p>Jurisprudencia de la Corte Suprema sobre EPS y EPS indígenas</p>
          </div>
        </div>
        {cat && (
          <p className="barra-estado">
            {cat.total} providencias en el catálogo
            <br />
            Revisado el {new Date(cat.actualizado).toLocaleDateString("es-CO", { day: "numeric", month: "long" })}
          </p>
        )}
      </header>

      <section className="novedades" aria-labelledby="t-nov">
        <div className="seccion-cab">
          <h2 id="t-nov">Lo más reciente</h2>
          <p>{nuevasMes > 0 ? `${nuevasMes} nuevas este mes` : "Se actualiza cada lunes"}</p>
        </div>
        {errorCat && <p className="error">No se pudo cargar el catálogo: {errorCat}</p>}
        {!cat && !errorCat && <p className="cargando">Cargando…</p>}
        <div className="carril">
          {novedades.map((p) => (
            <button key={p.id ?? p.numerador} className="nov" onClick={() => preguntar(p.numerador)}>
              <span className="nov-num">{p.numerador}</span>
              <span className="nov-fecha">{fechaCorta(p.fecha)}</span>
              <span className="nov-ent">{nombreCorto(p.categorias?.[0] ?? "")}</span>
              <span className={`sala sala-${p.sala.toLowerCase()}`}>{capital(p.sala)}</span>
              {esNueva(p) && <span className="sello-nueva">Nueva</span>}
            </button>
          ))}
        </div>
      </section>

      <section className="entidades" aria-labelledby="t-ent">
        <h2 id="t-ent">Por entidad o tema</h2>
        <div className="entidades-lista">
          {entidades.map(([c, n]) => (
            <button key={c} className="ent" onClick={() => preguntar(`Providencias sobre ${nombreCorto(c)}`)}>
              <span>{nombreCorto(c)}</span>
              <span className="ent-n">{n}</span>
            </button>
          ))}
        </div>
      </section>

      <main className="hilo" aria-live="polite">
        {mensajes.length === 0 && (
          <div className="vacio">
            <h2>Pregunte como le hablaría a un colega</h2>
            <p>
              Escriba una entidad, un tema, un año o un número de providencia. Busco primero en el catálogo EPSI y, si
              hace falta, en toda la Corte.
            </p>
          </div>
        )}
        {mensajes.map((m) =>
          m.de === "yo" ? (
            <div key={m.id} id={`m-${m.id}`} className="yo">
              {m.texto}
            </div>
          ) : (
            <RespuestaBot
              key={m.id}
              m={m}
              onVivo={() => m.interp && pedirVivo(m.id, m.consultaVivo ?? "", m.interp)}
              onMasVivo={() => m.interp && pedirVivo(m.id, m.consultaVivo ?? "", m.interp, (m.vivo?.pagina ?? 1) + 1)}
            />
          ),
        )}
        <div ref={finRef} />
      </main>

      <div className="redactor">
        {mensajes.length === 0 && (
          <div className="sugerencias">
            {SUGERENCIAS.map((s) => (
              <button key={s} onClick={() => preguntar(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            preguntar(entrada);
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={entrada}
            placeholder="Ej.: Mallamas 2024"
            aria-label="Escriba su consulta"
            onChange={(e) => setEntrada(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                preguntar(entrada);
              }
            }}
          />
          <button type="submit" disabled={!entrada.trim()}>
            Buscar
          </button>
        </form>
        <p className="aviso">
          Datos de{" "}
          <a href="https://ojeador.cortesuprema.gov.co/" target="_blank" rel="noopener noreferrer">
            OJEADOR
          </a>
          , Corte Suprema de Justicia. Herramienta no oficial: verifique la providencia completa antes de citarla.
        </p>
      </div>
    </div>
  );
}
