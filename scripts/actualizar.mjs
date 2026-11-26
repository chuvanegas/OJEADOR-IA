// Recolecta de OJEADOR (Corte Suprema de Justicia) todas las providencias que
// mencionan EPSI / EPS indígenas / salud indígena, y las guarda en public/epsi.json.
// Sin dependencias ni API keys. Uso: node scripts/actualizar.mjs
import { readFile, writeFile } from "node:fs/promises";

const BACKEND = "https://buscadorjurisprudenciabackend.cortesuprema.gov.co";
const SALIDA = new URL("../public/epsi.json", import.meta.url);
const POR_PAGINA = 50;
const MAX_PAGINAS = 40;

// Cada término se busca como coincidencia exacta en el texto de las providencias.
// Excluidos a propósito por traer ruido: "EPS-I", "IPSI", "IPS-I", "AIC EPS"
// (el buscador los interpreta como "EPS"/"IPS" + letra suelta) y "salud propia".
export const TERMINOS = {
  "EPSI / EPS indígena": [
    "EPSI", "EPS indígena", "EPS indígenas", "EPS-S indígena",
    "entidad promotora de salud indígena", "entidades promotoras de salud indígenas",
  ],
  "Dusakawi": ["Dusakawi"],
  "Anas Wayuu": ["Anas Wayuu", "Anaswayuu"],
  "Mallamas": ["Mallamas"],
  "Pijaos Salud": ["Pijaos Salud"],
  "AIC (Asociación Indígena del Cauca)": ["Asociación Indígena del Cauca"],
  "Manexka": ["Manexka"],
  "IPS indígena": ["IPS indígena", "IPS indígenas"],
  "Salud indígena / SISPI": [
    "salud indígena", "SISPI", "Sistema Indígena de Salud Propio", "Decreto 1848 de 2017", "Ley 691 de 2001",
    "afiliados indígenas", "población indígena afiliada", "usuarios indígenas", "adecuación sociocultural",
  ],
  "Relacionadas: medicina tradicional y enfoque étnico": [
    "medicina tradicional", "médico tradicional", "enfoque diferencial étnico",
  ],
};

const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function pedir(url, intentos = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(90_000) });
      if (res.ok) return await res.json();
      if (i >= intentos || (res.status < 500 && res.status !== 429)) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      if (i >= intentos) throw e;
    }
    await espera(2000 * i);
  }
}

async function buscarExacto(termino) {
  const docs = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const u = new URL(`${BACKEND}/search/`);
    u.searchParams.set("query_text", termino);
    u.searchParams.set("solo_exactas", "true");
    u.searchParams.set("include_facets", "false");
    u.searchParams.set("orden", "recientes");
    u.searchParams.set("limit", String(POR_PAGINA));
    u.searchParams.set("page", String(pagina));
    const d = await pedir(u);
    const lote = Array.isArray(d.docs) ? d.docs : [];
    docs.push(...lote);
    const total = Number(d.numFound ?? 0);
    if (lote.length === 0 || docs.length >= total) break;
    await espera(400);
  }
  return docs;
}

// Parte resolutiva sin el preámbulo ("En mérito de lo expuesto… RESUELVE:").
function resolutivo(v) {
  const s = str(v).replace(/\s+/g, " ").trim();
  const m = s.match(/RESUELVE\s*:?\s*(.*)$/i);
  return (m && m[1].replace(/^[.…]+$/, "").trim()) || "";
}

function normas(v) {
  return [...new Set(str(v).split(";").map((x) => x.trim()).filter(Boolean))].slice(0, 12);
}

function resumir(d) {
  const ubicacion = str(d.Ubicacion);
  const frag = (str(d.semantic_snippet) || str(d.texto_preview)).replace(/\s+/g, " ").trim().slice(0, 1400);
  return {
    id: str(d.id) || str(d.Hash),
    numerador: str(d.Numerador) || str(d.Nombre),
    fecha: str(d.FechaConsolidacionFirma),
    sala: str(d.Sala) || str(d.Especialidad),
    tipo: str(d.TipoDeProvidencia),
    clase: str(d.ClaseActuacion),
    ponente: str(d.Ponente).replace(/^DRA? /, ""),
    tema: str(d.TemaTexto),
    cui: str(d.CUI),
    ubicacion,
    fragmento: frag,
    decision: str(d.Decisiones).trim(),
    resuelve: resolutivo(d.resolutivo_preview),
    normas: normas(d.Leyesynormas),
    origen: str(d.semantic_snippet_source),
    categorias: [],
    terminos: [],
  };
}

async function main() {
  let previo = { providencias: [] };
  try { previo = JSON.parse(await readFile(SALIDA, "utf8")); } catch { /* primera vez */ }
  const porId = new Map();
  const conteos = {};

  for (const [categoria, terminos] of Object.entries(TERMINOS)) {
    for (const t of terminos) {
      const docs = await buscarExacto(t);
      conteos[t] = docs.length;
      console.log(`${String(docs.length).padStart(5)}  ${t}`);
      for (const d of docs) {
        const r = resumir(d);
        if (!r.id || !r.ubicacion) continue;
        const ya = porId.get(r.id) ?? r;
        if (!ya.categorias.includes(categoria)) ya.categorias.push(categoria);
        if (!ya.terminos.includes(t)) ya.terminos.push(t);
        porId.set(r.id, ya);
      }
      await espera(400);
    }
  }

  const providencias = [...porId.values()].sort((a, b) => b.fecha.localeCompare(a.fecha) || a.numerador.localeCompare(b.numerador));

  // Si OJEADOR falla o devuelve casi nada, no sobrescribir un catálogo bueno.
  if (providencias.length < previo.providencias.length * 0.8) {
    throw new Error(`Solo se obtuvieron ${providencias.length} providencias (antes ${previo.providencias.length}); no se actualiza.`);
  }

  // "agregado": fecha en que la providencia entró al catálogo. Las de la carga
  // inicial quedan en null; las que llegan en actualizaciones posteriores se
  // marcan con la fecha de hoy (la página las muestra como "Nueva").
  const previas = new Map(previo.providencias.map((p) => [p.id, p]));
  const hoy = new Date().toISOString().slice(0, 10);
  let nuevas = 0;
  for (const p of providencias) {
    const ant = previas.get(p.id);
    if (ant) p.agregado = ant.agregado ?? null;
    else {
      p.agregado = previo.providencias.length ? hoy : null;
      nuevas++;
    }
  }
  const salida = {
    actualizado: new Date().toISOString(),
    fuente: "https://ojeador.cortesuprema.gov.co/",
    total: providencias.length,
    conteos_por_termino: conteos,
    providencias,
  };
  await writeFile(SALIDA, JSON.stringify(salida, null, 1) + "\n");
  console.log(`\nTotal únicas: ${providencias.length} (nuevas: ${nuevas})`);
}

main().catch((e) => { console.error(e); process.exit(1); });
