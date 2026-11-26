// Cliente del API público de OJEADOR (Corte Suprema de Justicia de Colombia).
// Solo lectura: búsqueda de providencias y descarga del texto completo.

import { extractText, getDocumentProxy } from "unpdf";

export const BACKEND = "https://buscadorjurisprudenciabackend.cortesuprema.gov.co";

const TIMEOUT_MS = 45_000;

export interface FiltrosBusqueda {
  consulta?: string;
  especialidad?: string[];
  tipoProvidencia?: string[];
  claseActuacion?: string[];
  ponente?: string[];
  fechaInicio?: string;
  fechaFin?: string;
  numerador?: string;
  cui?: string;
  orden?: "relevancia" | "recientes" | "antiguas";
  limite?: number;
  pagina?: number;
}

export interface ProvidenciaResumen {
  numerador: string;
  fecha: string;
  sala: string;
  tipo: string;
  clase_actuacion: string;
  ponente: string;
  tema: string;
  radicado_cui: string;
  ubicacion: string;
  url_pdf: string;
  fragmento: string;
}

export interface ResultadoBusqueda {
  total: number;
  total_es_estimado: boolean;
  pagina: number;
  resultados: ProvidenciaResumen[];
}

type DocCrudo = Record<string, unknown>;

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

export function urlPdf(ubicacion: string): string {
  const u = new URL(`${BACKEND}/document/descargar`);
  u.searchParams.set("path", ubicacion);
  return u.toString();
}

async function fetchConTimeout(url: string): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: "application/json, application/pdf" },
    });
  } finally {
    clearTimeout(t);
  }
}

function fragmento(d: DocCrudo): string {
  const s = str(d.semantic_snippet) || str(d.texto_preview);
  return s.replace(/\s+/g, " ").trim().slice(0, 700);
}

export async function buscar(f: FiltrosBusqueda): Promise<ResultadoBusqueda> {
  const u = new URL(`${BACKEND}/search/`);
  u.searchParams.set("query_text", f.consulta ?? "");
  u.searchParams.set("limit", String(Math.min(Math.max(f.limite ?? 10, 1), 25)));
  u.searchParams.set("page", String(Math.max(f.pagina ?? 1, 1)));
  u.searchParams.set("include_facets", "false");
  u.searchParams.set("orden", f.orden ?? "relevancia");
  const lista = (k: string, v?: string[]) => {
    if (v?.length) u.searchParams.set(k, v.join(","));
  };
  lista("especialidad", f.especialidad);
  lista("tipoProvidencia", f.tipoProvidencia);
  lista("claseActuacion", f.claseActuacion);
  lista("ponente", f.ponente);
  if (f.fechaInicio) u.searchParams.set("fechaInicio", f.fechaInicio);
  if (f.fechaFin) u.searchParams.set("fechaFin", f.fechaFin);
  if (f.numerador) u.searchParams.set("Numerador", f.numerador);
  if (f.cui) u.searchParams.set("cui", f.cui);

  const res = await fetchConTimeout(u.toString());
  if (!res.ok) throw new Error(`OJEADOR respondió HTTP ${res.status} en la búsqueda`);
  const data = (await res.json()) as Record<string, unknown>;
  const docs = (Array.isArray(data.docs) ? data.docs : []) as DocCrudo[];

  return {
    total: Number(data.numFound ?? data.total_documents ?? docs.length),
    total_es_estimado: str(data.is_total_estimated) === "true" || data.is_total_estimated === true,
    pagina: Number(data.page ?? f.pagina ?? 1),
    resultados: docs.map((d) => {
      const ubicacion = str(d.Ubicacion);
      return {
        numerador: str(d.Numerador) || str(d.Nombre),
        fecha: str(d.FechaConsolidacionFirma),
        sala: str(d.Sala) || str(d.Especialidad),
        tipo: str(d.TipoDeProvidencia),
        clase_actuacion: str(d.ClaseActuacion),
        ponente: str(d.Ponente),
        tema: str(d.TemaTexto),
        radicado_cui: str(d.CUI),
        ubicacion,
        url_pdf: ubicacion ? urlPdf(ubicacion) : "",
        fragmento: fragmento(d),
      };
    }),
  };
}

// Caché en memoria por instancia: evita descargar el mismo PDF varias veces
// mientras el modelo lee una providencia por partes.
const cacheTextos = new Map<string, string>();
const MAX_CACHE = 30;

export async function textoProvidencia(ubicacion: string): Promise<string> {
  const enCache = cacheTextos.get(ubicacion);
  if (enCache) return enCache;

  const res = await fetchConTimeout(urlPdf(ubicacion));
  if (!res.ok) throw new Error(`OJEADOR respondió HTTP ${res.status} al descargar la providencia`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const pdf = await getDocumentProxy(buf);
  const { text } = await extractText(pdf, { mergePages: true });
  const limpio = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

  if (cacheTextos.size >= MAX_CACHE) {
    const primera = cacheTextos.keys().next().value;
    if (primera !== undefined) cacheTextos.delete(primera);
  }
  cacheTextos.set(ubicacion, limpio);
  return limpio;
}
