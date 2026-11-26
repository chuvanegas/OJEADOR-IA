import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { buscar, textoProvidencia } from "./ojeador";

const CHARS_POR_LECTURA = 40_000;

const BuscarInput = z.object({
  consulta: z.string().max(500),
  especialidad: z.array(z.enum(["CIVIL", "LABORAL", "PENAL", "PLENA"])).optional(),
  tipo_providencia: z
    .array(
      z.enum(["SENTENCIA TUTELA", "AUTO", "SENTENCIA", "OTROS", "AUTO TUTELA", "TUTELA", "CONCEPTO"]),
    )
    .optional(),
  clase_actuacion: z.array(z.string().max(120)).optional(),
  ponente: z.array(z.string().max(120)).optional(),
  fecha_inicio: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  fecha_fin: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  numerador: z.string().max(60).optional(),
  radicado_cui: z.string().max(60).optional(),
  orden: z.enum(["relevancia", "recientes", "antiguas"]).optional(),
  limite: z.number().int().min(1).max(25).optional(),
  pagina: z.number().int().min(1).max(200).optional(),
});

const LeerInput = z.object({
  ubicacion: z
    .string()
    .min(5)
    .max(400)
    .refine((s) => !s.includes("..") && !/^[a-z]+:\/\//i.test(s), "ubicación inválida"),
  desde_caracter: z.number().int().min(0).optional(),
});

export const tools: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: "buscar_providencias",
    description:
      "Busca providencias (sentencias, autos, tutelas) de la Corte Suprema de Justicia de Colombia en OJEADOR. " +
      "La búsqueda es semántica e híbrida: escriba la consulta en lenguaje natural o con términos jurídicos " +
      "(p. ej. 'EPS indígena traslado de afiliados', 'Dusakawi EPSI', 'enfoque diferencial salud comunidades indígenas'). " +
      "Devuelve por cada resultado: numerador (identificador como STC19206-2026), fecha, sala, tipo, ponente, tema, " +
      "un fragmento relevante y 'ubicacion' (para leer el texto completo con leer_providencia). " +
      "Use varias búsquedas con sinónimos y nombres de entidades cuando la primera no baste.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        consulta: { type: "string", description: "Texto a buscar. Puede ser vacío si se busca solo por filtros." },
        especialidad: {
          type: "array",
          items: { type: "string", enum: ["CIVIL", "LABORAL", "PENAL", "PLENA"] },
          description: "Sala(s) de la Corte.",
        },
        tipo_providencia: {
          type: "array",
          items: {
            type: "string",
            enum: ["SENTENCIA TUTELA", "AUTO", "SENTENCIA", "OTROS", "AUTO TUTELA", "TUTELA", "CONCEPTO"],
          },
        },
        clase_actuacion: {
          type: "array",
          items: { type: "string" },
          description:
            "Ej.: 'ACCIÓN DE TUTELA - PRIMERA INSTANCIA', 'ACCIÓN DE TUTELA - SEGUNDA INSTANCIA', 'RECURSO DE CASACIÓN', 'INCIDENTE DE DESACATO', 'CONFLICTO'.",
        },
        ponente: {
          type: "array",
          items: { type: "string" },
          description: "Nombre exacto en mayúsculas con prefijo, ej. 'DR JUAN CARLOS SOSA LONDOÑO'.",
        },
        fecha_inicio: { type: "string", description: "AAAA-MM-DD" },
        fecha_fin: { type: "string", description: "AAAA-MM-DD" },
        numerador: { type: "string", description: "Identificador exacto, ej. 'STC19206-2026' o 'SL3230-2024'." },
        radicado_cui: { type: "string", description: "Radicado/CUI de 23 dígitos, sin guiones." },
        orden: { type: "string", enum: ["relevancia", "recientes", "antiguas"] },
        limite: { type: "integer", description: "Resultados por página (1-25, por defecto 10)." },
        pagina: { type: "integer", description: "Página de resultados (desde 1)." },
      },
      required: ["consulta"],
    },
  },
  {
    name: "leer_providencia",
    description:
      "Descarga y devuelve el texto completo de una providencia a partir de su 'ubicacion' (obtenida de buscar_providencias). " +
      `Devuelve hasta ${CHARS_POR_LECTURA} caracteres; si la providencia es más larga, llame de nuevo con desde_caracter ` +
      "para leer el resto. Léala antes de afirmar qué decidió la Corte o cuál fue su regla (ratio decidendi).",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        ubicacion: { type: "string", description: "Campo 'ubicacion' tal cual vino en la búsqueda." },
        desde_caracter: { type: "integer", description: "Posición desde la cual continuar leyendo (por defecto 0)." },
      },
      required: ["ubicacion"],
    },
  },
];

export async function ejecutarHerramienta(nombre: string, entrada: unknown): Promise<string> {
  switch (nombre) {
    case "buscar_providencias": {
      const i = BuscarInput.parse(entrada);
      const r = await buscar({
        consulta: i.consulta,
        especialidad: i.especialidad,
        tipoProvidencia: i.tipo_providencia,
        claseActuacion: i.clase_actuacion,
        ponente: i.ponente,
        fechaInicio: i.fecha_inicio,
        fechaFin: i.fecha_fin,
        numerador: i.numerador,
        cui: i.radicado_cui,
        orden: i.orden,
        limite: i.limite,
        pagina: i.pagina,
      });
      return JSON.stringify(r);
    }
    case "leer_providencia": {
      const i = LeerInput.parse(entrada);
      const texto = await textoProvidencia(i.ubicacion);
      const desde = Math.min(i.desde_caracter ?? 0, texto.length);
      const parte = texto.slice(desde, desde + CHARS_POR_LECTURA);
      const hasta = desde + parte.length;
      return JSON.stringify({
        longitud_total: texto.length,
        desde_caracter: desde,
        hasta_caracter: hasta,
        quedan_caracteres: texto.length - hasta,
        texto: parte,
      });
    }
    default:
      throw new Error(`Herramienta desconocida: ${nombre}`);
  }
}
