// Interpreta preguntas en lenguaje natural ("tutelas contra Mallamas en 2024")
// y las convierte en filtros sobre el catálogo EPSI. No usa IA: reglas simples.

export interface Providencia {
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
  agregado?: string | null;
  decision?: string; // p. ej. "CONFIRMA NIEGA TUTELA"
  resuelve?: string; // inicio de la parte resolutiva
  normas?: string[]; // leyes y normas citadas
  origen?: string; // sección de donde sale el fragmento (antecedentes, consideraciones, resolutivo)
}

export interface Interpretacion {
  categorias: string[]; // categorías del catálogo detectadas
  sala?: string;
  tipo?: "tutela" | "casacion" | "desacato" | "auto" | "segunda" | "primera";
  desde?: string; // AAAA
  hasta?: string; // AAAA
  numerador?: string;
  palabras: string[]; // palabras libres restantes
  soloNuevas: boolean;
  indigena: boolean; // ¿la pregunta es sobre lo indígena/EPSI?
}

export const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// [patrón sobre texto normalizado, nombre exacto de la categoría en el catálogo]
const ENTIDADES: [RegExp, string][] = [
  [/\bdusakawi\b/, "Dusakawi"],
  [/\banas\s*wayuu\b|\bwayuu\b/, "Anas Wayuu"],
  [/\bmallamas\b/, "Mallamas"],
  [/\bpijaos?\b/, "Pijaos Salud"],
  [/\baic\b|asociacion indigena del cauca/, "AIC (Asociación Indígena del Cauca)"],
  [/\bmanexka\b/, "Manexka"],
  [/\bips\s*-?\s*i\b|\bipsi\b|ips indigenas?/, "IPS indígena"],
  [/\bsispi\b|salud propia|ley 691|decreto 1848|salud indigena/, "Salud indígena / SISPI"],
  [/medicina tradicional|medicos? tradicional|enfoque diferencial|etnic/, "Relacionadas: medicina tradicional y enfoque étnico"],
  [/\bepsi\b|\beps\s*-?\s*i\b|eps indigenas?|entidad(es)? promotoras? de salud indigenas?/, "EPSI / EPS indígena"],
];

const SALAS: [RegExp, string][] = [
  [/\bcivil(es)?\b/, "CIVIL"],
  [/\blaboral(es)?\b/, "LABORAL"],
  [/\bpenal(es)?\b/, "PENAL"],
  [/\bplena\b/, "PLENA"],
];

const VACIAS = new Set(
  (
    "que de la el los las lo un una unos unas sobre del al en por con para y o a ha han hay dicho dice " +
    "corte suprema jurisprudencia providencia providencias sentencia sentencias fallo fallos decision decisiones " +
    "busca buscar busco buscame muestrame mostrar muestra quiero ver dame todas todos todo mas cual cuales como " +
    "donde cuando sala salas caso casos tema temas acerca relacionadas relacionados respecto entre desde hasta ano anos " +
    "recientes reciente nuevas nuevos nueva nuevo ultimas ultimos ultima ultimo hoy semana mes " +
    "eps salud entidad entidades indigena indigenas contra tutela tutelas accion acciones me se su sus es son esta este"
  ).split(" "),
);

export function interpretar(texto: string): Interpretacion {
  let t = norm(texto);
  const r: Interpretacion = { categorias: [], palabras: [], soloNuevas: false, indigena: false };

  const num = t.match(/\b([a-z]{2,5}\d{1,6}-\d{4})\b/);
  if (num) {
    r.numerador = num[1].toUpperCase();
    t = t.replace(num[0], " ");
  }

  for (const [re, cat] of ENTIDADES) if (re.test(t)) r.categorias.push(cat);
  // "EPSI / EPS indígena" es genérica: si ya se nombró una entidad concreta, sobra.
  if (r.categorias.length > 1) r.categorias = r.categorias.filter((c) => c !== "EPSI / EPS indígena");
  r.indigena =
    r.categorias.length > 0 || /indigen|resguardo|cabildo|comunidad(es)? etnic|epsi/.test(t);

  for (const [re, sala] of SALAS) if (re.test(t)) r.sala = sala;

  if (/desacato/.test(t)) r.tipo = "desacato";
  else if (/casacion/.test(t)) r.tipo = "casacion";
  else if (/impugnacion|segunda instancia/.test(t)) r.tipo = "segunda";
  else if (/primera instancia/.test(t)) r.tipo = "primera";
  else if (/tutela/.test(t)) r.tipo = "tutela";
  else if (/\bautos?\b/.test(t)) r.tipo = "auto";

  const anios = [...t.matchAll(/\b(19[89]\d|20[0-4]\d)\b/g)].map((m) => m[1]);
  if (anios.length >= 2) {
    const [a, b] = [anios[0], anios[1]].sort();
    r.desde = a;
    r.hasta = b;
  } else if (anios.length === 1) {
    if (/desde|a partir|despues/.test(t)) r.desde = anios[0];
    else if (/hasta|antes/.test(t)) r.hasta = anios[0];
    else r.desde = r.hasta = anios[0];
  }

  // "Nueva EPS" es el nombre de una EPS, no una petición de novedades.
  if (/\b(nuev[oa]s?|novedad(es)?|reciente(s)?|ultim[oa]s?)\b/.test(t.replace(/nueva eps/g, ""))) r.soloNuevas = true;
  if (/nueva eps/.test(t)) r.palabras.push("nueva eps");

  r.palabras = t
    .replace(/[^a-z0-9ñ\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !VACIAS.has(w) && !/^\d{4}$/.test(w))
    .filter((w) => !ENTIDADES.some(([re]) => re.test(w)) && !SALAS.some(([re]) => re.test(w)))
    .filter((w) => !/^(desacato|casacion|impugnacion|instancia|primera|segunda|autos?|epsi|wayuu|anas)$/.test(w))
    .concat(r.palabras);

  return r;
}

const raiz = (w: string) => (w.length > 5 ? w.slice(0, -2) : w);

export function buscarEnCatalogo(P: Providencia[], i: Interpretacion): Providencia[] {
  if (i.numerador) return P.filter((p) => p.numerador.toUpperCase() === i.numerador);

  const res: { p: Providencia; s: number }[] = [];
  for (const p of P) {
    if (i.categorias.length && !i.categorias.some((c) => p.categorias?.includes(c))) continue;
    if (i.sala && p.sala !== i.sala) continue;
    const anio = p.fecha.slice(0, 4);
    if (i.desde && anio < i.desde) continue;
    if (i.hasta && anio > i.hasta) continue;
    const clase = norm(p.clase ?? p.clase_actuacion ?? "");
    const tipo = norm(p.tipo);
    if (i.tipo === "tutela" && !tipo.includes("tutela") && !clase.includes("tutela")) continue;
    if (i.tipo === "casacion" && !clase.includes("casacion")) continue;
    if (i.tipo === "desacato" && !clase.includes("desacato")) continue;
    if (i.tipo === "segunda" && !clase.includes("segunda")) continue;
    if (i.tipo === "primera" && !clase.includes("primera")) continue;
    if (i.tipo === "auto" && !tipo.startsWith("auto")) continue;

    let s = 0;
    if (i.palabras.length) {
      const h = norm(
        [p.numerador, p.ponente, p.tema, p.fragmento, p.clase ?? "", p.cui ?? "", ...(p.terminos ?? []), ...(p.categorias ?? [])].join(" "),
      );
      const hits = i.palabras.filter((w) => h.includes(raiz(w))).length;
      // Con filtros fuertes (entidad, sala, año) las palabras solo ordenan; sin ellos, filtran.
      const hayFiltros = i.categorias.length || i.sala || i.desde || i.hasta || i.tipo;
      if (!hayFiltros && hits < Math.ceil(i.palabras.length / 2)) continue;
      s = hits;
    }
    res.push({ p, s });
  }
  res.sort((a, b) => b.s - a.s || b.p.fecha.localeCompare(a.p.fecha));
  return res.map((x) => x.p);
}

export function describir(i: Interpretacion): string {
  const partes: string[] = [];
  if (i.numerador) return i.numerador;
  if (i.categorias.length) partes.push(i.categorias.map((c) => c.replace(/ \(.*\)$/, "").replace(/^Relacionadas: /, "")).join(", "));
  const tipos = { tutela: "tutelas", casacion: "casación", desacato: "desacatos", auto: "autos", segunda: "segunda instancia", primera: "primera instancia" };
  if (i.tipo) partes.push(tipos[i.tipo]);
  if (i.sala) partes.push(`Sala ${i.sala.charAt(0)}${i.sala.slice(1).toLowerCase()}`);
  if (i.desde && i.desde === i.hasta) partes.push(i.desde);
  else if (i.desde && i.hasta) partes.push(`${i.desde}–${i.hasta}`);
  else if (i.desde) partes.push(`desde ${i.desde}`);
  else if (i.hasta) partes.push(`hasta ${i.hasta}`);
  if (i.palabras.length) partes.push(`“${i.palabras.join(" ")}”`);
  return partes.join(" · ");
}

// Texto que se envía al buscador en vivo de la Corte: la pregunta sin años ni relleno.
export function consultaEnVivo(texto: string, i: Interpretacion): string {
  if (i.numerador) return i.numerador;
  return texto
    .replace(/\b(19[89]\d|20[0-4]\d)\b/g, " ")
    .replace(/\b(desde|hasta|entre|en el|del año|de|sala (civil|laboral|penal|plena))\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
