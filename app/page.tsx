"use client";

import { useEffect, useMemo, useState } from "react";

const BACKEND = "https://buscadorjurisprudenciabackend.cortesuprema.gov.co";
const POR_VISTA = 30;

interface Providencia {
  id?: string;
  numerador: string;
  fecha: string;
  sala: string;
  tipo: string;
  clase?: string;
  clase_actuacion?: string;
  ponente: string;
  tema: string;
  cui?: string;
  radicado_cui?: string;
  ubicacion: string;
  fragmento: string;
  categorias?: string[];
  terminos?: string[];
}

interface Catalogo {
  actualizado: string;
  total: number;
  providencias: Providencia[];
}

const PRESETS_EPS = [
  "tutela contra EPS negación de medicamentos",
  "EPS negación de tratamiento o cirugía",
  "EPS liquidación o intervención continuidad del servicio",
  "traslado de EPS libre elección",
  "incapacidades pagadas por EPS",
  "desacato EPS orden de tutela",
  "EPS transporte y viáticos paciente",
  "Nueva EPS",
];

const pdf = (ubicacion: string) => `${BACKEND}/document/descargar?path=${encodeURIComponent(ubicacion)}`;
const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Tarjeta({ p }: { p: Providencia }) {
  const clase = p.clase ?? p.clase_actuacion ?? "";
  return (
    <article className="tarjeta">
      <div className="tarjeta-cab">
        <a className="numerador" href={pdf(p.ubicacion)} target="_blank" rel="noopener noreferrer">
          {p.numerador} ↗
        </a>
        <span className="fecha">{p.fecha}</span>
      </div>
      <div className="meta">
        {[p.sala, p.tipo, clase].filter(Boolean).join(" · ")}
        {p.ponente && <> · Ponente: {p.ponente.replace(/^DRA? /, "")}</>}
      </div>
      {p.tema && <div className="tema">{p.tema.split(">>").join(" › ")}</div>}
      {p.fragmento && <p className="fragmento">{p.fragmento}</p>}
      {!!p.categorias?.length && (
        <div className="chips">
          {p.categorias.map((c) => (
            <span key={c} className="chip">
              {c}
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

function descargarCsv(filas: Providencia[]) {
  const cols = ["numerador", "fecha", "sala", "tipo", "clase", "ponente", "tema", "categorias", "pdf"];
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lineas = filas.map((p) =>
    [p.numerador, p.fecha, p.sala, p.tipo, p.clase ?? "", p.ponente, p.tema, (p.categorias ?? []).join("; "), pdf(p.ubicacion)]
      .map(esc)
      .join(","),
  );
  const blob = new Blob(["﻿" + [cols.join(","), ...lineas].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "providencias-epsi.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

function CatalogoEpsi() {
  const [cat, setCat] = useState<Catalogo | null>(null);
  const [error, setError] = useState("");
  const [texto, setTexto] = useState("");
  const [categoria, setCategoria] = useState("");
  const [sala, setSala] = useState("");
  const [tipo, setTipo] = useState("");
  const [anio, setAnio] = useState("");
  const [orden, setOrden] = useState<"recientes" | "antiguas">("recientes");
  const [visibles, setVisibles] = useState(POR_VISTA);

  useEffect(() => {
    fetch("/epsi.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setCat)
      .catch((e) => setError(String(e)));
  }, []);

  const opciones = useMemo(() => {
    const P = cat?.providencias ?? [];
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort();
    return {
      categorias: uniq(P.flatMap((p) => p.categorias ?? [])),
      salas: uniq(P.map((p) => p.sala)),
      tipos: uniq(P.map((p) => p.tipo)),
      anios: uniq(P.map((p) => p.fecha.slice(0, 4))).reverse(),
    };
  }, [cat]);

  const filtradas = useMemo(() => {
    const q = norm(texto.trim());
    const r = (cat?.providencias ?? []).filter(
      (p) =>
        (!categoria || p.categorias?.includes(categoria)) &&
        (!sala || p.sala === sala) &&
        (!tipo || p.tipo === tipo) &&
        (!anio || p.fecha.startsWith(anio)) &&
        (!q ||
          norm([p.numerador, p.ponente, p.tema, p.fragmento, p.clase ?? "", p.cui ?? "", ...(p.terminos ?? [])].join(" ")).includes(q)),
    );
    return orden === "antiguas" ? [...r].reverse() : r;
  }, [cat, texto, categoria, sala, tipo, anio, orden]);

  useEffect(() => setVisibles(POR_VISTA), [texto, categoria, sala, tipo, anio, orden]);

  if (error) return <p className="error">No se pudo cargar el catálogo: {error}</p>;
  if (!cat) return <p className="muted">Cargando catálogo…</p>;

  return (
    <section>
      <p className="muted">
        {cat.total} providencias de la Corte Suprema que mencionan EPSI, EPS indígenas, sus entidades (Dusakawi, Anas
        Wayuu, Mallamas, Pijaos Salud, AIC, Manexka) o la salud indígena. Actualizado el{" "}
        {new Date(cat.actualizado).toLocaleDateString("es-CO", { dateStyle: "long" })}.
      </p>
      <div className="filtros">
        <input
          type="search"
          placeholder="Filtrar por palabra, numerador, ponente, radicado…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {opciones.categorias.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={sala} onChange={(e) => setSala(e.target.value)} aria-label="Sala">
          <option value="">Todas las salas</option>
          {opciones.salas.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
          <option value="">Todos los tipos</option>
          {opciones.tipos.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={anio} onChange={(e) => setAnio(e.target.value)} aria-label="Año">
          <option value="">Todos los años</option>
          {opciones.anios.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={orden} onChange={(e) => setOrden(e.target.value as "recientes" | "antiguas")} aria-label="Orden">
          <option value="recientes">Más recientes</option>
          <option value="antiguas">Más antiguas</option>
        </select>
      </div>
      <div className="barra">
        <strong>{filtradas.length} resultados</strong>
        <button className="secundario" onClick={() => descargarCsv(filtradas)} disabled={!filtradas.length}>
          Descargar CSV
        </button>
      </div>
      <div className="lista">
        {filtradas.slice(0, visibles).map((p) => (
          <Tarjeta key={p.id ?? p.numerador} p={p} />
        ))}
      </div>
      {visibles < filtradas.length && (
        <button className="mas" onClick={() => setVisibles((v) => v + POR_VISTA)}>
          Ver más ({filtradas.length - visibles} restantes)
        </button>
      )}
    </section>
  );
}

interface ResultadoVivo {
  total: number;
  total_es_estimado: boolean;
  resultados: Providencia[];
}

function BusquedaVivo() {
  const [q, setQ] = useState("");
  const [sala, setSala] = useState("");
  const [orden, setOrden] = useState("relevancia");
  const [exactas, setExactas] = useState(false);
  const [res, setRes] = useState<ResultadoVivo | null>(null);
  const [pagina, setPagina] = useState(1);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");

  async function buscar(consulta: string, pag = 1) {
    if (!consulta.trim()) return;
    setCargando(true);
    setError("");
    try {
      const u = new URLSearchParams({ q: consulta, sala, orden, pagina: String(pag), exactas: exactas ? "1" : "0" });
      const r = await fetch(`/api/buscar?${u}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? `HTTP ${r.status}`);
      setRes((prev) => (pag > 1 && prev ? { ...d, resultados: [...prev.resultados, ...d.resultados] } : d));
      setPagina(pag);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }

  return (
    <section>
      <p className="muted">
        Búsqueda en vivo en todo OJEADOR (más de 21.000 providencias sobre EPS). Use los atajos o escriba su consulta.
      </p>
      <div className="chips atajos">
        {PRESETS_EPS.map((s) => (
          <button
            key={s}
            className="chip boton"
            onClick={() => {
              setQ(s);
              buscar(s);
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <form
        className="filtros"
        onSubmit={(e) => {
          e.preventDefault();
          buscar(q);
        }}
      >
        <input type="search" placeholder="Ej.: EPS negación de pañales adulto mayor" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={sala} onChange={(e) => setSala(e.target.value)} aria-label="Sala">
          <option value="">Todas las salas</option>
          <option>CIVIL</option>
          <option>LABORAL</option>
          <option>PENAL</option>
          <option>PLENA</option>
        </select>
        <select value={orden} onChange={(e) => setOrden(e.target.value)} aria-label="Orden">
          <option value="relevancia">Más relevantes</option>
          <option value="recientes">Más recientes</option>
          <option value="antiguas">Más antiguas</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={exactas} onChange={(e) => setExactas(e.target.checked)} /> Solo frase exacta
        </label>
        <button type="submit" disabled={cargando || !q.trim()}>
          {cargando ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
      {res && (
        <>
          <div className="barra">
            <strong>
              {res.total_es_estimado ? "Más de " : ""}
              {res.total.toLocaleString("es-CO")} resultados
            </strong>
          </div>
          <div className="lista">
            {res.resultados.map((p, i) => (
              <Tarjeta key={`${p.numerador}-${i}`} p={p} />
            ))}
          </div>
          {res.resultados.length < res.total && (
            <button className="mas" disabled={cargando} onClick={() => buscar(q, pagina + 1)}>
              {cargando ? "Cargando…" : "Ver más resultados"}
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default function Pagina() {
  const [pestana, setPestana] = useState<"epsi" | "eps">("epsi");
  return (
    <div className="app">
      <header>
        <h1>OJEADOR · EPS y EPSI</h1>
        <span>Jurisprudencia de la Corte Suprema de Justicia</span>
      </header>
      <nav className="pestanas" role="tablist">
        <button role="tab" aria-selected={pestana === "epsi"} onClick={() => setPestana("epsi")}>
          EPSI e indígenas
        </button>
        <button role="tab" aria-selected={pestana === "eps"} onClick={() => setPestana("eps")}>
          Todas las EPS (en vivo)
        </button>
      </nav>
      <main>{pestana === "epsi" ? <CatalogoEpsi /> : <BusquedaVivo />}</main>
      <footer className="pie">
        Datos de{" "}
        <a href="https://ojeador.cortesuprema.gov.co/" target="_blank" rel="noopener noreferrer">
          OJEADOR
        </a>{" "}
        (Corte Suprema de Justicia). Herramienta de apoyo, no oficial: verifique la providencia completa y la vigencia de
        las normas antes de citarla.
      </footer>
    </div>
  );
}
