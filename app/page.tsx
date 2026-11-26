"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Mensaje {
  rol: "user" | "assistant";
  texto: string;
  actividad?: string[];
  avisos?: string[];
}

const SUGERENCIAS = [
  "¿Qué ha dicho la Corte sobre el traslado de afiliados indígenas de una EPSI a otra EPS?",
  "Tutelas recientes contra Dusakawi EPSI",
  "Enfoque diferencial en salud para comunidades indígenas: providencias clave",
  "¿Cuándo procede la tutela contra una EPS por negación de medicamentos?",
  "Jurisprudencia sobre liquidación o intervención de EPS y continuidad del servicio",
];

const CLAVE_PASS = "ojeador-ia-pass";

function describir(nombre: string, entrada: unknown): string {
  const e = (entrada ?? {}) as Record<string, unknown>;
  if (nombre === "buscar_providencias") {
    const q = String(e.consulta ?? e.numerador ?? "").trim();
    return `🔎 Buscando: ${q || "(por filtros)"}`;
  }
  if (nombre === "leer_providencia") {
    const u = String(e.ubicacion ?? "");
    const doc = u.split("/").pop()?.replace(/\.(docx?|pdf)$/i, "") ?? u;
    return `📄 Leyendo ${doc}`;
  }
  return `⚙️ ${nombre}`;
}

export default function Pagina() {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [entrada, setEntrada] = useState("");
  const [cargando, setCargando] = useState(false);
  const [pass, setPass] = useState<string | null>(null);
  const [pidePass, setPidePass] = useState(false);
  const [passInput, setPassInput] = useState("");
  const finRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      setPass(localStorage.getItem(CLAVE_PASS));
    } catch {
      /* almacenamiento no disponible */
    }
  }, []);

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensajes]);

  async function enviar(texto: string) {
    const t = texto.trim();
    if (!t || cargando) return;
    const historial: Mensaje[] = [...mensajes, { rol: "user", texto: t }];
    setMensajes([...historial, { rol: "assistant", texto: "", actividad: [], avisos: [] }]);
    setEntrada("");
    setCargando(true);

    const actualizar = (f: (m: Mensaje) => Mensaje) =>
      setMensajes((prev) => {
        const copia = [...prev];
        copia[copia.length - 1] = f(copia[copia.length - 1]);
        return copia;
      });

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(pass ? { "x-app-password": pass } : {}) },
        body: JSON.stringify({
          mensajes: historial.filter((m) => m.texto).map((m) => ({ rol: m.rol, texto: m.texto })),
        }),
        signal: ctrl.signal,
      });
      if (res.status === 401) {
        setMensajes(mensajes);
        setEntrada(t);
        setPidePass(true);
        return;
      }
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        actualizar((m) => ({ ...m, avisos: [...(m.avisos ?? []), `❌ ${err.error}`] }));
        return;
      }
      const lector = res.body.getReader();
      const dec = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        buffer += dec.decode(value, { stream: true });
        const lineas = buffer.split("\n");
        buffer = lineas.pop() ?? "";
        for (const l of lineas) {
          if (!l.trim()) continue;
          const ev = JSON.parse(l);
          if (ev.t === "texto") actualizar((m) => ({ ...m, texto: m.texto + ev.v }));
          else if (ev.t === "herramienta")
            actualizar((m) => ({ ...m, actividad: [...(m.actividad ?? []), describir(ev.nombre, ev.entrada)] }));
          else if (ev.t === "aviso") actualizar((m) => ({ ...m, avisos: [...(m.avisos ?? []), `⚠️ ${ev.v}`] }));
          else if (ev.t === "error") actualizar((m) => ({ ...m, avisos: [...(m.avisos ?? []), `❌ ${ev.v}`] }));
        }
      }
    } catch (e) {
      if (!ctrl.signal.aborted) {
        actualizar((m) => ({ ...m, avisos: [...(m.avisos ?? []), `❌ Error de conexión: ${String(e)}`] }));
      }
    } finally {
      setCargando(false);
      abortRef.current = null;
    }
  }

  function guardarPass() {
    try {
      localStorage.setItem(CLAVE_PASS, passInput);
    } catch {
      /* sin almacenamiento: se usa solo en esta pestaña */
    }
    setPass(passInput);
    setPidePass(false);
  }

  if (pidePass) {
    return (
      <div className="login">
        <h1>OJEADOR IA</h1>
        <p>Este chat está protegido. Ingrese la contraseña.</p>
        <input
          type="password"
          value={passInput}
          onChange={(e) => setPassInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && guardarPass()}
          autoFocus
        />
        <button onClick={guardarPass}>Entrar</button>
      </div>
    );
  }

  return (
    <div className="app">
      <header>
        <h1>OJEADOR IA</h1>
        <span>Jurisprudencia de la Corte Suprema sobre EPS y EPSI</span>
        {mensajes.length > 0 && (
          <button className="secundario" onClick={() => (abortRef.current?.abort(), setMensajes([]))}>
            Nueva consulta
          </button>
        )}
      </header>

      <main className="chat">
        {mensajes.length === 0 && (
          <div className="bienvenida">
            <h2>¿Qué necesita consultar?</h2>
            <p>
              Busco en tiempo real en OJEADOR, el buscador oficial de la Corte Suprema de Justicia, leo las
              providencias y le respondo citando el numerador y el enlace al PDF.
            </p>
            <div className="sugerencias">
              {SUGERENCIAS.map((s) => (
                <button key={s} onClick={() => enviar(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {mensajes.map((m, i) => (
          <div key={i} className={`msg ${m.rol}`}>
            {m.rol === "user" ? (
              m.texto
            ) : (
              <>
                {!!m.actividad?.length && (
                  <div className="actividad">
                    {m.actividad.map((a, j) => (
                      <div key={j}>{a}</div>
                    ))}
                  </div>
                )}
                {m.texto ? (
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{ a: (p) => <a {...p} target="_blank" rel="noopener noreferrer" /> }}
                  >
                    {m.texto}
                  </ReactMarkdown>
                ) : (
                  cargando && i === mensajes.length - 1 && <span className="actividad">Pensando…</span>
                )}
                {m.avisos?.map((a, j) => (
                  <div key={j} className={a.startsWith("❌") ? "error" : "aviso"}>
                    {a}
                  </div>
                ))}
              </>
            )}
          </div>
        ))}
        <div ref={finRef} />
      </main>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          enviar(entrada);
        }}
      >
        <textarea
          rows={2}
          value={entrada}
          placeholder="Ej.: tutelas contra Anas Wayuu EPSI por suspensión de tratamientos"
          onChange={(e) => setEntrada(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              enviar(entrada);
            }
          }}
        />
        <button type="submit" disabled={cargando || !entrada.trim()}>
          {cargando ? "…" : "Enviar"}
        </button>
      </form>
      <div className="pie">
        Herramienta de apoyo. Verifique siempre la providencia completa y la vigencia de las normas antes de citarla.
      </div>
    </div>
  );
}
