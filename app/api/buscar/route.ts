// Pasarela hacia el buscador de OJEADOR (el navegador no puede llamarlo directo por CORS).
// No usa ninguna API key.
import { buscar } from "@/lib/ojeador";

export const runtime = "nodejs";
export const maxDuration = 60;

const SALAS = new Set(["CIVIL", "LABORAL", "PENAL", "PLENA"]);
const ORDENES = new Set(["relevancia", "recientes", "antiguas"]);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const consulta = (p.get("q") ?? "").slice(0, 300);
  const sala = p.get("sala") ?? "";
  const orden = p.get("orden") ?? "relevancia";
  const desde = p.get("desde") ?? "";
  const hasta = p.get("hasta") ?? "";
  const pagina = Math.min(Math.max(Number(p.get("pagina")) || 1, 1), 200);

  if (!consulta.trim()) return Response.json({ error: "Escriba qué buscar" }, { status: 400 });

  try {
    const r = await buscar({
      consulta,
      especialidad: SALAS.has(sala) ? [sala] : undefined,
      orden: ORDENES.has(orden) ? (orden as "relevancia" | "recientes" | "antiguas") : "relevancia",
      fechaInicio: FECHA.test(desde) ? desde : undefined,
      fechaFin: FECHA.test(hasta) ? hasta : undefined,
      soloExactas: p.get("exactas") === "1",
      limite: 20,
      pagina,
    });
    return Response.json(r, { headers: { "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" } });
  } catch (e) {
    return Response.json(
      { error: `No se pudo consultar OJEADOR: ${e instanceof Error ? e.message : String(e)}` },
      { status: 502 },
    );
  }
}
