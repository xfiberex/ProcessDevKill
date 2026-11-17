import type { ProcessInfo } from "../types";

/**
 * El puerto de `:3000`, o `null` si lo escrito no tiene esa forma (T14-08).
 *
 * Los dos puntos son la forma de pedir **ese** puerto y nada más: sin ellos, «3000» se busca por
 * trozos en todo, y encuentra también el puerto 30001 y el PID 13000. Es como se escribe un puerto
 * detrás de `localhost`, así que no hay que explicarlo.
 */
export function puertoExacto(query: string): number | null {
  const m = /^:(\d{1,5})$/.exec(query.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 65535 ? n : null;
}

/** Si un proceso entra en la búsqueda. Una búsqueda vacía deja pasar todo. */
export function coincide(p: ProcessInfo, query: string): boolean {
  const exacto = puertoExacto(query);
  if (exacto !== null) return p.ports.includes(exacto);

  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    p.name.toLowerCase().includes(needle) ||
    // La segunda línea de la fila también se busca: es lo que distingue a trece `node.exe`.
    (p.script?.toLowerCase().includes(needle) ?? false) ||
    (p.project?.toLowerCase().includes(needle) ?? false) ||
    String(p.pid).includes(needle) ||
    p.ports.some((port) => String(port).includes(needle))
  );
}
