# OJEADOR IA · EPS y EPSI

Chat para consultar rápidamente la jurisprudencia de la **Corte Suprema de Justicia de Colombia** sobre **EPS** y **EPSI (EPS indígenas)**.

El chat usa Claude, que consulta **en tiempo real** el buscador oficial [OJEADOR](https://ojeador.cortesuprema.gov.co/). Busca providencias, lee el PDF completo y responde citando el numerador (p. ej. `STC19206-2026`) con enlace al documento. No hay base de datos propia, así que los resultados están siempre actualizados.

## Cómo funciona

| Pieza | Qué hace |
|---|---|
| `lib/ojeador.ts` | Cliente del API público de OJEADOR: búsqueda (semántica + filtros) y descarga/extracción del texto del PDF |
| `lib/tools.ts` | Las dos herramientas que usa Claude: `buscar_providencias` y `leer_providencia` |
| `lib/prompt.ts` | Instrucciones del asistente (enfoque en EPS/EPSI, citar siempre, no inventar) |
| `app/api/chat/route.ts` | Ciclo de Claude con herramientas, con la respuesta transmitida en streaming al navegador |
| `app/page.tsx` | Interfaz del chat |

Filtros disponibles para el modelo: sala (CIVIL, LABORAL, PENAL, PLENA), tipo de providencia, clase de actuación, ponente, rango de fechas, numerador y radicado (CUI).

## Desplegar en Vercel

1. Crea una API key en <https://console.anthropic.com> (Settings → API Keys) y carga saldo.
2. Entra a <https://vercel.com/new>, inicia sesión con GitHub e **importa** el repositorio `chuvanegas/OJEADOR-IA`.
3. Antes de pulsar **Deploy**, agrega en *Environment Variables*:
   - `ANTHROPIC_API_KEY`: tu key (obligatoria)
   - `APP_PASSWORD`: una contraseña (**muy recomendada**; sin ella cualquiera con el enlace gasta tu saldo)
4. Pulsa **Deploy**. Cada `git push` a `main` vuelve a desplegar automáticamente.

Opcionales: `CLAUDE_MODEL` (por defecto `claude-opus-5-5`) y `CLAUDE_EFFORT` (`low` para respuestas más rápidas y baratas, `medium` por defecto, `high` para análisis más profundos).

> Las respuestas que leen varias providencias pueden tardar 1 a 3 minutos. La ruta del chat permite hasta 300 s (`maxDuration`), lo cual funciona en el plan Hobby de Vercel con Fluid Compute (activado por defecto).

## Desarrollo local

```bash
npm install
cp .env.example .env.local   # y pon tu ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
```

## Aviso

Herramienta de apoyo a la investigación. No es un producto oficial de la Corte Suprema de Justicia. Verifica siempre la providencia completa y la vigencia de las normas antes de citarla.
