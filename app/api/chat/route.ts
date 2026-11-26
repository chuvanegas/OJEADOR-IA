import Anthropic from "@anthropic-ai/sdk";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { systemPrompt } from "@/lib/prompt";
import { ejecutarHerramienta, tools } from "@/lib/tools";

export const runtime = "nodejs";
export const maxDuration = 300;

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const EFFORT = (["low", "medium", "high"] as const).find((e) => e === process.env.CLAUDE_EFFORT) ?? "medium";
const MAX_ITERACIONES = 15;

const client = new Anthropic();

const Cuerpo = z.object({
  mensajes: z
    .array(z.object({ rol: z.enum(["user", "assistant"]), texto: z.string().max(60_000) }))
    .min(1)
    .max(60),
});

function passwordValida(req: Request): boolean {
  const esperada = process.env.APP_PASSWORD;
  if (!esperada) return true;
  const dada = req.headers.get("x-app-password") ?? "";
  const a = Buffer.from(dada);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Eventos que se envían al navegador, uno por línea (NDJSON).
type Evento =
  | { t: "texto"; v: string }
  | { t: "herramienta"; nombre: string; entrada: unknown }
  | { t: "aviso"; v: string }
  | { t: "error"; v: string }
  | { t: "fin" };

export async function POST(req: Request) {
  if (!passwordValida(req)) {
    return Response.json({ error: "Contraseña incorrecta" }, { status: 401 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "Falta configurar ANTHROPIC_API_KEY en el servidor" }, { status: 500 });
  }

  const parsed = Cuerpo.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  // El historial previo viaja como texto; las llamadas a herramientas de turnos
  // anteriores no se reenvían (sus resultados ya están resumidos en las respuestas).
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = parsed.data.mensajes.map((m) => ({
    role: m.rol,
    content: m.texto,
  }));

  const hoy = new Date().toISOString().slice(0, 10);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enviar = (e: Evento) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));

      try {
        let reintentosJson = 0;
        for (let i = 0; i < MAX_ITERACIONES; i++) {
          let final: Anthropic.Beta.Messages.BetaMessage;
          try {
            const s = client.beta.messages.stream(
              {
                model: MODEL,
                max_tokens: 32_000,
                betas: ["server-side-fallback-2026-07-01"],
                fallbacks: "default",
                output_config: { effort: EFFORT },
                cache_control: { type: "ephemeral" },
                system: systemPrompt(hoy),
                tools,
                messages,
              },
              { signal: req.signal },
            );
            s.on("text", (delta) => enviar({ t: "texto", v: delta }));
            final = await s.finalMessage();
          } catch (err) {
            // Un JSON de herramienta truncado/mal formado: reintentar la misma petición.
            if (err instanceof SyntaxError && reintentosJson < 2) {
              reintentosJson++;
              continue;
            }
            throw err;
          }

          if (final.stop_reason === "refusal") {
            enviar({ t: "aviso", v: "El modelo no pudo responder esta solicitud. Intente reformularla." });
            break;
          }
          if (final.stop_reason === "max_tokens") {
            enviar({ t: "aviso", v: "La respuesta se cortó por longitud. Pida que continúe." });
            break;
          }

          messages.push({ role: "assistant", content: final.content });

          if (final.stop_reason === "pause_turn") continue;
          if (final.stop_reason !== "tool_use") break;

          const llamadas = final.content.filter(
            (b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use",
          );
          const resultados = await Promise.all(
            llamadas.map(async (b): Promise<Anthropic.Beta.Messages.BetaToolResultBlockParam> => {
              enviar({ t: "herramienta", nombre: b.name, entrada: b.input });
              try {
                return { type: "tool_result", tool_use_id: b.id, content: await ejecutarHerramienta(b.name, b.input) };
              } catch (e) {
                const msg = e instanceof z.ZodError ? `Parámetros inválidos: ${e.message}` : String(e);
                return { type: "tool_result", tool_use_id: b.id, content: msg, is_error: true };
              }
            }),
          );
          messages.push({ role: "user", content: resultados });

          if (i === MAX_ITERACIONES - 1) {
            enviar({ t: "aviso", v: "Se alcanzó el límite de búsquedas para esta pregunta." });
          }
        }
      } catch (err) {
        if (err instanceof Anthropic.RateLimitError) {
          enviar({ t: "error", v: "Demasiadas solicitudes al modelo. Espere un momento e intente de nuevo." });
        } else if (err instanceof Anthropic.AuthenticationError) {
          enviar({ t: "error", v: "La API key de Anthropic no es válida." });
        } else if (err instanceof Anthropic.APIError) {
          enviar({ t: "error", v: `Error del modelo (${err.status ?? "red"}): ${err.message}` });
        } else if (!req.signal.aborted) {
          enviar({ t: "error", v: `Error: ${err instanceof Error ? err.message : String(err)}` });
        }
      } finally {
        enviar({ t: "fin" });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
