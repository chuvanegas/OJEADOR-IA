# OJEADOR · EPS y EPSI

Página web para consultar rápido la jurisprudencia de la **Corte Suprema de Justicia de Colombia** sobre **EPS** y **EPSI (EPS indígenas)**. Usa los datos públicos del buscador oficial [OJEADOR](https://ojeador.cortesuprema.gov.co/).

**No necesita API keys ni pagos.**

## Qué tiene

1. **EPSI e indígenas (catálogo):** todas las providencias que mencionan EPSI, EPS indígenas, sus entidades (Dusakawi, Anas Wayuu, Mallamas, Pijaos Salud, Asociación Indígena del Cauca, Manexka), las IPS indígenas, el SISPI o la salud indígena. Se pueden filtrar por palabra, categoría, sala, tipo y año, abrir el PDF y descargar los resultados en CSV.
2. **Todas las EPS (en vivo):** búsqueda directa en OJEADOR (más de 21.000 providencias sobre EPS), con atajos para los temas más consultados.

## Siempre actualizado

La tarea `.github/workflows/actualizar-epsi.yml` corre **cada lunes** en GitHub Actions, que es gratis. Busca providencias nuevas en OJEADOR y, si encuentra alguna, actualiza `public/epsi.json`. Vercel vuelve a publicar la página automáticamente.

Para actualizar a mano: en GitHub ve a **Actions → Actualizar catálogo EPSI → Run workflow**.

El chat entiende preguntas como "tutelas contra Mallamas en 2024": detecta entidad, sala, tipo y año (`lib/consulta.ts`), sin IA ni API keys.

Los términos que se buscan están en `scripts/actualizar.mjs` (`TERMINOS`). Para agregar una entidad o un término nuevo, añádelo allí.

## Publicar en Vercel (una sola vez)

1. Entra a <https://vercel.com/new> e inicia sesión con tu cuenta de GitHub.
2. Importa el repositorio **OJEADOR-IA** desde tu cuenta de GitHub.
3. Pulsa **Deploy**. No hay que configurar variables.

Desde entonces, cada cambio en el repositorio (incluidas las actualizaciones semanales) se publica solo.

## Desarrollo local

```bash
npm install
npm run dev          # http://localhost:3000
npm run actualizar   # vuelve a descargar el catálogo EPSI
```

## Aviso

Herramienta de apoyo a la investigación, no oficial. Verifica siempre la providencia completa y la vigencia de las normas antes de citarla.
