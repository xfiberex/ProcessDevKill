import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import App from "./App";
import {
  DEFAULT_TEST_SETTINGS,
  invoke,
  listen,
  proceso,
  servicio,
  writeText,
} from "./test/tauri-mock";
import { PROCESSES_UPDATED, SYSTEM_USAGE } from "./types";
import type { ProcessInfo, SystemUsage } from "./types";

const LISTA: ProcessInfo[] = [
  proceso({ pid: 100, name: "node.exe", ports: [3000], cpu: 12.5, memoryMb: 210 }),
  proceso({ pid: 200, name: "node.exe", ports: [], cpu: 0, memoryMb: 88 }),
  proceso({ pid: 300, name: "python.exe", runtime: "python", ports: [8080], memoryMb: 512 }),
  proceso({ pid: 400, name: "dotnet.exe", runtime: "dotnet", ports: [], memoryMb: 1024 }),
];

/** Empuja una lista nueva por el mismo evento que emite Rust. */
async function emitir(lista: ProcessInfo[]) {
  const suscripciones = listen.mock.calls.filter(
    (c) => c[0] === PROCESSES_UPDATED,
  );
  const handler = suscripciones[suscripciones.length - 1][1];
  await act(async () => {
    handler({ payload: lista });
  });
}

async function montar(
  lista: ProcessInfo[] = LISTA,
  /** Respuestas de más, para los comandos que la prueba necesita y el resto no. */
  extra: Record<string, unknown> = {},
) {
  invoke.mockImplementation(async (cmd: string) => {
    if (cmd in extra) return extra[cmd];
    if (cmd === "get_processes") return lista;
    if (cmd === "get_history") return [];
    // Sobre `DEFAULT_TEST_SETTINGS` y no escritos a mano: esta copia se habia quedado sin
    // `closeToTray` y sin `language`, y al aparecer `customServices` reventaron cinco pruebas de
    // golpe con un «cannot read properties of undefined». El original esta tipado como `Settings`,
    // asi que un campo nuevo se nota en un sitio y no en cada archivo que arma unos ajustes.
    if (cmd === "get_settings" || cmd === "save_settings")
      return { ...DEFAULT_TEST_SETTINGS, refreshMs: 2000 };
    if (cmd === "kill_processes") return [];
    return null;
  });

  const user = userEvent.setup();
  render(<App />);
  // Esperar a que la carga inicial haya pintado: con lista vacia lo que llega es
  // el mensaje, no filas.
  if (lista.length > 0) {
    await screen.findByLabelText(`Seleccionar PID ${lista[0].pid}`);
  } else {
    await screen.findByText("No hay procesos de desarrollo activos.");
  }
  return user;
}

const buscador = () =>
  screen.getByPlaceholderText("Buscar por nombre, script, carpeta, PID o puerto…");
const filas = () => screen.getAllByLabelText(/^Seleccionar PID/);
/** El «Cerrar» de la barra de la selección (Tier 11, D7), por su nombre accesible. */
const cerrarSeleccion = (n: number) =>
  screen.getByRole("button", {
    name: n === 1 ? "Cerrar el proceso seleccionado" : `Cerrar los ${n} procesos seleccionados`,
  });

describe("carga inicial", () => {
  it("pide la lista y se suscribe al evento de Rust", async () => {
    await montar();

    expect(invoke).toHaveBeenCalledWith("get_processes");
    expect(listen).toHaveBeenCalledWith(PROCESSES_UPDATED, expect.any(Function));
    expect(filas()).toHaveLength(4);
  });

  it("pinta la lista que empuja Rust sin volver a preguntar", async () => {
    await montar();
    const llamadas = invoke.mock.calls.filter((c) => c[0] === "get_processes").length;

    await emitir([...LISTA, proceso({ pid: 500 })]);

    expect(filas()).toHaveLength(5);
    expect(
      invoke.mock.calls.filter((c) => c[0] === "get_processes"),
    ).toHaveLength(llamadas);
  });
});

/**
 * El buscador por PUERTO es la razon de ser de la app: escribir 3000 tiene que
 * dejar la fila que lo ocupa. Se prueba junto al resto de criterios porque los
 * tres comparten el mismo `needle`.
 */
describe("buscador", () => {
  it("encuentra por numero de puerto", async () => {
    const user = await montar();

    await user.type(buscador(), "3000");

    expect(filas()).toHaveLength(1);
    expect(screen.getByLabelText("Seleccionar PID 100")).toBeInTheDocument();
  });

  it("encuentra por PID", async () => {
    const user = await montar();

    await user.type(buscador(), "200");

    expect(filas()).toHaveLength(1);
    expect(screen.getByLabelText("Seleccionar PID 200")).toBeInTheDocument();
  });

  /**
   * Los tres criterios son subcadena, no igualdad, asi que se solapan: "300"
   * acierta el PID 300 y tambien el puerto 3000. Es deliberado —se busca a
   * medias, mientras se escribe— y queda fijado para que nadie lo "arregle" a
   * igualdad exacta sin darse cuenta de que rompe la busqueda incremental.
   */
  it("busca por subcadena, asi que PID y puerto pueden solaparse", async () => {
    const user = await montar();

    await user.type(buscador(), "300");

    expect(filas()).toHaveLength(2);
    expect(screen.getByLabelText("Seleccionar PID 100")).toBeInTheDocument();
    expect(screen.getByLabelText("Seleccionar PID 300")).toBeInTheDocument();
  });

  it("encuentra por nombre, sin distinguir mayusculas", async () => {
    const user = await montar();

    await user.type(buscador(), "PYTHON");

    expect(filas()).toHaveLength(1);
  });

  it("avisa cuando el filtro no deja nada, distinguiendolo de la lista vacia", async () => {
    const user = await montar();

    await user.type(buscador(), "no-existe");

    expect(
      screen.getByText("Ningún proceso coincide con el filtro."),
    ).toBeInTheDocument();
  });

  it("arranca con las filas que tienen puerto delante, de menor a mayor (T14-33)", async () => {
    await montar();

    expect(filas().map((f) => f.getAttribute("aria-label"))).toEqual([
      "Seleccionar PID 100",
      "Seleccionar PID 300",
      "Seleccionar PID 200",
      "Seleccionar PID 400",
    ]);
  });

  it("flecha abajo o Intro llevan del buscador a la primera fila (T14-33)", async () => {
    const user = await montar();
    const enFoco = () => document.activeElement?.getAttribute("data-pid");

    await user.type(buscador(), "node");
    await user.keyboard("{ArrowDown}");
    expect(enFoco()).toBe("100");

    await user.click(buscador());
    await user.keyboard("{Enter}");
    expect(enFoco()).toBe("100");
  });

  /** El criterio negativo: sin filas, la tecla no saca el foco del buscador ni lo pierde. */
  it("sin filas, flecha abajo deja el foco en el buscador", async () => {
    const user = await montar();

    await user.type(buscador(), "no-existe");
    await user.keyboard("{ArrowDown}");

    expect(buscador()).toHaveFocus();
  });

  it("dice que no hay procesos cuando de verdad no los hay", async () => {
    await montar([]);
    expect(
      await screen.findByText("No hay procesos de desarrollo activos."),
    ).toBeInTheDocument();
  });
});

describe("filtros por runtime del sidebar", () => {
  it("cuenta cada runtime y filtra al pulsarlo", async () => {
    const user = await montar();

    const node = screen.getByRole("button", { name: /Node\.js/ });
    expect(within(node).getByText("2")).toBeInTheDocument();

    await user.click(node);

    expect(filas()).toHaveLength(2);
  });

  /**
   * T13-01. Con seis runtimes de fábrica, pintarlos todos hacía que el sidebar no cupiera a su alto
   * de fábrica; solo salen los que tienen procesos. En `LISTA` no hay Java, Deno, Bun ni «Otros».
   */
  it("solo enseña los runtimes que tienen procesos", async () => {
    await montar();

    for (const nombre of [/^Node\.js/, /^Python/, /^\.NET/]) {
      expect(screen.getByRole("button", { name: nombre })).toBeInTheDocument();
    }
    for (const nombre of [/^Java/, /^Deno/, /^Bun/, /^Otros/]) {
      expect(screen.queryByRole("button", { name: nombre })).not.toBeInTheDocument();
    }
  });

  it("un runtime nuevo aparece en cuanto tiene un proceso, con su recuento", async () => {
    await montar();

    await emitir([
      ...LISTA,
      proceso({ pid: 500, name: "java.exe", runtime: "java" }),
      proceso({ pid: 501, name: "javaw.exe", runtime: "java" }),
    ]);

    const java = await screen.findByRole("button", { name: /^Java/ });
    expect(within(java).getByText("2")).toBeInTheDocument();
  });

  /** Si el filtro pulsado desapareciera al quedarse a cero, no quedaría nada que dijera qué filtra. */
  it("el filtro activo se queda aunque su runtime se quede sin procesos", async () => {
    const user = await montar([...LISTA, proceso({ pid: 600, name: "bun.exe", runtime: "bun" })]);

    await user.click(screen.getByRole("button", { name: /^Bun/ }));
    await emitir(LISTA);

    const bun = screen.getByRole("button", { name: /^Bun/ });
    expect(bun).toHaveAttribute("aria-pressed", "true");
    expect(within(bun).getByText("0")).toBeInTheDocument();

    // Al cambiar de filtro, ya no hay motivo para enseñarlo.
    await user.click(screen.getByRole("button", { name: /^Todos/ }));
    expect(screen.queryByRole("button", { name: /^Bun/ })).not.toBeInTheDocument();
  });

  /**
   * El ajuste de la v1.10.1: quien prefiere ver siempre qué se vigila enciende «mostrar todos», y
   * entonces salen los siete, los vacíos con su cero. `LISTA` solo tiene Node, Python y .NET.
   */
  it("con «mostrar todos» encendido salen los siete, los vacíos a cero", async () => {
    const ajustes = { ...DEFAULT_TEST_SETTINGS, showAllFilters: true };
    await montar(LISTA, { get_settings: ajustes, save_settings: ajustes });

    for (const nombre of [/^Java/, /^Deno/, /^Bun/, /^Otros/]) {
      const filtro = await screen.findByRole("button", { name: nombre });
      expect(within(filtro).getByText("0")).toBeInTheDocument();
    }
    const node = screen.getByRole("button", { name: /^Node\.js/ });
    expect(within(node).getByText("2")).toBeInTheDocument();
  });

  /** Un filtro vacío se puede pulsar, y la tabla dice que es cosa del filtro, no que no hay nada. */
  it("y un filtro a cero se puede pulsar sin que la app dé la lista por vacía", async () => {
    const ajustes = { ...DEFAULT_TEST_SETTINGS, showAllFilters: true };
    const user = await montar(LISTA, { get_settings: ajustes, save_settings: ajustes });

    await user.click(await screen.findByRole("button", { name: /^Deno/ }));

    expect(screen.getByText("Ningún proceso coincide con el filtro.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Añadir procesos vigilados/ })).not.toBeInTheDocument();
  });
});

/**
 * Un PID seleccionado que muere entre el refresco y el clic seguiria contando
 * para "Cerrar N". La poda vive en applyList y es facil de perder en un refactor.
 */
describe("poda de la seleccion", () => {
  it("olvida los PIDs que desaparecen de la lista", async () => {
    const user = await montar();

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    await user.click(screen.getByLabelText("Seleccionar PID 200"));
    expect(cerrarSeleccion(2)).toBeInTheDocument();

    await emitir(LISTA.filter((p) => p.pid !== 200));

    expect(cerrarSeleccion(1)).toBeInTheDocument();
  });

  it("mantiene la seleccion si todos siguen vivos", async () => {
    const user = await montar();

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    await emitir(LISTA);

    expect(cerrarSeleccion(1)).toBeInTheDocument();
  });
});

describe("boton destructivo", () => {
  it("se deshabilita con la lista vacia", async () => {
    await montar([]);
    expect(await screen.findByRole("button", { name: "Nuke All" })).toBeDisabled();
  });

  /**
   * Tier 11, D7. Con una selección, la acción pasa a la barra de abajo y Nuke All se aparta:
   * `invisible`, que conserva su hueco —el buscador no salta— y lo saca del tabulador y del lector.
   * jsdom no aplica el CSS, así que se comprueba la clase.
   */
  it("con una seleccion, la accion pasa a la barra y Nuke All se aparta", async () => {
    const user = await montar();

    expect(screen.getByRole("button", { name: "Nuke All" })).not.toHaveClass("invisible");
    await user.click(screen.getByLabelText("Seleccionar PID 100"));

    expect(screen.getByRole("button", { name: "Nuke All" })).toHaveClass("invisible");
    expect(screen.getByRole("region", { name: "1 seleccionado" })).toBeInTheDocument();
    expect(cerrarSeleccion(1)).toBeInTheDocument();
  });

  it("Quitar seleccion suelta todas las filas marcadas", async () => {
    const user = await montar();

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    await user.click(screen.getByLabelText("Seleccionar PID 300"));
    await user.click(screen.getByRole("button", { name: "Quitar selección" }));

    expect(screen.getByLabelText("Seleccionar PID 100")).not.toBeChecked();
    expect(screen.getByLabelText("Seleccionar PID 300")).not.toBeChecked();
    expect(screen.queryByRole("region", { name: /seleccionad/ })).not.toBeInTheDocument();
  });

  /** "Se terminaran los 1 procesos seleccionados" fue un bug real del Tier 5. */
  it("usa el singular al cerrar un solo proceso", async () => {
    const user = await montar();

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    await user.click(cerrarSeleccion(1));

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Cerrar 1 proceso")).toBeInTheDocument();
    // Con uno solo, se nombra en la frase (T14-07): sin lista debajo, que diría lo mismo.
    expect(
      within(dialogo).getByText(/Se cerrará node\.exe \(PID 100\)\. El proceso se cierra/),
    ).toBeInTheDocument();
    expect(within(dialogo).queryByRole("list")).not.toBeInTheDocument();
    expect(
      within(dialogo).getByRole("button", { name: "Cerrar proceso" }),
    ).toBeInTheDocument();
  });

  /**
   * T14-07. «Se cerrará todos los procesos de la lista filtrada»: con un filtro que dejaba uno,
   * el verbo iba en singular y el ámbito en plural.
   */
  it("con un filtro que deja uno, Nuke nombra ese proceso y concuerda", async () => {
    const user = await montar();

    await user.type(buscador(), "python");
    await user.click(screen.getByRole("button", { name: /^Nuke filtrados/ }));

    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Se cerrará python.exe (PID 300).");
    expect(dialogo).not.toHaveTextContent("todos los procesos");
  });

  it("el diálogo de un lote nombra cada proceso con su carpeta, su script y sus puertos", async () => {
    const user = await montar([
      proceso({ pid: 100, name: "node.exe", project: "mi-web", script: "vite", ports: [5173] }),
      proceso({ pid: 200, name: "node.exe", project: "tienda-api", script: "server.js", ports: [3000, 3001] }),
      proceso({ pid: 300, name: "python.exe", runtime: "python", ports: [] }),
    ]);

    await user.click(screen.getByRole("button", { name: "Nuke All" }));

    const dialogo = await screen.findByRole("alertdialog");
    const lineas = within(within(dialogo).getByRole("list")).getAllByRole("listitem");
    expect(lineas.map((l) => l.textContent)).toEqual([
      "node.exe · mi-web · vite · :5173",
      "node.exe · tienda-api · server.js · :3000, :3001",
      "python.exe",
    ]);
    // Sigue siendo la descripción del diálogo: lo que lee el lector de pantalla al abrirlo.
    const descripcion = document.getElementById(dialogo.getAttribute("aria-describedby")!)!;
    expect(descripcion).toHaveTextContent("node.exe · tienda-api · server.js · :3000, :3001");
  });

  it("con 26 procesos enseña seis y cuántos quedan", async () => {
    const muchos = Array.from({ length: 26 }, (_, i) =>
      proceso({ pid: 1000 + i, name: `n${i}.exe`, ports: [] }),
    );
    const user = await montar(muchos);

    await user.click(screen.getByRole("button", { name: "Nuke All" }));

    const dialogo = await screen.findByRole("alertdialog");
    const lineas = within(within(dialogo).getByRole("list")).getAllByRole("listitem");
    expect(lineas).toHaveLength(7);
    expect(lineas[6]).toHaveTextContent("y 20 más");
  });

  it("usa el plural con varios", async () => {
    const user = await montar();

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    await user.click(screen.getByLabelText("Seleccionar PID 200"));
    await user.click(cerrarSeleccion(2));

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Cerrar 2 procesos")).toBeInTheDocument();
    expect(
      within(dialogo).getByText(/Se cerrarán los 2 procesos seleccionados/),
    ).toBeInTheDocument();
  });

  /**
   * Tier 11, D3. Con un filtro o una búsqueda, «Nuke All» cerraba la lista filtrada y no todo, y
   * eso solo se sabía abriendo el diálogo. Ahora lo dice el botón, y el diálogo lo repite.
   */
  it("Nuke All sobre una lista filtrada lo dice en el boton y en el mensaje", async () => {
    const user = await montar();

    await user.type(buscador(), "node");
    expect(screen.queryByRole("button", { name: "Nuke All" })).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "Nuke filtrados: cerrar los 2 procesos de la lista filtrada",
      }),
    );

    expect(
      await screen.findByText(/todos los procesos de la lista filtrada/),
    ).toBeInTheDocument();
  });
});

/**
 * Tier 11, A3. Rust rechaza a un protegido pase lo que pase, pero la ventana tiene que contar lo
 * mismo que va a ocurrir: un Nuke All que dice «4 procesos» y cierra 3 es un botón que miente.
 */
describe("procesos protegidos", () => {
  const CON_PROTEGIDO: ProcessInfo[] = [
    proceso({ pid: 100, project: "mi-web", protected: true, memoryMb: 900 }),
    proceso({ pid: 200, project: "otra", memoryMb: 500 }),
  ];

  it("Nuke All deja fuera al protegido y lo dice", async () => {
    const user = await montar(CON_PROTEGIDO);

    await user.click(screen.getByRole("button", { name: "Nuke All" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(
      within(dialogo).getByText(/El proceso protegido de la lista no se toca/),
    ).toBeInTheDocument();

    await user.click(within(dialogo).getByRole("button", { name: "Cerrar proceso" }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("kill_processes", { pids: [200] }),
    );
  });

  it("con solo protegidos seleccionados no hay nada que matar", async () => {
    const user = await montar(CON_PROTEGIDO);

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    expect(cerrarSeleccion(1)).toBeDisabled();
  });

  it("el buscador encuentra por script y por carpeta", async () => {
    const user = await montar([
      proceso({ pid: 100, script: "vite", project: "mi-web" }),
      proceso({ pid: 200, script: "server.js", project: "api" }),
    ]);

    await user.type(buscador(), "vite");
    expect(filas()).toHaveLength(1);
    await user.clear(buscador());
    await user.type(buscador(), "api");
    expect(screen.getByLabelText("Seleccionar PID 200")).toBeInTheDocument();
    expect(screen.queryByLabelText("Seleccionar PID 100")).not.toBeInTheDocument();
  });
});

/**
 * Tier 11, A5. Con el puntero encima, un refresco que cambia la RAM no mueve las filas; al salir,
 * la tabla vuelve al orden de verdad.
 */
describe("orden congelado", () => {
  it("no reordena con el puntero sobre la tabla y reordena al salir", async () => {
    // Con el orden de fábrica, que es por puerto (T14-33): un servidor que se reinicia en otro
    // puerto es lo que cambia el orden con la lista a la vista.
    const user = await montar([
      proceso({ pid: 1, ports: [3000] }),
      proceso({ pid: 2, ports: [5000] }),
    ]);
    const orden = () =>
      filas().map((f) => f.getAttribute("aria-label")!.replace("Seleccionar PID ", ""));
    expect(orden()).toEqual(["1", "2"]);

    await user.hover(screen.getByLabelText("Seleccionar PID 1"));
    await emitir([proceso({ pid: 1, ports: [6000] }), proceso({ pid: 2, ports: [4000] })]);
    expect(orden()).toEqual(["1", "2"]);

    await user.unhover(screen.getByLabelText("Seleccionar PID 1"));
    await waitFor(() => expect(orden()).toEqual(["2", "1"]));
  });
});

describe("cierre de procesos", () => {
  it("Escape cancela sin llamar a Rust", async () => {
    const user = await montar();

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    await user.click(cerrarSeleccion(1));
    await screen.findByRole("alertdialog");

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(
      invoke.mock.calls.filter((c) => c[0] === "kill_processes"),
    ).toHaveLength(0);
  });

  it("confirmar manda los PIDs seleccionados a kill_processes", async () => {
    const user = await montar();

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    await user.click(screen.getByLabelText("Seleccionar PID 300"));
    await user.click(cerrarSeleccion(2));
    await screen.findByRole("alertdialog");

    await user.click(screen.getByRole("button", { name: "Cerrar procesos" }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("kill_processes", {
        pids: [100, 300],
      }),
    );
  });

  it("el boton Kill de una fila no pide confirmacion", async () => {
    const user = await montar();

    const fila = screen.getByLabelText("Seleccionar PID 100").closest("tr")!;
    // El nombre accesible lleva proceso y PID desde el Tier 7.4; el texto visible
    // del boton sigue siendo "Kill".
    await user.click(
      within(fila).getByRole("button", { name: /^Kill .*PID 100$/ }),
    );

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("kill_processes", { pids: [100] }),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("portapapeles", () => {
  /**
   * Via el plugin de Tauri, nunca `navigator.clipboard`: la API web exige que el
   * documento tenga el foco y lanza NotAllowedError justo cuando la ventana
   * vuelve de la bandeja. Si alguien la reintroduce, esta prueba lo caza.
   */
  it("copia con el plugin de Tauri, no con navigator.clipboard", async () => {
    const user = await montar();

    const fila = screen.getByLabelText("Seleccionar PID 100").closest("tr")!;
    await user.pointer({ target: fila, keys: "[MouseRight]" });
    await screen.findByRole("menu");
    await user.click(screen.getByText("Copiar http://localhost:3000"));

    expect(writeText).toHaveBeenCalledWith("http://localhost:3000");
  });
});

describe("navegacion", () => {
  beforeEach(() => {
    invoke.mockClear();
  });

  it("recarga el historial al entrar en su vista", async () => {
    const user = await montar();

    await user.click(screen.getByRole("button", { name: "Historial" }));

    await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_history"));
  });

  /**
   * Los servicios se piden **al entrar en la vista**, no en cada ciclo del poller: un servicio
   * cambia de estado dos veces al dia y releer el catalogo entero del SCM cada dos segundos le
   * sumaria al ciclo cientos de consultas para no enterarse de nada.
   */
  it("lee los servicios al entrar en su vista, y no antes", async () => {
    const user = await montar();

    expect(invoke).not.toHaveBeenCalledWith("get_services");

    await user.click(screen.getByRole("button", { name: "Servicios" }));

    await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_services"));
  });

  /**
   * Hasta T12-15 la función que lee los servicios se quedaba con el catálogo del primer render,
   * que es el español de fábrica: con la app en inglés, este aviso salía en español.
   */
  it("si no se pueden leer los servicios, lo dice en el idioma de la app", async () => {
    // Sin `montar`, que espera a ver la lista con sus textos en español.
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "get_services") throw new Error("SCM");
      if (cmd === "get_settings") return { ...DEFAULT_TEST_SETTINGS, language: "en" };
      if (cmd === "get_processes") return LISTA;
      if (cmd === "get_service_changes") return [];
      return null;
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole("button", { name: "Services" }));

    expect(await screen.findByText("The services could not be read")).toBeInTheDocument();
  });

  it("el buscador solo existe en la vista de procesos", async () => {
    const user = await montar();

    await user.click(screen.getByRole("button", { name: "Ajustes" }));

    expect(
      screen.queryByPlaceholderText("Buscar por nombre, script, carpeta, PID o puerto…"),
    ).not.toBeInTheDocument();
  });

  /**
   * Las tres vistas son excluyentes, asi que la actual se marca con
   * `aria-current="page"` y no con `aria-pressed`: esto es navegacion, no un
   * interruptor. Un lector de pantalla dice "vista actual" en vez de "presionado".
   */
  it("marca la vista actual como tal, y solo una a la vez", async () => {
    const user = await montar();
    // Por expresion regular y no por texto exacto: "Procesos" lleva el total al
    // lado cuando sus filtros no estan desplegados, igual que los de runtime.
    const boton = (nombre: RegExp) => screen.getByRole("button", { name: nombre });

    expect(boton(/^Procesos/)).toHaveAttribute("aria-current", "page");
    expect(boton(/^Historial/)).not.toHaveAttribute("aria-current");
    expect(boton(/^Ajustes/)).not.toHaveAttribute("aria-current");

    await user.click(boton(/^Ajustes/));

    expect(boton(/^Ajustes/)).toHaveAttribute("aria-current", "page");
    expect(boton(/^Procesos/)).not.toHaveAttribute("aria-current");
  });
});

describe("auto-refresco", () => {
  it("guarda el intervalo elegido en los ajustes", async () => {
    const user = await montar();

    await user.click(screen.getByRole("radio", { name: "5s" }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("save_settings", {
        settings: expect.objectContaining({ refreshMs: 5000 }),
      }),
    );
  });
});

/**
 * El medidor del sidebar llega por un evento propio, no con la lista: Rust solo lo
 * publica desde el hilo del poller, que es el unico que corre a un ritmo conocido.
 * Lo que se prueba aqui es esa integracion; el pintado, en `UsageMeter.test.tsx`.
 */
describe("el medidor del entorno", () => {
  /** Empuja una medida por el mismo evento que emite Rust. */
  async function medir(usage: SystemUsage) {
    const suscripciones = listen.mock.calls.filter((c) => c[0] === SYSTEM_USAGE);
    const handler = suscripciones[suscripciones.length - 1][1];
    await act(async () => {
      handler({ payload: usage });
    });
  }

  const MEDIDA: SystemUsage = {
    cpu: 40,
    devCpu: 6.25,
    usedMemoryMb: 12288,
    totalMemoryMb: 32768,
    devMemoryMb: 4096,
  };

  it("se suscribe al evento y pinta lo que llega", async () => {
    await montar();

    expect(listen).toHaveBeenCalledWith(SYSTEM_USAGE, expect.any(Function));
    expect(screen.getByText("Midiendo…")).toBeInTheDocument();

    await medir(MEDIDA);

    expect(screen.getByText("6.3%")).toBeInTheDocument();
    expect(screen.getByText("4.0 GB")).toBeInTheDocument();
  });

  /**
   * Con el refresco en "Off" Rust deja de medir, asi que la ventana no puede
   * seguir ensenando la ultima cifra como si fuera de ahora. El medidor no se
   * apaga por su cuenta: lo decide `refreshMs`, que es el mismo ajuste que para
   * al poller.
   */
  it("se pone en pausa con el auto-refresco apagado", async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "get_processes") return LISTA;
      if (cmd === "get_settings" || cmd === "save_settings")
        return { ...DEFAULT_TEST_SETTINGS, refreshMs: 0 };
      if (cmd === "get_history" || cmd === "kill_processes") return [];
      return null;
    });

    render(<App />);
    await screen.findByLabelText(`Seleccionar PID ${LISTA[0].pid}`);
    await medir(MEDIDA);

    expect(screen.getByText("En pausa")).toBeInTheDocument();
    expect(screen.queryByText("6.3%")).not.toBeInTheDocument();
  });
});

/**
 * El orden vive en App, no en la tabla: la tabla se desmonta al filtrar a cero y
 * al cambiar de vista, y dentro la eleccion del usuario se perderia. Lo que se
 * prueba aqui es esa integracion; el criterio de ordenacion, en `lib/sort.test.ts`.
 */
describe("ordenar la tabla", () => {
  const pidsEnPantalla = () =>
    filas().map((c) => Number(c.getAttribute("aria-label")!.replace(/\D/g, "")));

  const lista = [
    proceso({ pid: 3, name: "python.exe", memoryMb: 300, cpu: 1 }),
    proceso({ pid: 1, name: "node.exe", memoryMb: 900, cpu: 7 }),
    proceso({ pid: 2, name: "dotnet.exe", memoryMb: 600, cpu: 4 }),
  ];

  it("arranca por RAM descendente, que es como lo manda Rust", async () => {
    await montar(lista);
    expect(pidsEnPantalla()).toEqual([1, 2, 3]);
  });

  it("pulsar CPU reordena de mayor a menor", async () => {
    const user = await montar(lista);

    await user.click(screen.getByRole("button", { name: "CPU" }));

    expect(pidsEnPantalla()).toEqual([1, 2, 3]);
    expect(screen.getByRole("columnheader", { name: /CPU/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
  });

  it("volver a pulsar la misma columna invierte la direccion", async () => {
    const user = await montar(lista);

    await user.click(screen.getByRole("button", { name: "Proceso" }));
    expect(pidsEnPantalla()).toEqual([2, 1, 3]); // dotnet, node, python

    await user.click(screen.getByRole("button", { name: "Proceso" }));
    expect(pidsEnPantalla()).toEqual([3, 1, 2]);
  });

  /**
   * Se perdia con el orden dentro de la tabla: filtrar a cero la desmonta, y al
   * volver a escribir el usuario se encontraba otra vez con el orden de fabrica
   * sin haber pedido nada.
   */
  it("el orden elegido sobrevive a que el filtro deje la lista vacia", async () => {
    const user = await montar(lista);

    await user.click(screen.getByRole("button", { name: "Proceso" }));
    await user.type(buscador(), "zzz");
    await screen.findByText("Ningún proceso coincide con el filtro.");
    await user.clear(buscador());

    await screen.findByLabelText("Seleccionar PID 2");
    expect(pidsEnPantalla()).toEqual([2, 1, 3]);
  });

  it("y a pasar por otra vista y volver", async () => {
    const user = await montar(lista);

    await user.click(screen.getByRole("button", { name: "Proceso" }));
    await user.click(screen.getByRole("button", { name: /^Historial/ }));
    await user.click(screen.getByRole("button", { name: /^Procesos/ }));

    await screen.findByLabelText("Seleccionar PID 2");
    expect(pidsEnPantalla()).toEqual([2, 1, 3]);
  });
});

/**
 * Con la lista vacia, la app tiene que distinguir "no hay nada" de "tu filtro no
 * deja pasar nada", y en el primer caso decir cual es el paso siguiente.
 */
describe("estado vacio", () => {
  it("con cero procesos ofrece añadir procesos vigilados", async () => {
    await montar([]);
    expect(
      screen.getByRole("button", { name: /Añadir procesos vigilados/ }),
    ).toBeInTheDocument();
  });

  it("y ese boton abre Ajustes de verdad", async () => {
    const user = await montar([]);

    await user.click(screen.getByRole("button", { name: /Añadir procesos vigilados/ }));

    expect(screen.getByRole("button", { name: "Ajustes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("con el filtro sin resultados no manda a Ajustes", async () => {
    const user = await montar([proceso({ pid: 70 })]);

    await user.type(buscador(), "zzz");

    await screen.findByText("Ningún proceso coincide con el filtro.");
    expect(
      screen.queryByRole("button", { name: /Añadir procesos vigilados/ }),
    ).not.toBeInTheDocument();
  });
});

/**
 * El sidebar pasa a ser vertical, con los filtros por runtime colgando de
 * "Procesos" en vez de flotando debajo sin decir de que dependen. El mismo boton
 * navega y, ya estando en la vista, pliega y despliega.
 */
describe("sidebar plegable", () => {
  const procesos = () => screen.getByRole("button", { name: /^Procesos/ });
  const filtroTodos = () => screen.queryByRole("button", { name: /^Todos/ });

  it("los filtros vienen desplegados de fabrica", async () => {
    await montar();

    expect(filtroTodos()).toBeInTheDocument();
    expect(procesos()).toHaveAttribute("aria-expanded", "true");
  });

  it("pulsar Procesos estando en Procesos los pliega, y repetir los devuelve", async () => {
    const user = await montar();

    await user.click(procesos());
    expect(filtroTodos()).not.toBeInTheDocument();
    expect(procesos()).toHaveAttribute("aria-expanded", "false");

    await user.click(procesos());
    expect(filtroTodos()).toBeInTheDocument();
    expect(procesos()).toHaveAttribute("aria-expanded", "true");
  });

  /** Plegar no puede cambiar de vista: la tabla se queda donde estaba. */
  it("plegar no saca al usuario de la vista de procesos", async () => {
    const user = await montar();

    await user.click(procesos());

    expect(procesos()).toHaveAttribute("aria-current", "page");
    expect(filas()).toHaveLength(LISTA.length);
  });

  /**
   * Con el desglose a la vista lo dice "Todos"; plegado no lo diria nadie, y el
   * numero de procesos activos es justo lo que se mira de un vistazo.
   */
  it("plegado, Procesos ensena el total", async () => {
    const user = await montar();

    const total = String(LISTA.length);
    expect(within(procesos()).queryByText(total)).not.toBeInTheDocument();
    await user.click(procesos());
    expect(within(procesos()).getByText(total)).toBeInTheDocument();
  });

  it("desde otra vista, pulsar Procesos navega en vez de plegar", async () => {
    const user = await montar();

    await user.click(screen.getByRole("button", { name: /^Ajustes/ }));
    expect(filtroTodos()).not.toBeInTheDocument();

    await user.click(procesos());

    expect(procesos()).toHaveAttribute("aria-current", "page");
    expect(filtroTodos()).toBeInTheDocument();
  });

  /**
   * Si volver de Ajustes lo desplegara solo, plegar no serviria de nada: se
   * desharia en cuanto el usuario pasa por otra vista.
   */
  it("el pliegue elegido sobrevive a ir a otra vista y volver", async () => {
    const user = await montar();

    await user.click(procesos()); // plegar
    await user.click(screen.getByRole("button", { name: /^Historial/ }));
    await user.click(procesos()); // volver

    expect(procesos()).toHaveAttribute("aria-current", "page");
    expect(filtroTodos()).not.toBeInTheDocument();
  });

  /** Los filtros no se pintan fuera de su vista: filtrar lo que no se mira no ordena nada. */
  it("los filtros no aparecen en Historial ni en Ajustes", async () => {
    const user = await montar();

    await user.click(screen.getByRole("button", { name: /^Historial/ }));
    expect(filtroTodos()).not.toBeInTheDocument();
    expect(procesos()).toHaveAttribute("aria-expanded", "false");
  });
});

/**
 * Los caminos de fallo, que hasta la revision no probaba nadie: habia pruebas del caso feliz y del
 * parcial de `kill_processes`, pero ninguna simulaba que Rust rechazara. Son justo los dos sitios
 * donde el frontend puede quedarse diciendo algo que no es verdad.
 */
describe("cuando Rust rechaza", () => {
  /**
   * El ajuste que no puede mentir es el del Auto-Kill: si la ventana dice 4096 MB y Rust sigue
   * vigilando con 2048, lo que se lleva por delante procesos es el segundo, y el unico aviso -un
   * toast- se va en segundos.
   */
  it("los ajustes vuelven a su valor anterior si no se pudieron guardar", async () => {
    const user = await montar();
    await user.click(screen.getByRole("button", { name: "Ajustes" }));
    await user.click(screen.getByRole("button", { name: "Automatismos" }));

    const interruptor = await screen.findByRole("switch", {
      name: /Cerrar solos los procesos que se pasen de RAM/,
    });
    expect(interruptor).toHaveAttribute("aria-checked", "false");

    invoke.mockRejectedValueOnce(new Error("disco lleno"));
    await user.click(interruptor);

    // Vuelve a estar apagado: es lo que de verdad esta vigente en Rust.
    await waitFor(() =>
      expect(
        screen.getByRole("switch", {
          name: /Cerrar solos los procesos que se pasen de RAM/,
        }),
      ).toHaveAttribute("aria-checked", "false"),
    );
    expect(
      await screen.findByText("No se pudieron guardar los ajustes"),
    ).toBeInTheDocument();
  });

  /**
   * Era el unico `invoke` del frontend sin `try`: la promesa rechazada no la recogia nadie y el
   * dialogo se cerraba como si el historial se hubiera vaciado.
   */
  it("avisa si no se pudo vaciar el historial", async () => {
    // Con el historial vacio no hay boton de vaciar, que es lo coherente: `HistoryView` devuelve
    // el mensaje de "todavia no se ha cerrado ningun proceso" y nada mas. Las respuestas van por
    // comando y no con `mockResolvedValueOnce`: esa se la lleva la siguiente llamada, sea cual sea,
    // y en la CI del 2026-11-17 se adelanto otra a `get_history` y el boton no salio nunca.
    const user = await montar(LISTA, {
      get_history: [
        {
          pid: 100,
          name: "node.exe",
          freedPorts: [3000],
          killedAt: 1_787_000_000_000,
          source: "window",
        },
      ],
    });
    const responder = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (cmd: string, args?: unknown) => {
      if (cmd === "clear_history") throw new Error("no se pudo escribir history.json");
      return responder(cmd, args);
    });
    await user.click(screen.getByRole("button", { name: /^Historial/ }));

    await user.click(await screen.findByRole("button", { name: /Vaciar historial/ }));

    const dialogo = await screen.findByRole("alertdialog");
    await user.click(within(dialogo).getByRole("button", { name: "Vaciar" }));

    expect(
      await screen.findByText("No se pudo vaciar el historial"),
    ).toBeInTheDocument();
  });

  /**
   * T12-08. El aviso de «protegido» salía a la vez que se pedía el guardado: si Rust rechazaba,
   * quedaban dos avisos contradictorios y el proceso **sin proteger**, que es el único caso en el
   * que decir que sí hace daño de verdad.
   */
  describe("al proteger una fila desde su menú", () => {
    const FILA = [proceso({ pid: 100, project: "mi-web" })];

    async function proteger() {
      const user = await montar(FILA);
      await user.pointer({
        target: screen.getByLabelText("Seleccionar PID 100").closest("tr")!,
        keys: "[MouseRight]",
      });
      return { user, opcion: await screen.findByText("Proteger «mi-web»") };
    }

    it("si no se pudo guardar, sale el error y no «protegido»", async () => {
      const { user, opcion } = await proteger();

      invoke.mockRejectedValueOnce(new Error("disco lleno"));
      await user.click(opcion);

      expect(
        await screen.findByText("No se pudieron guardar los ajustes"),
      ).toBeInTheDocument();
      expect(screen.queryByText("«mi-web» protegido")).not.toBeInTheDocument();
    });

    it("si se guardó, lo dice", async () => {
      const { user, opcion } = await proteger();

      await user.click(opcion);

      expect(await screen.findByText("«mi-web» protegido")).toBeInTheDocument();
      expect(invoke).toHaveBeenCalledWith("save_settings", {
        settings: expect.objectContaining({ protected: ["mi-web"] }),
      });
    });

    /**
     * Al desproteger se quitan **todas** las entradas que lo protegen, y el aviso nombra la que
     * había en la lista, no la clave con la que se protegería hoy.
     */
    it("desproteger quita sus entradas de la lista y lo dice", async () => {
      const ajustes = { ...DEFAULT_TEST_SETTINGS, protected: ["mi-web", "otra-cosa"] };
      const user = await montar(
        [proceso({ pid: 100, project: "mi-web", protected: true })],
        { get_settings: ajustes, save_settings: { ...ajustes, protected: ["otra-cosa"] } },
      );
      await user.pointer({
        target: screen.getByLabelText("Seleccionar PID 100").closest("tr")!,
        keys: "[MouseRight]",
      });

      await user.click(await screen.findByText("Dejar de proteger «mi-web»"));

      expect(
        await screen.findByText("«mi-web» ya no está protegido"),
      ).toBeInTheDocument();
      expect(invoke).toHaveBeenCalledWith("save_settings", {
        settings: expect.objectContaining({ protected: ["otra-cosa"] }),
      });
    });
  });

  /**
   * T12-20. Un lote que se cierra a medias no es ni un éxito ni un fallo, y es el caso en el que
   * más importa decir cuántos: los que quedan vivos siguen ocupando su puerto.
   */
  it("un lote con fallos parciales dice cuántos no se cerraron, y por qué el primero", async () => {
    const user = await montar(LISTA, {
      kill_processes: [
        { pid: 100, name: "node.exe", killed: true, error: null, freedPorts: [3000] },
        { pid: 300, name: "python.exe", killed: false, error: "Acceso denegado", freedPorts: [] },
      ],
    });

    await user.click(screen.getByLabelText("Seleccionar PID 100"));
    await user.click(screen.getByLabelText("Seleccionar PID 300"));
    await user.click(cerrarSeleccion(2));
    await user.click(await screen.findByRole("button", { name: "Cerrar procesos" }));

    expect(await screen.findByText("1 de 2 no se pudieron cerrar")).toBeInTheDocument();
    expect(screen.getByText(/Acceso denegado/)).toBeInTheDocument();
    expect(screen.queryByText(/procesos cerrados/)).not.toBeInTheDocument();
  });

  /**
   * El caso que sale bien, que es para lo que existe la app: qué se cerró y **qué puertos quedaron
   * libres**. Hasta T12-20 no tenía prueba, porque el doble de `kill_processes` contestaba vacío.
   */
  describe("cuando el cierre sale bien", () => {
    it("un Kill dice qué proceso se cerró y qué puerto liberó", async () => {
      const user = await montar(LISTA, {
        kill_processes: [
          { pid: 100, name: "node.exe", killed: true, error: null, freedPorts: [3000] },
        ],
      });

      await user.click(screen.getByRole("button", { name: "Kill node.exe, PID 100" }));

      expect(await screen.findByText("node.exe cerrado")).toBeInTheDocument();
      expect(screen.getByText("Puerto 3000 liberado")).toBeInTheDocument();
    });

    it("un lote dice cuántos, junta los puertos sin repetir y suelta la selección", async () => {
      const user = await montar(LISTA, {
        kill_processes: [
          { pid: 100, name: "node.exe", killed: true, error: null, freedPorts: [8080, 3000] },
          { pid: 300, name: "python.exe", killed: true, error: null, freedPorts: [8080] },
        ],
      });

      await user.click(screen.getByLabelText("Seleccionar PID 100"));
      await user.click(screen.getByLabelText("Seleccionar PID 300"));
      await user.click(cerrarSeleccion(2));
      await user.click(await screen.findByRole("button", { name: "Cerrar procesos" }));

      expect(await screen.findByText("2 procesos cerrados")).toBeInTheDocument();
      expect(screen.getByText("Puertos 3000, 8080 liberados")).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByLabelText("Seleccionar PID 100")).not.toBeChecked(),
      );
    });

    it("sin puertos que liberar, no inventa ninguno", async () => {
      const user = await montar(LISTA, {
        kill_processes: [
          { pid: 200, name: "node.exe", killed: true, error: null, freedPorts: [] },
        ],
      });

      await user.click(screen.getByRole("button", { name: "Kill node.exe, PID 200" }));

      expect(await screen.findByText("node.exe cerrado")).toBeInTheDocument();
      expect(screen.queryByText(/liberado/)).not.toBeInTheDocument();
    });
  });

  /**
   * Rust contesta una lista vacía si no pudo ni mirar los procesos (`kill_and_record` con el
   * candado de `sys` roto). Sin esto, la ventana enseñaba un `TypeError` de JavaScript.
   */
  it("si Rust no contesta nada sobre lo pedido, dice que no se pudo cerrar", async () => {
    const user = await montar(LISTA, { kill_processes: [] });

    await user.click(screen.getByRole("button", { name: "Kill node.exe, PID 100" }));

    expect(await screen.findByText("No se pudo cerrar el proceso")).toBeInTheDocument();
    expect(screen.queryByText(/TypeError/)).not.toBeInTheDocument();
  });

  /** Si el comando entero falla, el Kill no puede quedarse apagado para siempre. */
  it("si kill_processes falla entero, sale el error y el Kill vuelve a estar disponible", async () => {
    const user = await montar();
    const kill = () => screen.getByRole("button", { name: "Kill node.exe, PID 100" });

    invoke.mockRejectedValueOnce(new Error("el estado no responde"));
    await user.click(kill());

    expect(await screen.findByText("Error: el estado no responde")).toBeInTheDocument();
    await waitFor(() => expect(kill()).toBeEnabled());
  });
});

/**
 * Lo accesible se pierde en el primer refactor si no hay nada que lo sujete: son atributos que no
 * se ven en pantalla y que nadie echa de menos mirando la ventana.
 */
describe("nombres accesibles de la cabecera", () => {
  it("el buscador se anuncia aunque tenga texto escrito", async () => {
    const user = await montar();

    // El placeholder desaparece al escribir; el nombre accesible no puede depender de el.
    await user.type(buscador(), "node");

    expect(screen.getByRole("textbox", { name: "Buscar procesos" })).toHaveValue(
      "node",
    );
  });

  it("el contador dice de que es el numero, y en singular cuando toca", async () => {
    const user = await montar();

    // Como texto dentro de la región viva y no como `aria-label` (B6): un `aria-label` sobre un
    // `<span>` sin rol no lo lee ningún lector de pantalla.
    const recuento = screen.getByText("4 procesos en la lista");
    expect(recuento.closest("[aria-live]")).toHaveAttribute("aria-live", "polite");

    await user.type(buscador(), "python");

    expect(await screen.findByText("1 proceso en la lista")).toBeInTheDocument();
  });

  /** T14-35: suelto, el número repetía el «Todos» del sidebar; filtrado, dice de cuántos. */
  it("el recuento solo se ve con la lista filtrada, y como «N de total»", async () => {
    const user = await montar();
    // Lo visible es lo que va `aria-hidden`; la frase de al lado es para el lector.
    const aLaVista = () =>
      screen.getByText(/en la lista$/).closest("[aria-live]")!.querySelector("[aria-hidden]");

    expect(aLaVista()).toBeNull();

    await user.type(buscador(), "node");

    expect(aLaVista()).toHaveTextContent("2 de 4");
  });

  it("la tabla de procesos se anuncia con nombre", async () => {
    await montar();

    expect(
      screen.getByRole("table", { name: "Procesos de desarrollo activos" }),
    ).toBeInTheDocument();
  });
});

/**
 * El diálogo de cambiar el arranque, entero: desde el desplegable de Servicios hasta lo que dice.
 * Tier 11, C4: era un párrafo de 285 caracteres, el aviso perdía la negrita porque App le quitaba
 * los `**`, y todo salía en rojo, también «Manual → Automático».
 */
describe("el dialogo de cambiar el arranque", () => {
  async function pedirCambio(de: "manual" | "automatic", a: string) {
    const user = await montar();
    const base = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (cmd: string, args?: unknown) => {
      if (cmd === "get_services")
        return [servicio({ name: "postgresql-x64-17", startType: de })];
      if (cmd === "get_service_changes") return [];
      return base(cmd, args);
    });

    await user.click(screen.getByRole("button", { name: "Servicios" }));
    await user.click(
      await screen.findByRole("combobox", {
        name: "Tipo de arranque de postgresql-x64-17",
      }),
    );
    await user.click(await screen.findByRole("option", { name: a }));
    return screen.findByRole("alertdialog");
  }

  it("separa el mensaje, el aviso —en negrita— y la nota del administrador", async () => {
    const dialogo = await pedirCambio("manual", "Automático");

    expect(
      within(dialogo).getByText("postgresql-x64-17 pasará de «Manual» a «Automático».", {
        selector: "p",
      }),
    ).toBeInTheDocument();
    // Los `**` ya no se quitan: llegan al diálogo y salen como negrita.
    const negrita = within(dialogo).getByText("Este cambio sobrevive al reinicio");
    expect(negrita.tagName).toBe("STRONG");
    expect(dialogo).not.toHaveTextContent("**");
    expect(
      within(dialogo).getByText(/Hará falta aprobar el aviso de administrador/),
    ).toBeInTheDocument();
  });

  it("el nombre del servicio no se parte en el titulo", async () => {
    const dialogo = await pedirCambio("manual", "Automático");

    const titulo = within(dialogo).getByRole("heading", {
      name: "Cambiar el arranque de postgresql-x64-17",
    });
    expect(within(titulo).getByText("postgresql-x64-17")).toHaveClass("inline-block");
  });

  it("de Manual a Automatico no se pinta como un peligro", async () => {
    const dialogo = await pedirCambio("manual", "Automático");

    expect(
      within(dialogo).getByRole("button", { name: "Cambiar arranque" }),
    ).not.toHaveClass("bg-destructive");
  });

  it("dejarlo deshabilitado, si", async () => {
    const dialogo = await pedirCambio("automatic", "Deshabilitado");

    expect(
      within(dialogo).getByRole("button", { name: "Cambiar arranque" }),
    ).toHaveClass("bg-destructive");
  });
});

describe("el aviso de administrador", () => {
  const aviso = () =>
    screen.queryByRole("button", { name: /Sin modo administrador/ });

  it("sale en el sidebar cuando la app no corre como administrador", async () => {
    await montar(LISTA, { get_elevation: false });

    expect(await screen.findByRole("button", { name: /Sin modo administrador/ }))
      .toHaveTextContent("No se ve la RAM de los servicios");
  });

  /** El criterio negativo: elevada, o sin saberlo todavía, no se avisa de nada. */
  it("no sale si corre como administrador, ni mientras no se sabe", async () => {
    await montar(LISTA, { get_elevation: true });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_elevation"));
    expect(aviso()).not.toBeInTheDocument();
  });

  /**
   * T12-07, cierre en falso de Tier 11 · D4: la prueba del componente pasaba `elevated` a mano y
   * `App` nunca se lo daba, así que en la app real la RAM que falta pedía administrador también
   * con la app elevada. Esta prueba monta la app entera para que no vuelva a pasar.
   */
  it.each([
    [true, "No se pudo leer la RAM de este servicio."],
    [false, /permisos de administrador/],
  ])("con elevada=%s, la RAM que falta de un servicio lo explica bien", async (elevada, texto) => {
    const user = await montar(LISTA, {
      get_elevation: elevada,
      get_services: [servicio({ name: "MSSQL$SQLEXPRESS" })],
      get_service_changes: [],
    });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_elevation"));

    await user.click(screen.getByRole("button", { name: /^Servicios/ }));

    expect(await screen.findByTitle(texto)).toBeInTheDocument();
  });

  /** T14-28: un aviso que no se va nunca deja de leerse. La equis lo aparta y se recuerda. */
  it("la equis lo aparta, lo guarda y deja el foco en el auto-refresco", async () => {
    const user = await montar(LISTA, { get_elevation: false });
    // Que Rust devuelva lo que se le guarda: el `montar` de siempre contesta con los de fábrica.
    const anterior = invoke.getMockImplementation()!;
    invoke.mockImplementation(async (cmd: string, args?: { settings?: unknown }) =>
      cmd === "save_settings" ? args!.settings : anterior(cmd, args),
    );

    await user.click(await screen.findByRole("button", { name: "Ocultar el aviso" }));

    await waitFor(() => expect(aviso()).not.toBeInTheDocument());
    expect(invoke).toHaveBeenCalledWith("save_settings", {
      settings: expect.objectContaining({ hideAdminNotice: true }),
    });
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute("aria-checked", "true"),
    );
    expect(document.activeElement).toHaveAccessibleName("2s");
  });

  it("apartado, no sale al arrancar aunque la app corra sin elevar", async () => {
    await montar(LISTA, {
      get_elevation: false,
      get_settings: { ...DEFAULT_TEST_SETTINGS, hideAdminNotice: true },
    });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_elevation"));

    expect(aviso()).not.toBeInTheDocument();
  });

  it("lleva a su seccion de Ajustes, con el foco en el titulo", async () => {
    const user = await montar(LISTA, { get_elevation: false });

    await user.click(await screen.findByRole("button", { name: /Sin modo administrador/ }));

    expect(
      screen.getByRole("heading", { name: "Permisos de administrador" }),
    ).toHaveFocus();
    expect(screen.getByRole("button", { name: /^Ajustes/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("reiniciar como administrador se lo pide a Rust", async () => {
    const user = await montar(LISTA, { get_elevation: false, restart_as_admin: "cancelled" });

    await user.click(await screen.findByRole("button", { name: /Sin modo administrador/ }));
    await user.click(screen.getByRole("button", { name: "Reiniciar como administrador" }));

    expect(invoke).toHaveBeenCalledWith("restart_as_admin");
  });

  /**
   * Sin elevar, un Kill que falla suele ser un proceso abierto como administrador —comprobado en
   * vivo— y el aviso de Rust solo dice «No se pudo cerrar». La pista va solo en ese caso: elevada,
   * sería falsa.
   */
  it("un cierre fallido sin elevar sugiere el motivo; elevada, no", async () => {
    const fallo = [
      { pid: 100, name: "node.exe", killed: false, error: "No se pudo cerrar node.exe (PID 100)", freedPorts: [] },
    ];
    for (const elevada of [false, true]) {
      const user = await montar(LISTA, { get_elevation: elevada, kill_processes: fallo });
      await waitFor(() => expect(invoke).toHaveBeenCalledWith("get_elevation"));

      await user.click(screen.getByRole("button", { name: "Kill node.exe, PID 100" }));

      expect(
        await screen.findByText("No se pudo cerrar node.exe (PID 100)"),
      ).toBeInTheDocument();
      const pista = screen.queryByText(/Si se abrió como administrador/);
      if (elevada) expect(pista).not.toBeInTheDocument();
      else expect(pista).toBeInTheDocument();
      cleanup();
    }
  });
});

/**
 * Tier 11, D1. Cada vista empieza por su `h2`: Procesos e Historial no tenían ninguno, y quien salta
 * por encabezados con un lector de pantalla no encontraba dónde empezaba la vista.
 */
describe("la cabecera de las vistas", () => {
  it("las cuatro empiezan por su titulo", async () => {
    const user = await montar(LISTA, { get_services: [], get_service_changes: [] });

    expect(screen.getByRole("heading", { level: 2, name: "Procesos" })).toBeInTheDocument();
    for (const [boton, titulo] of [
      [/^Servicios/, "Servicios de desarrollo"],
      [/^Historial/, "Historial"],
      [/^Ajustes/, "Ajustes"],
    ] as const) {
      await user.click(screen.getByRole("button", { name: boton }));
      expect(
        await screen.findByRole("heading", { level: 2, name: titulo }),
      ).toBeInTheDocument();
    }
  });
});

/**
 * Tier 11, E. Había 12 paradas de tabulador antes de llegar al buscador, no se podía borrar de un
 * golpe y el «ningún proceso coincide» no ofrecía salida.
 */
describe("el buscador", () => {
  it("Ctrl+F lo enfoca, tambien desde otra vista", async () => {
    const user = await montar();
    await user.click(screen.getByRole("button", { name: /^Ajustes/ }));

    await user.keyboard("{Control>}f{/Control}");

    expect(await screen.findByRole("textbox", { name: "Buscar procesos" })).toHaveFocus();
    expect(screen.getByRole("button", { name: /^Procesos/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("la × borra la busqueda y deja el foco en el campo", async () => {
    const user = await montar();
    await user.type(buscador(), "python");
    expect(filas()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Borrar la búsqueda" }));

    expect(buscador()).toHaveValue("");
    expect(buscador()).toHaveFocus();
    expect(filas()).toHaveLength(4);
  });

  it("Escape tambien la borra", async () => {
    const user = await montar();
    await user.type(buscador(), "python{Escape}");

    expect(buscador()).toHaveValue("");
    expect(filas()).toHaveLength(4);
  });

  it("sin coincidencias, «Quitar filtro» quita la busqueda y el filtro de runtime", async () => {
    const user = await montar();
    await user.click(screen.getByRole("button", { name: /^Python/ }));
    await user.type(buscador(), "no-existe");

    await user.click(await screen.findByRole("button", { name: "Quitar filtro" }));

    expect(buscador()).toHaveValue("");
    expect(filas()).toHaveLength(4);
  });
});

describe("Refrescar", () => {
  /** Con el auto-refresco puesto casi no hace falta: icono, con el motivo en el `title`. */
  it("con auto-refresco es un icono que dice por que", async () => {
    await montar();
    const boton = screen.getByRole("button", { name: "Refrescar" });

    expect(boton).not.toHaveTextContent("Refrescar");
    expect(boton).toHaveAttribute("title", expect.stringContaining("cada 2s"));
  });

  it("con el auto-refresco en Off lleva su texto: es la unica forma de ver datos nuevos", async () => {
    await montar(LISTA, { get_settings: { ...DEFAULT_TEST_SETTINGS, refreshMs: 0 } });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refrescar" })).toHaveTextContent("Refrescar"),
    );
  });
});

/**
 * T12-31: la consulta a GitHub del arranque, que se puede apagar.
 *
 * Es la única petición de red que la app hace por su cuenta. Las pruebas miran el comando
 * `check_update` porque es el único camino por el que Rust consulta: sin esa llamada, no sale nada.
 */
describe("comprobación de actualizaciones al arrancar", () => {
  const consultas = () => invoke.mock.calls.filter((c) => c[0] === "check_update").length;
  const ajustes = (parcial: Partial<typeof DEFAULT_TEST_SETTINGS> = {}) => ({
    ...DEFAULT_TEST_SETTINGS,
    ...parcial,
  });

  it("de fábrica, consulta una vez", async () => {
    await montar();

    await waitFor(() => expect(consultas()).toBe(1));
  });

  it("con el ajuste apagado no consulta, y el botón de Ajustes sigue buscando", async () => {
    const user = await montar(LISTA, {
      get_settings: ajustes({ checkUpdatesOnStart: false }),
      save_settings: ajustes({ checkUpdatesOnStart: false }),
    });

    await user.click(screen.getByRole("button", { name: "Ajustes" }));
    await user.click(screen.getByRole("button", { name: "Actualizaciones" }));
    // Con Ajustes pintado y el interruptor apagado, los ajustes ya están leídos: si la consulta
    // fuera a salir, ya habría salido.
    expect(
      await screen.findByRole("switch", { name: /Buscar actualizaciones al arrancar/ }),
    ).not.toBeChecked();
    expect(consultas()).toBe(0);

    await user.click(screen.getByRole("button", { name: /^Buscar actualizaciones$/ }));
    await waitFor(() => expect(consultas()).toBe(1));
  });

  it("no consulta antes de saber qué dicen los ajustes", async () => {
    // Los ajustes tardan: es el hueco en el que la versión anterior ya había consultado, con los
    // de fábrica, aunque el usuario lo tuviera apagado.
    let entregar: (s: typeof DEFAULT_TEST_SETTINGS) => void = () => {};
    const pendientes = new Promise<typeof DEFAULT_TEST_SETTINGS>((r) => (entregar = r));

    await montar(LISTA, { get_settings: pendientes });
    expect(consultas()).toBe(0);

    await act(async () => entregar(ajustes({ checkUpdatesOnStart: false })));
    expect(consultas()).toBe(0);
  });

  it("si los ajustes no se pueden leer, no consulta", async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "get_settings") throw new Error("disco");
      if (cmd === "get_processes") return LISTA;
      if (cmd === "get_history") return [];
      return null;
    });
    render(<App />);

    // Con la lista pintada, el arranque ha terminado.
    await screen.findByLabelText("Seleccionar PID 100");
    expect(consultas()).toBe(0);
  });

  it("encenderlo más tarde no lanza la consulta: eso no es arrancar", async () => {
    let guardados = ajustes({ checkUpdatesOnStart: false });
    const user = await montar(LISTA, { get_settings: guardados });
    invoke.mockImplementation(async (cmd: string, args?: { settings?: typeof guardados }) => {
      if (cmd === "save_settings") return (guardados = args!.settings!);
      if (cmd === "get_processes") return LISTA;
      return null;
    });

    await user.click(screen.getByRole("button", { name: "Ajustes" }));
    await user.click(screen.getByRole("button", { name: "Actualizaciones" }));
    const interruptor = await screen.findByRole("switch", {
      name: /Buscar actualizaciones al arrancar/,
    });
    await user.click(interruptor);

    await waitFor(() => expect(interruptor).toBeChecked());
    expect(guardados.checkUpdatesOnStart).toBe(true);
    expect(consultas()).toBe(0);
  });
});

/**
 * T14-12: el aviso de versión nueva lleva a «Actualizaciones», y «Ajustes» queda marcado.
 *
 * El aviso dura 12 s. Antes, su botón dejaba al principio de Ajustes —«Descargar e instalar»
 * quedaba a más de 2.000 px— y, pasado el aviso, nada decía que había una versión esperando.
 */
describe("el aviso de versión nueva", () => {
  const VERSION = {
    tag: "v9.9.9",
    version: "9.9.9",
    notes: "",
    htmlUrl: "",
    assetUrl: "",
    assetName: "",
    assetSize: 0,
    sha256Url: "",
  };

  it("lleva al grupo de Actualizaciones, con el foco en su título", async () => {
    const user = await montar(LISTA, { check_update: VERSION });

    const aviso = await screen.findByText("ProcessDevKill v9.9.9 disponible");
    await user.click(within(aviso.closest("li")!).getByRole("button", { name: "Ajustes" }));

    const titulo = await screen.findByRole("heading", { level: 3, name: "Actualizaciones" });
    expect(titulo).toHaveFocus();
    expect(screen.getByRole("button", { name: "Descargar e instalar" })).toBeInTheDocument();
  });

  it("deja una marca en «Ajustes» que sigue ahí al cambiar de vista", async () => {
    const user = await montar(LISTA, { check_update: VERSION });

    const ajustes = await screen.findByRole("button", {
      name: "Ajustes, hay una versión nueva",
    });
    await user.click(screen.getByRole("button", { name: "Historial" }));
    expect(ajustes).toHaveAccessibleName("Ajustes, hay una versión nueva");
  });

  it("sin versión nueva, «Ajustes» no lleva marca", async () => {
    await montar();

    await waitFor(() =>
      expect(invoke.mock.calls.some((c) => c[0] === "check_update")).toBe(true),
    );
    expect(screen.getByRole("button", { name: /^Ajustes/ })).toHaveAccessibleName("Ajustes");
  });
});

/**
 * T14-02: lo que la ventana le quita al navegador que lleva dentro.
 *
 * jsdom no tiene menú de contexto ni recarga: aquí solo se ve si el evento se cancela y qué se
 * pide a Rust. Que no se abra el menú de WebView2 ni se recargue la ventana, con el ratón y las
 * teclas de verdad, lo mira `tools/prueba-en-marcha.mjs`.
 */
describe("el clic derecho y las teclas del navegador", () => {
  /** Lanza el evento y dice si alguien lo canceló. */
  const cancelado = (destino: Element, evento: Event) => !destino.dispatchEvent(evento);
  const clicDerecho = () => new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
  const tecla = (key: string, extra: KeyboardEventInit = {}) =>
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...extra });
  const pedidas = () => invoke.mock.calls.filter((c) => c[0] === "get_processes").length;

  it("el clic derecho se cancela fuera de un campo de texto, y dentro no", async () => {
    await montar();

    expect(cancelado(within(document.getElementById("sidebar")!).getByRole("heading", { name: "ProcessDevKill" }), clicDerecho())).toBe(
      true,
    );
    expect(cancelado(screen.getByRole("heading", { name: "Procesos" }), clicDerecho())).toBe(true);
    expect(cancelado(document.body, clicDerecho())).toBe(true);
    // Una casilla también es un `input`, pero no hay nada que pegar en ella.
    expect(cancelado(screen.getByLabelText("Seleccionar PID 100"), clicDerecho())).toBe(true);

    expect(cancelado(screen.getByRole("textbox", { name: "Buscar procesos" }), clicDerecho())).toBe(
      false,
    );
  });

  it("F5 y Ctrl+R refrescan la lista sin perder la búsqueda", async () => {
    const user = await montar();
    const buscador = screen.getByRole("textbox", { name: "Buscar procesos" });
    await user.type(buscador, "python");
    const antes = pedidas();

    await act(async () => {
      expect(cancelado(document.body, tecla("F5"))).toBe(true);
    });
    await waitFor(() => expect(pedidas()).toBe(antes + 1));

    await act(async () => {
      expect(cancelado(document.body, tecla("r", { ctrlKey: true }))).toBe(true);
    });
    await waitFor(() => expect(pedidas()).toBe(antes + 2));

    expect(buscador).toHaveValue("python");
  });

  it("una tecla mantenida no pide la lista en cada repetición", async () => {
    await montar();
    const antes = pedidas();

    await act(async () => {
      expect(cancelado(document.body, tecla("F5", { repeat: true }))).toBe(true);
    });
    expect(pedidas()).toBe(antes);
  });

  it("en Servicios, F5 relee los servicios", async () => {
    const user = await montar(LISTA, {
      get_services: [servicio({ name: "MySQL80" })],
      get_service_changes: [],
    });
    await user.click(screen.getByRole("button", { name: "Servicios" }));
    await screen.findByText("MySQL80");
    const leidos = () => invoke.mock.calls.filter((c) => c[0] === "get_services").length;
    const antes = leidos();

    await act(async () => {
      document.body.dispatchEvent(tecla("F5"));
    });
    await waitFor(() => expect(leidos()).toBe(antes + 1));
  });

  it("imprimir, buscar siguiente, el cursor de texto y el código fuente no hacen nada", async () => {
    await montar();

    for (const [key, extra] of [
      ["p", { ctrlKey: true }],
      ["g", { ctrlKey: true }],
      ["u", { ctrlKey: true }],
      ["F3", {}],
      ["F7", {}],
    ] as const) {
      expect(cancelado(document.body, tecla(key, extra)), key).toBe(true);
    }
    // Lo que no es del navegador pasa: escribir una «p» o una «r» no se cancela.
    expect(cancelado(document.body, tecla("p"))).toBe(false);
    expect(cancelado(document.body, tecla("r"))).toBe(false);
  });
});

/**
 * T14-24: Ajustes, partido en secciones que cuelgan de su botón en el sidebar.
 *
 * Era una sola página de 2.724 px. Lo que se mira aquí es que cada sección enseña lo suyo y nada
 * más; cuánto mide cada una lo mide `tools/auditoria-ui.mjs`.
 */
describe("las secciones de Ajustes", () => {
  const SECCIONES = ["General", "Sistema", "Vigilancia", "Automatismos", "Actualizaciones", "Acerca de"];
  const lista = () => document.getElementById("secciones-ajustes");
  const seccion = (nombre: string) => within(lista()!).getByRole("button", { name: nombre });
  /** Los títulos de grupo que hay pintados en la vista. */
  const grupos = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

  it("fuera de Ajustes no se ven; dentro, las seis, con «General» elegida", async () => {
    const user = await montar();
    expect(lista()).toBeNull();
    const ajustes = screen.getByRole("button", { name: "Ajustes" });
    expect(ajustes).toHaveAttribute("aria-expanded", "false");

    await user.click(ajustes);

    expect(ajustes).toHaveAttribute("aria-expanded", "true");
    expect(ajustes).toHaveAttribute("aria-controls", "secciones-ajustes");
    expect(within(lista()!).getAllByRole("button").map((b) => b.textContent)).toEqual(SECCIONES);
    expect(seccion("General")).toHaveAttribute("aria-current", "true");
    expect(grupos()).toEqual(["General"]);
  });

  it("cada sección enseña su grupo y solo ese", async () => {
    const user = await montar();
    await user.click(screen.getByRole("button", { name: "Ajustes" }));

    for (const nombre of SECCIONES) {
      await user.click(seccion(nombre));

      expect(grupos(), nombre).toEqual([nombre]);
      expect(seccion(nombre)).toHaveAttribute("aria-current", "true");
      expect(
        within(lista()!).getAllByRole("button").filter((b) => b.hasAttribute("aria-current")),
      ).toHaveLength(1);
    }
  });

  it("lo de una sección no está en otra", async () => {
    const user = await montar();
    await user.click(screen.getByRole("button", { name: "Ajustes" }));

    // En General está el idioma, y no el Auto-Kill…
    expect(screen.getByRole("radio", { name: "English" })).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: /Cerrar solos los procesos/ })).toBeNull();

    // …que está en Automatismos, donde no está el idioma.
    await user.click(seccion("Automatismos"));
    expect(screen.getByRole("switch", { name: /Cerrar solos los procesos/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "English" })).toBeNull();
  });

  it("al volver a Ajustes se está en la sección donde se dejó", async () => {
    const user = await montar();
    await user.click(screen.getByRole("button", { name: "Ajustes" }));
    await user.click(seccion("Vigilancia"));

    await user.click(screen.getByRole("button", { name: "Historial" }));
    expect(lista()).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ajustes" }));

    expect(grupos()).toEqual(["Vigilancia"]);
  });

  it("lo escrito a medias en un campo sigue ahí al pasar por otra sección", async () => {
    const user = await montar();
    await user.click(screen.getByRole("button", { name: "Ajustes" }));
    await user.click(seccion("Vigilancia"));
    const campo = () => screen.getByPlaceholderText("nombre del ejecutable");
    await user.type(campo(), "mi-proceso");

    await user.click(seccion("General"));
    await user.click(seccion("Vigilancia"));

    expect(campo()).toHaveValue("mi-proceso");
  });

  it("el aviso de administrador lleva a Sistema, con el foco en su apartado", async () => {
    const user = await montar(LISTA, { get_elevation: false });
    await user.click(screen.getByRole("button", { name: "Ajustes" }));
    await user.click(seccion("Acerca de"));
    await user.click(screen.getByRole("button", { name: /^Procesos/ }));

    await user.click(await screen.findByRole("button", { name: /Sin modo administrador/ }));

    expect(grupos()).toEqual(["Sistema"]);
    expect(seccion("Sistema")).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("heading", { level: 4, name: /administrador/i })).toHaveFocus();
  });
});

/**
 * T14-14: Supr sobre una fila pregunta antes de cerrar.
 *
 * Lo decidió el usuario el 2026-10-05. El botón Kill sigue cerrando sin preguntar; la tecla, no.
 */
describe("Supr sobre una fila", () => {
  const cierres = () => invoke.mock.calls.filter((c) => c[0] === "kill_processes");
  const fila = (pid: number) => screen.getByLabelText(`Seleccionar PID ${pid}`).closest("tr")!;

  it("abre la confirmación con el nombre y el PID, y no cierra hasta que se confirma", async () => {
    const user = await montar();
    act(() => fila(100).focus());

    await user.keyboard("{Delete}");

    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Cerrar 1 proceso");
    expect(dialogo).toHaveTextContent("node.exe (PID 100)");
    expect(cierres()).toHaveLength(0);

    await user.click(within(dialogo).getByRole("button", { name: "Cerrar proceso" }));

    await waitFor(() => expect(cierres()).toHaveLength(1));
    expect(cierres()[0][1]).toEqual({ pids: [100] });
  });

  it("cancelar no cierra nada", async () => {
    const user = await montar();
    act(() => fila(100).focus());

    await user.keyboard("{Delete}");
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(cierres()).toHaveLength(0);
  });

  it("el botón Kill sigue cerrando sin preguntar", async () => {
    const user = await montar();

    await user.click(screen.getByRole("button", { name: "Kill node.exe, PID 100" }));

    await waitFor(() => expect(cierres()).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  /**
   * T14-32: con once `node.exe`, «node.exe (PID 100)» no dice cuál se cierra. El diálogo y el
   * aviso nombran la carpeta, que es lo que el usuario leyó en la fila.
   */
  it("el diálogo y el aviso nombran la carpeta del proyecto", async () => {
    const conCarpeta = [proceso({ pid: 100, script: "vite", project: "mi-web", ports: [5173] })];
    const user = await montar(conCarpeta, {
      kill_processes: [{ pid: 100, name: "node.exe", killed: true, error: null, freedPorts: [5173] }],
    });
    act(() => fila(100).focus());

    await user.keyboard("{Delete}");
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo).toHaveTextContent("node.exe de mi-web (PID 100)");

    await user.click(within(dialogo).getByRole("button", { name: "Cerrar proceso" }));
    expect(await screen.findByText("node.exe de mi-web cerrado")).toBeInTheDocument();
  });
});

/** T14-37: F6 salta entre el sidebar, la cabecera y la tabla, como en el Explorador. */
describe("F6 entre zonas", () => {
  it("recorre sidebar, buscador y fila activa, y Mayús+F6 vuelve", async () => {
    const user = await montar();

    await user.keyboard("{F6}");
    expect(document.activeElement).toHaveAttribute("aria-current", "page");
    expect(document.activeElement?.closest("aside")).not.toBeNull();

    await user.keyboard("{F6}");
    expect(buscador()).toHaveFocus();

    await user.keyboard("{F6}");
    expect(document.activeElement?.tagName).toBe("TR");
    expect(document.activeElement).toHaveAttribute("tabindex", "0");

    await user.keyboard("{Shift>}{F6}{/Shift}");
    expect(buscador()).toHaveFocus();
  });
});

/** T14-37: en una ventana estrecha el sidebar se abre con ☰ y se cierra con Escape o al elegir. */
describe("el sidebar en una ventana estrecha", () => {
  it("☰ lo abre con el foco en la vista elegida, y Escape lo cierra devolviendo el foco al ☰", async () => {
    const user = await montar();
    const menu = () => screen.getByRole("button", { name: "Abrir el menú" });
    window.matchMedia = ((q: string) => ({ matches: q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;

    expect(menu()).toHaveAttribute("aria-expanded", "false");
    await user.click(menu());
    expect(menu()).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(document.activeElement).toHaveAttribute("aria-current", "page"));

    await user.keyboard("{Escape}");
    expect(menu()).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(menu()).toHaveFocus());

    await user.click(menu());
    await user.click(screen.getByRole("button", { name: /^Historial/ }));
    expect(menu()).toHaveAttribute("aria-expanded", "false");
  });
});
