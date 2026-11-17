import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  AUTO_KILL_MIN_MB,
  HOTKEYS,
  PROCESOS_CRITICOS,
  PROCESSES_UPDATED,
  RUNTIME_COLORS,
  SETTABLE_START_TYPES,
  SYSTEM_USAGE,
  ZOMBIE_MIN_MINUTES,
} from "./types";
import type {
  HistoryEntry,
  Language,
  PortOwner,
  ServiceFamily,
  ServiceInfo,
  ServiceOutcome,
  ServiceState,
  StartType,
  SystemUsage,
} from "./types";

const raiz = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "src-tauri",
  "src",
);
const leerRust = (archivo: string) =>
  readFileSync(path.join(raiz, archivo), "utf8");

/**
 * types.ts se declara "espejo" de los tipos de Rust, pero nada obliga a que lo
 * siga siendo: cambiar una constante en storage.rs y olvidarse de aqui no rompe
 * ni el build ni `cargo test`. Estas pruebas leen el fuente de Rust y comparan.
 *
 * Son las unicas del frontend que tocan disco; si algun dia se mueve el modulo,
 * fallan pidiendo que se actualice la ruta, que es exactamente lo que se quiere.
 */
describe("el contrato con Rust", () => {
  it("mantiene el suelo del Auto-Kill que impone storage.rs", () => {
    const rust = leerRust("storage.rs");
    const m = rust.match(/pub const MIN_AUTO_KILL_MB:\s*u64\s*=\s*(\d+)/);
    expect(m, "no se encontro MIN_AUTO_KILL_MB en storage.rs").not.toBeNull();
    expect(AUTO_KILL_MIN_MB).toBe(Number(m![1]));
  });

  it("mantiene el minimo de minutos del Zombie Finder", () => {
    const rust = leerRust("storage.rs");
    const m = rust.match(/pub const MIN_ZOMBIE_MINUTES:\s*u64\s*=\s*(\d+)/);
    expect(m, "no se encontro MIN_ZOMBIE_MINUTES en storage.rs").not.toBeNull();
    expect(ZOMBIE_MIN_MINUTES).toBe(Number(m![1]));
  });

  it("escucha el mismo evento que emite lista.rs", () => {
    const rust = leerRust("lista.rs");
    const m = rust.match(/const PROCESSES_UPDATED:\s*&str\s*=\s*"([^"]+)"/);
    expect(m, "no se encontro PROCESSES_UPDATED en lista.rs").not.toBeNull();
    expect(PROCESSES_UPDATED).toBe(m![1]);
  });

  it("escucha el mismo evento del medidor que emite lista.rs", () => {
    const rust = leerRust("lista.rs");
    const m = rust.match(/const SYSTEM_USAGE:\s*&str\s*=\s*"([^"]+)"/);
    expect(m, "no se encontro SYSTEM_USAGE en lista.rs").not.toBeNull();
    expect(SYSTEM_USAGE).toBe(m![1]);
  });

  /**
   * El medidor no tiene ningun comando detras: si Rust renombra un campo, aqui
   * llega `undefined` y la barra se pinta a cero **sin romper nada**. Un campo de
   * menos en el struct pasaria igual de callado. Por eso se comparan los nombres.
   */
  it("mantiene los campos de PortOwner que serializa ports.rs (T14-34)", () => {
    const rust = leerRust("ports.rs");
    const bloque = rust.match(/pub struct PortOwner\s*\{([^}]+)\}/);
    expect(bloque, "no se encontro el struct PortOwner").not.toBeNull();
    const campos = [...bloque![1].matchAll(/^\s*pub (\w+):/gm)].map((m) =>
      m[1].replace(/_(\w)/g, (_, letra: string) => letra.toUpperCase()),
    );

    const muestra: PortOwner = { pid: 0, name: "", watchable: false };

    expect(campos.sort()).toEqual(Object.keys(muestra).sort());
  });

  /** T14-11: el script y la carpeta, opcionales en los dos lados. */
  it("mantiene los campos de HistoryEntry que guarda storage.rs", () => {
    const rust = leerRust("storage.rs");
    const bloque = rust.match(/pub struct HistoryEntry\s*\{([^}]+)\}/);
    expect(bloque, "no se encontro el struct HistoryEntry").not.toBeNull();
    const campos = [...bloque![1].matchAll(/^\s*pub (\w+):/gm)].map((m) =>
      m[1].replace(/_(\w)/g, (_, letra: string) => letra.toUpperCase()),
    );
    expect(bloque![1]).toMatch(/pub script:\s*Option<String>/);
    expect(bloque![1]).toMatch(/pub project:\s*Option<String>/);

    const muestra: Required<HistoryEntry> = {
      pid: 0,
      name: "",
      freedPorts: [],
      killedAt: 0,
      source: "window",
      script: "",
      project: "",
    };

    expect(campos.sort()).toEqual(Object.keys(muestra).sort());
  });

  it("mantiene los campos de SystemUsage que serializa processes.rs", () => {
    const rust = leerRust("processes.rs");
    const bloque = rust.match(/pub struct SystemUsage\s*\{([^}]+)\}/);
    expect(bloque, "no se encontro el struct SystemUsage").not.toBeNull();

    // El struct va con rename_all = "camelCase": lo que viaja en el JSON son los
    // nombres convertidos, que es lo que declara types.ts.
    const campos = [...bloque![1].matchAll(/^\s*pub (\w+):/gm)].map((m) =>
      m[1].replace(/_(\w)/g, (_, letra: string) => letra.toUpperCase()),
    );

    // TypeScript obliga a que esta muestra este completa; el test compara que sea
    // la misma lista que la de Rust.
    const muestra: SystemUsage = {
      cpu: 0,
      devCpu: 0,
      usedMemoryMb: 0,
      totalMemoryMb: 0,
      devMemoryMb: 0,
    };

    expect(campos.sort()).toEqual(Object.keys(muestra).sort());
  });

  /**
   * El idioma es el unico ajuste que **los dos lados** interpretan: la ventana elige su catalogo
   * con el, y Rust elige el suyo para el menu de la bandeja y las notificaciones. Si Rust ganara
   * una variante y aqui no, el JSON traeria un valor que el frontend no sabe leer y la ventana
   * caeria al español sin decir nada.
   */
  it("cubre los mismos idiomas que el enum Language de storage.rs", () => {
    const rust = leerRust("storage.rs");
    const bloque = rust.match(/pub enum Language\s*\{([^}]+)\}/);
    expect(bloque, "no se encontro el enum Language").not.toBeNull();
    const variantes = [...bloque![1].matchAll(/^\s*([A-Z]\w+)/gm)].map((v) =>
      v[1].toLowerCase(),
    );

    // TypeScript obliga a que esta lista este completa; el test compara que sea la de Rust.
    const delFrontend: Language[] = ["es", "en"];
    expect(variantes.sort()).toEqual([...delFrontend].sort());
  });

  /**
   * Los tres enums del panel de servicios. Aqui el riesgo es el mismo que con `SystemUsage`: no hay
   * nada que falle si Rust gana una variante y el frontend no la conoce — llegaria una cadena que
   * ningun `Record` tiene, y la celda se pintaria vacia sin decir nada.
   *
   * Los enums van con `rename_all = "camelCase"`, asi que lo que viaja en el JSON son los nombres
   * convertidos: `SqlServer` sale como `sqlServer`.
   */
  it("cubre las mismas familias, estados y arranques que services.rs", () => {
    const rust = leerRust("services.rs");

    const variantes = (nombre: string) => {
      const bloque = rust.match(new RegExp(`pub enum ${nombre}\\s*\\{([^}]+)\\}`));
      expect(bloque, `no se encontro el enum ${nombre}`).not.toBeNull();
      return [...bloque![1].matchAll(/^\s*([A-Z]\w+),/gm)]
        .map((v) => v[1].charAt(0).toLowerCase() + v[1].slice(1))
        .sort();
    };

    // TypeScript obliga a que estas listas esten completas; el test compara que sean las de Rust.
    const familias: ServiceFamily[] = [
      "sqlServer",
      "postgres",
      "mySql",
      "mongoDb",
      "redis",
      "docker",
      "iis",
      "other",
    ];
    const estados: ServiceState[] = ["running", "stopped", "pending"];
    const arranques: StartType[] = [
      "boot",
      "system",
      "automatic",
      "automaticDelayed",
      "manual",
      "disabled",
      "unknown",
    ];

    expect(variantes("ServiceFamily")).toEqual([...familias].sort());
    expect(variantes("ServiceState")).toEqual([...estados].sort());
    expect(variantes("StartType")).toEqual([...arranques].sort());
  });

  /**
   * `memoryMb` es `Option<f64>` en Rust y tiene que ser anulable aqui. Si se declarara `number`,
   * TypeScript dejaria escribir `mb.toFixed(0)` sobre un `null` y la vista reventaria en el primer
   * servicio del sistema — que son casi todos.
   */
  it("mantiene anulable la RAM del servicio, como el Option de Rust", () => {
    const rust = leerRust("services.rs");
    expect(rust).toMatch(/pub memory_mb:\s*Option<f64>/);

    const muestra: ServiceInfo["memoryMb"] = null;
    expect(muestra).toBeNull();
  });

  /**
   * El resultado de una accion sobre un servicio. Si Rust gana una variante y aqui no se anade, el
   * `switch` de App.tsx se la come en silencio: la accion pasaria y no se diria nada.
   */
  it("cubre los mismos resultados que ServiceOutcome en service_control.rs", () => {
    const rust = leerRust("service_control.rs");
    const bloque = rust.match(/pub enum ServiceOutcome\s*\{([\s\S]*?)^\}/m);
    expect(bloque, "no se encontro el enum ServiceOutcome").not.toBeNull();

    const enRust = [...bloque![1].matchAll(/^\s*([A-Z]\w+),/gm)]
      .map((v) => v[1].toLowerCase())
      .sort();

    const resultados: ServiceOutcome[] = [
      "done",
      "pending",
      "cancelled",
      "blocked",
      "refused",
    ];
    expect(enRust).toEqual([...resultados].sort());
  });

  /**
   * Los tipos de arranque que la app **pone** son menos que los que sabe leer, y esa diferencia es
   * deliberada: `boot` y `system` son de controladores del nucleo. Si Rust ganara una variante
   * ajustable y aqui no se anadiera, el desplegable dejaria de ofrecerla en silencio; si se
   * quitara de Rust y no de aqui, la app pediria algo que el proceso elevado rechaza.
   */
  it("ofrece los mismos arranques ajustables que SettableStartType", () => {
    const rust = leerRust("service_control.rs");
    const bloque = rust.match(/pub enum SettableStartType\s*\{([\s\S]*?)^\}/m);
    expect(bloque, "no se encontro el enum SettableStartType").not.toBeNull();

    const enRust = [...bloque![1].matchAll(/^\s*([A-Z]\w+),/gm)]
      .map((v) => v[1].charAt(0).toLowerCase() + v[1].slice(1))
      .sort();

    expect(enRust).toEqual([...SETTABLE_START_TYPES].sort());
    // Y lo que no debe estar, no esta.
    expect(enRust).not.toContain("boot");
    expect(enRust).not.toContain("system");
    expect(enRust).not.toContain("unknown");
  });

  /**
   * La combinacion del atajo se elige aqui y la registra Rust. Si Rust ganara una variante y aqui
   * no, Ajustes no la ofreceria; si el rotulo cambiara solo en un lado, la ventana diria una tecla
   * y la notificacion otra.
   */
  it("ofrece las mismas combinaciones del atajo que Hotkey, con el mismo rotulo", () => {
    const rust = leerRust("storage.rs");
    const bloque = rust.match(/pub enum Hotkey\s*\{([\s\S]*?)^\}/m);
    expect(bloque, "no se encontro el enum Hotkey").not.toBeNull();
    const variantes = [...bloque![1].matchAll(/^\s*([A-Z]\w+),/gm)].map(
      (v) => v[1].charAt(0).toLowerCase() + v[1].slice(1),
    );
    expect(variantes.sort()).toEqual(HOTKEYS.map((h) => h.value).sort());

    for (const { value, label } of HOTKEYS) {
      const variante = value.charAt(0).toUpperCase() + value.slice(1);
      expect(rust).toContain(`Hotkey::${variante} => "${label}"`);
    }
  });

  /**
   * Si Rust ganara un nombre y aquí no, Ajustes lo aceptaría sin avisar y el nombre no haría nada;
   * si aquí sobrara uno, se rechazaría algo que Rust sí vigila.
   */
  it("avisa de los mismos procesos criticos que excluye processes.rs", () => {
    const rust = leerRust("processes.rs");
    const bloque = rust.match(/pub const CRITICOS:\s*&\[&str\]\s*=\s*&\[([^\]]+)\]/);
    expect(bloque, "no se encontro CRITICOS en processes.rs").not.toBeNull();
    const nombres = [...bloque![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect([...PROCESOS_CRITICOS].sort()).toEqual(nombres.sort());
  });

  /**
   * El enum que más crece: T13-01 le sumó tres variantes. Un runtime que Rust envía y aquí no
   * existe llegaría a la tabla sin icono, sin color y sin filtro, y TypeScript no lo vería nunca:
   * el dato entra por IPC, sin comprobar.
   */
  it("cubre los mismos runtimes que el enum Runtime de processes.rs", () => {
    const rust = leerRust("processes.rs");
    const bloque = rust.match(/pub enum Runtime\s*\{([^}]+)\}/);
    expect(bloque, "no se encontro el enum Runtime").not.toBeNull();
    const variantes = [...bloque![1].matchAll(/^\s*([A-Z]\w+)/gm)].map((v) =>
      v[1].toLowerCase(),
    );
    expect(Object.keys(RUNTIME_COLORS).sort()).toEqual(variantes.sort());
  });

  it("cubre los cuatro origenes de KillSource", () => {
    const rust = leerRust("storage.rs");
    // El enum va con rename_all = "lowercase": los nombres de las variantes en
    // minusculas son los que viajan en el JSON.
    const bloque = rust.match(/pub enum KillSource\s*\{([^}]+)\}/);
    expect(bloque, "no se encontro el enum KillSource").not.toBeNull();
    const variantes = [...bloque![1].matchAll(/^\s*([A-Z]\w+)/gm)].map((v) =>
      v[1].toLowerCase(),
    );
    expect(variantes.sort()).toEqual(["auto", "hotkey", "tray", "window"]);
  });
});
