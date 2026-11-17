import { createContext, useContext, useEffect } from "react";
import type { ReactNode } from "react";
import type {
  KillSource,
  Language,
  Runtime,
  ServiceFamily,
  ServiceState,
  StartType,
  Theme,
} from "./types";
import type { SortKey } from "./lib/sort";

/**
 * Los textos de la ventana, en los dos idiomas.
 *
 * **El español es el original y el inglés se deriva de él**: `es` se escribe primero, `Catalogo`
 * es literalmente `typeof es`, y `en` se declara de ese tipo. Una clave que se añada al español y
 * se olvide en inglés **no compila**, y una que sobre en inglés tampoco. Es la misma garantía que
 * da `textos.rs` en Rust con su `struct` de dos constantes, y por el mismo motivo: un mapa de
 * claves daría `undefined` en tiempo de ejecución, que es enterarse cuando ya lo ve el usuario.
 *
 * Las frases con número son **funciones**, no plantillas: «1 cierre registrado» y «3 cierres
 * registrados» cambian la frase entera, no solo el sustantivo. Ese descuido ya salió tres veces en
 * este proyecto —«Se terminarán los 1 procesos», «1 cierre registrados» y «1 procesos Node
 * cerrados»—, así que aquí el plural se resuelve donde se escribe el texto.
 *
 * El contexto arranca **con el catálogo español por defecto**, y eso es lo que permite que las 175
 * pruebas que ya existían sigan pasando sin envolver nada: un componente renderizado suelto habla
 * español, igual que antes. Las cadenas españolas se copiaron aquí **carácter a carácter** por esa
 * misma razón.
 */

// ---------------------------------------------------------------- texto rico ---

/**
 * Texto con dos marcas: `**negrita**` y `` `código` ``.
 *
 * La alternativa era guardar JSX en el catálogo, y entonces cada párrafo con un `<strong>` dentro
 * habría que escribirlo con su marcado **dos veces**, una por idioma. Con las marcas, el catálogo
 * son cadenas puras —fáciles de comparar entre idiomas de un vistazo— y el marcado vive en un solo
 * sitio, `Rico`. Los `<strong>` de esta app no son adorno: llevan los avisos que no se pueden
 * pasar por alto («sin pedir confirmación», «Ningún proceso se ha cerrado»), así que perderlos
 * para simplificar no era una opción.
 */
export type Rico = string;

const MARCAS = /(\*\*[^*]+\*\*|`[^`]+`)/g;

/** Pinta un [`Rico`] resolviendo sus marcas. Fuera de ellas, el texto va tal cual. */
export function Marcado({ texto }: { texto: Rico }): ReactNode {
  return texto.split(MARCAS).map((trozo, i) => {
    if (trozo.startsWith("**") && trozo.endsWith("**")) {
      return (
        <strong key={i} className="font-medium text-foreground">
          {trozo.slice(2, -2)}
        </strong>
      );
    }
    if (trozo.startsWith("`") && trozo.endsWith("`")) {
      return (
        <code key={i} className="text-foreground">
          {trozo.slice(1, -1)}
        </code>
      );
    }
    return trozo;
  });
}

// ------------------------------------------------------------------ catálogo ---

/** Lista de puertos tal como se lee: «3000» o «3000, 5173». */
const puertos = (lista: number[]) => lista.join(", ");

/**
 * Nombres unidos como se dicen: «A», «A y B», «A, B y C» (y en inglés, «A, B, and C»). Con comas
 * a secas, «sigue corriendo A, B» se leía como dos frases cortadas (T12-34).
 */
const unir = (lista: string[], idioma: Language) =>
  new Intl.ListFormat(idioma, { type: "conjunction" }).format(lista);

export const es = {
  /**
   * Rótulo del selector de idioma. Va en los dos idiomas a la vez **en las dos entradas**, y no es
   * un descuido: quien abra la app y no entienda la mitad tiene que poder encontrar dónde se
   * cambia sin adivinar.
   */
  idioma: {
    titulo: "Idioma / Language",
    descripcion:
      "Cambia la ventana, el menú de la bandeja y las notificaciones de Windows. No hace falta reiniciar.",
    nombres: { es: "Español", en: "English" } satisfies Record<
      Language,
      string
    >,
  },

  /** Nombres de producto: no se traducen salvo «Otros», que sí es una palabra. */
  runtimes: {
    node: "Node.js",
    python: "Python",
    dotnet: ".NET",
    java: "Java",
    deno: "Deno",
    bun: "Bun",
    other: "Otros",
  } satisfies Record<Runtime, string>,

  origenes: {
    window: "Ventana",
    tray: "Bandeja",
    // No la combinación: desde el Tier 11 se elige en Ajustes, y el Historial seguiría diciendo
    // «Ctrl+Alt+K» con otra puesta (T12-34).
    hotkey: "Atajo",
    auto: "Auto-Kill",
  } satisfies Record<KillSource, string>,

  temas: {
    system: "Sistema",
    light: "Claro",
    dark: "Oscuro",
  } satisfies Record<Theme, string>,

  /** Encabezados de la tabla de procesos, uno por columna ordenable. */
  columnas: {
    name: "Proceso",
    port: "Puerto",
    pid: "PID",
    cpu: "CPU",
    memoryMb: "RAM",
    runTimeSecs: "Activo",
  } satisfies Record<SortKey, string>,

  sidebar: {
    subtitulo: "Gestor de procesos",
    procesos: "Procesos",
    todos: "Todos",
    servicios: "Servicios",
    historial: "Historial",
    ajustes: "Ajustes",
    /** Lo que dice la marca de «Ajustes» mientras hay una versión esperando (T14-12). */
    hayVersionNueva: "hay una versión nueva",
    autoRefresco: "Auto-refresco",
    /**
     * El aviso de que la app corre sin permisos de administrador, en el hueco bajo la navegación.
     *
     * Dice **qué** falta y no solo que falta algo: «sin administrador» a secas suena a error, y la
     * app funciona entera; lo que no ve son dos cosas concretas. El resto está en Ajustes, adonde
     * lleva el aviso.
     */
    /** El ☰ que abre el sidebar en una ventana estrecha (T14-37). */
    abrirMenu: "Abrir el menú",
    sinAdmin: {
      titulo: "Sin modo administrador",
      detalle: "No se ve la RAM de los servicios ni el detalle de algunos procesos.",
      /** Solo para el lector de pantalla: a la vista, que es un botón lo dice el cursor. */
      destino: "Ver en Ajustes",
      /** La equis que lo aparta (T14-28), y su `title`, que dice cómo volver a verlo. */
      ocultar: "Ocultar el aviso",
      ocultarTitulo: "Ocultar el aviso. Se vuelve a enseñar en Ajustes, en «Sistema».",
    },
  },

  medidor: {
    titulo: "Tu entorno",
    enPausa: "En pausa",
    midiendo: "Midiendo…",
    equipo: "Equipo",
    tituloCpu: (dev: string, total: string) =>
      `Tus procesos vigilados usan el ${dev} de la CPU. El equipo entero, el ${total}.`,
    tituloRam: (dev: string, usada: string, instalada: string) =>
      `Tus procesos vigilados usan ${dev}. El equipo entero, ${usada} de los ${instalada} instalados.`,
  },

  cabecera: {
    buscarPlaceholder: "Buscar por nombre, script, carpeta, PID o puerto…",
    buscarLabel: "Buscar procesos",
    enLaLista: (n: number): string =>
      n === 1 ? "1 proceso en la lista" : `${n} procesos en la lista`,
    /** El recuento a la vista, solo con la lista filtrada (T14-35). */
    deTotal: (n: number, total: number) => `${n} de ${total}`,
    refrescar: "Refrescar",
    /** El `title` del Refrescar en icono, cuando la lista ya se refresca sola (Tier 11, E). */
    refrescarTitulo: (cada: string): string =>
      `Refrescar ahora. La lista ya se refresca sola cada ${cada}.`,
    borrarBusqueda: "Borrar la búsqueda",
    nukeAll: "Nuke All",
    /**
     * Nuke All con un filtro o una búsqueda puestos (Tier 11, D3). Decía «Nuke All» igual, y lo que
     * cerraba era **la lista filtrada**: el rótulo prometía más de lo que hacía, al revés de lo
     * peligroso, pero había que ir al diálogo para saberlo. «Nuke» se queda en inglés, como Kill.
     */
    nukeFiltrados: "Nuke filtrados",
    nukeFiltradosLabel: (n: number): string =>
      n === 1
        ? "Nuke filtrados: cerrar el proceso de la lista filtrada"
        : `Nuke filtrados: cerrar los ${n} procesos de la lista filtrada`,
  },

  /**
   * La barra de la selección (Tier 11, D7): cuántos, cerrarlos y deshacer la selección.
   *
   * Hasta aquí seleccionar cambiaba el Nuke All de la cabecera por «Matar 3», y no había forma de
   * soltar la selección salvo desmarcar una a una.
   */
  seleccion: {
    recuento: (n: number): string =>
      n === 1 ? "1 seleccionado" : `${n} seleccionados`,
    cerrar: "Cerrar",
    cerrarLabel: (n: number): string =>
      n === 1 ? "Cerrar el proceso seleccionado" : `Cerrar los ${n} procesos seleccionados`,
    quitar: "Quitar selección",
  },

  vacio: {
    sinCoincidencias: "Ningún proceso coincide con el filtro.",
    /** Quita la búsqueda y el filtro de runtime a la vez: la salida del vacío (Tier 11, E). */
    quitarFiltro: "Quitar filtro",
    sinProcesos: "No hay procesos de desarrollo activos.",
    sugerencia:
      "Node, Python, .NET, Java, Deno y Bun se vigilan siempre. Si trabajas con otros —`docker`, `go`, `php`—, añádelos en Ajustes." as Rico,
    boton: "Añadir procesos vigilados",
    /**
     * Una búsqueda de puerto sin filas, cuando alguien lo tiene (T14-34): un programa que no se
     * vigila, o uno vigilado que el filtro de runtime deja fuera.
     */
    puertoNoVigilado: (puerto: number, nombre: string, pid: number) =>
      `El puerto ${puerto} lo tiene ${nombre} (PID ${pid}), que la app no vigila.`,
    puertoFueraDelFiltro: (puerto: number, nombre: string, pid: number) =>
      `El puerto ${puerto} lo tiene ${nombre} (PID ${pid}), que el filtro deja fuera.`,
    vigilar: (nombre: string) => `Vigilar ${nombre}`,
  },

  tabla: {
    caption: "Procesos de desarrollo activos",
    seleccionarTodos: "Seleccionar todos",
    seleccionarPid: (pid: number) => `Seleccionar PID ${pid}`,
    acciones: "Acciones",
    zombi: "Zombi",
    zombiTitulo: (parado: string, lista: number[]) =>
      `Sin actividad desde hace ${parado}, y sigue ocupando ${
        lista.length === 1 ? "el puerto" : "los puertos"
      } ${puertos(lista)}`,
    kill: "Kill",
    /**
     * Empieza por **«Kill»**, la palabra que se ve (Tier 11, B5; WCAG 2.5.3). Decía «Cerrar …», y
     * quien maneja el equipo por voz dice lo que lee: «clic en Kill» no encontraba el botón. Es el
     * criterio que ya seguían los dos «Añadir» de Ajustes. En inglés sale igual.
     */
    //
    // Con la carpeta del proyecto cuando la hay (T14-32): con once filas llamadas `node.exe`, el
    // nombre y el PID no dicen cuál se cierra. Igual en el diálogo de Supr y en el aviso.
    killLabel: (name: string, pid: number, proyecto?: string | null) =>
      proyecto ? `Kill ${name} de ${proyecto}, PID ${pid}` : `Kill ${name}, PID ${pid}`,
    /** «Cerrar» y no «Matar» (Tier 11, D3): Kill y Nuke All en inglés; todo lo demás, «cerrar». */
    cerrarProceso: "Cerrar proceso",
    protegido: "Protegido",
    /** Va en el `title` del candado y en el del Kill apagado: dice qué lo frena y cómo quitarlo. */
    protegidoTitulo:
      "Protegido: ni Kill, ni Nuke All, ni la bandeja, ni el atajo, ni el Auto-Kill lo cierran. Se quita desde el menú de la fila o en Ajustes.",
    proteger: (clave: string) => `Proteger «${clave}»`,
    desproteger: (clave: string) => `Dejar de proteger «${clave}»`,
    copiarPid: "Copiar PID",
    copiarNombre: "Copiar nombre",
    copiarPuertos: (n: number): string =>
      n === 1 ? "Copiar puerto" : "Copiar puertos",
    copiarUrl: (url: string) => `Copiar ${url}`,
    /** La entrada que abre el puerto en el navegador (T14-09). */
    abrirUrl: (url: string) => `Abrir ${url}`,
    /** La carpeta del proyecto, en el Explorador (T14-10). */
    abrirCarpeta: (proyecto: string) => `Abrir la carpeta «${proyecto}»`,
    /** La misma entrada, apagada: sin carpeta, casi siempre porque el proceso corre elevado. */
    sinCarpeta: "Abrir la carpeta (Windows no deja leerla)",
    /** El «⋯» de la fila: abre su menú. Con el nombre y el PID, como Kill, para saber de qué fila. */
    masAcciones: (name: string, pid: number) => `Más acciones de ${name}, PID ${pid}`,
    masAccionesTitulo: "Más acciones (o clic derecho en la fila)",
    /** Lo que se nombra en el toast «Copiado: …» al copiar los puertos de una fila. */
    quePuertos: (lista: number[]): string =>
      lista.length === 1 ? `puerto ${lista[0]}` : `puertos ${puertos(lista)}`,
    /**
     * Cómo se anuncia una fila al llegar a ella con las flechas (T14-14): lo que la identifica y
     * nada más. Sin esto el lector leía la fila entera, con «Seleccionar PID» y «Kill» dentro.
     */
    filaLabel: (nombre: string, detalle: string, lista: number[], pid: number, protegido: boolean) =>
      [
        nombre,
        detalle,
        lista.length === 0 ? "sin puerto" : lista.length === 1 ? `puerto ${lista[0]}` : `puertos ${puertos(lista)}`,
        `PID ${pid}`,
        protegido ? "protegido" : "",
      ]
        .filter(Boolean)
        .join(", "),
    /** Las teclas de la tabla, para el lector de pantalla: van detrás de su título. */
    teclas: "Flechas para moverse por las filas, Espacio para marcar y Supr para cerrar.",
    /** El `title` de la celda de puertos cuando hay más de los que se ven (T14-06). */
    todosLosPuertos: (lista: number[]) => `Puertos ${puertos(lista)}`,
    /**
     * La primera línea del menú de una fila (T14-17): el PID y el tiempo activo, que con zoom
     * dejan de tener columna.
     */
    ficha: (pid: number, activo: string) => `PID ${pid} · activo ${activo}`,
  },

  servicios: {
    titulo: "Servicios de desarrollo",
    cargando: "Leyendo los servicios…",
    /**
     * Una línea (Tier 11, D1). Lo que pide permisos de administrador y por qué va aparte, en el
     * desplegable de `porQueAdmin`: se lee una vez, no en cada visita a la vista.
     */
    descripcion:
      "Los que arrancan con Windows sin que se note." as Rico,
    /** En un desplegable bajo la descripción (Tier 11, D1): se lee una vez, no en cada visita. */
    porQueAdmin: "¿Por qué pide administrador?",
    porQueAdminDetalle:
      "Windows solo deja tocar un servicio con permisos de administrador. Si la app no corre como administrador, arrancar, detener o cambiar el arranque saca el aviso de UAC **solo para esa acción**. El tipo de arranque sobrevive al reinicio, así que cada cambio queda anotado abajo para poder deshacerlo." as Rico,
    recuento: (n: number) => (n === 1 ? "1 servicio" : `${n} servicios`),
    vacio: "No se ha encontrado ningún servicio de desarrollo.",
    vacioDetalle:
      "Se buscan SQL Server, PostgreSQL, MySQL, MongoDB, Redis, Docker e IIS. Si usas otro, añádelo en Ajustes." as Rico,
    irAAjustes: "Añadir servicios vigilados",
    caption:
      "Servicios de desarrollo instalados, los que están corriendo primero",
    columnas: {
      servicio: "Servicio",
      estado: "Estado",
      arranque: "Arranque",
      ram: "RAM",
      puertos: "Puertos",
      acciones: "Acciones",
    },
    estados: {
      running: "Corriendo",
      stopped: "Parado",
      pending: "Cambiando…",
    } satisfies Record<ServiceState, string>,
    arranques: {
      boot: "Arranque del sistema",
      system: "Inicio del sistema",
      automatic: "Automático",
      automaticDelayed: "Automático (retrasado)",
      manual: "Manual",
      disabled: "Deshabilitado",
      unknown: "Desconocido",
    } satisfies Record<StartType, string>,
    familias: {
      sqlServer: "SQL Server",
      postgres: "PostgreSQL",
      mySql: "MySQL",
      mongoDb: "MongoDB",
      redis: "Redis",
      docker: "Docker",
      iis: "IIS",
      other: "Otros",
    } satisfies Record<ServiceFamily, string>,
    /** Por qué la RAM sale casi siempre en blanco. Va como `title`, donde se busca. */
    ramDesconocida:
      "La RAM de un servicio solo se puede leer con permisos de administrador. La app puede arrancar con ellos desde Ajustes.",
    /** La app corre elevada y aun así no la pudo leer: no es cosa de permisos. */
    ramNoLeida: "No se pudo leer la RAM de este servicio.",
    /** El «—» de RAM y puertos de un servicio parado (Tier 11, D4): parado no ocupa ninguno. */
    parado: "Parado: no ocupa RAM ni puertos.",
    sinPuertos:
      "No escucha en ningún puerto TCP. Es normal: SQL Express, por ejemplo, viene con TCP/IP desactivado.",
    arrancaSolo: "Arranca con Windows",
    acciones: {
      arrancar: "Arrancar",
      detener: "Detener",
      /**
       * El nombre accesible lleva el servicio dentro.
       *
       * En una tabla hay un botón por fila, y «Detener» a secas se repite tantas veces como
       * servicios: para quien navega con lector de pantalla eso es una lista de botones idénticos.
       * Mismo arreglo que el de los dos «Añadir» de Ajustes.
       */
      arrancarLabel: (n: string) => `Arrancar ${n}`,
      detenerLabel: (n: string) => `Detener ${n}`,
      trabajando: "Esperando a Windows…",
      detenerTitulo: (n: string) => `Detener ${n}`,
      detenerMensaje: (n: string): string =>
        `Windows detendrá ${n}. Lo que esté usándolo en este momento —una conexión abierta, una consulta a medias— se corta. Se puede volver a arrancar desde aquí.`,
      detenerBoton: "Detener servicio",
      /**
       * Las dependencias se enseñan **antes** de detener, no después de fallar.
       *
       * Windows contesta `ERROR_DEPENDENT_SERVICES_RUNNING` y no toca nada; enterarse de eso
       * después de haber pasado por un UAC es la peor forma de descubrirlo.
       */
      dependientes: (nombres: string[]): string =>
        nombres.length === 1
          ? `Windows no lo detendrá mientras ${nombres[0]} siga corriendo. Detén ese primero.`
          : `Windows no lo detendrá mientras sigan corriendo estos: ${nombres.join(", ")}. Detén esos primero.`,
      pideAdmin:
        "Hará falta aprobar el aviso de administrador de Windows. Se eleva solo esta acción, y solo mientras dura.",
      arrancado: (n: string) => `${n} está corriendo.`,
      detenido: (n: string) => `${n} está parado.`,
      /** Ni «hecho» ni «falló»: el SCM aceptó y el servicio todavía está en ello. */
      enTransicion: (n: string) =>
        `${n} sigue cambiando de estado. Refresca dentro de unos segundos para ver en qué queda.`,
      bloqueado: (n: string, nombres: string[]): string =>
        `No se pudo detener ${n}: ${nombres.length === 1 ? "sigue" : "siguen"} corriendo ${unir(nombres, "es")}.`,
      rechazado: (n: string) =>
        `Windows no dejó completar la acción sobre ${n}.`,
    },
    arranque: {
      etiqueta: (n: string) => `Tipo de arranque de ${n}`,
      /** Para `boot` y `system`, que la app lee pero no pone. */
      noAjustable:
        "Este tipo de arranque es de controladores del sistema y no se cambia desde aquí.",
      titulo: (n: string) => `Cambiar el arranque de ${n}`,
      mensaje: (n: string, de: string, a: string): string =>
        `${n} pasará de «${de}» a «${a}».`,
      /**
       * **El aviso que hace distinta a esta acción de todas las demás de la app.**
       *
       * Todo lo que hace ProcessDevKill hasta aquí se deshace solo: un proceso cerrado vuelve la
       * próxima vez que se lanza. Esto no. Un servicio en «Deshabilitado» sigue deshabilitado
       * dentro de tres meses, cuando ya nadie recuerda que lo hizo esta app — así que se dice, y
       * se dice antes.
       */
      aviso:
        "**Este cambio sobrevive al reinicio** y lo hace en Windows, no dentro de la app. Queda anotado abajo para poder deshacerlo." as Rico,
      /**
       * El mismo aviso, para cuando lo que se pulsa es Deshacer.
       *
       * El de arriba dice «queda anotado abajo para poder deshacerlo», y al deshacer pasa lo
       * contrario: la entrada se va. Prometer un registro que no va a existir es pequeño, pero es
       * exactamente la clase de frase que enseña al usuario a no leer los avisos.
       */
      avisoDeshacer:
        "**Este cambio sobrevive al reinicio** y lo hace en Windows, no dentro de la app. El servicio vuelve a como estaba y sale de esta lista." as Rico,
      boton: "Cambiar arranque",
      hecho: (n: string, a: string) => `${n} queda en «${a}».`,
      rechazado: (n: string) => `Windows no dejó cambiar el arranque de ${n}.`,
      registroTitulo: "Cambios que ha hecho ProcessDevKill",
      registroDetalle:
        "Estos arranques los cambió la app y siguen así después de reiniciar. Deshacer devuelve cada uno a como estaba." as Rico,
      registroFila: (de: string, a: string) => `de «${de}» a «${a}»`,
      deshacer: "Deshacer",
      deshacerLabel: (n: string) => `Deshacer el cambio de arranque de ${n}`,
    },
  },

  historial: {
    vacio: "Todavía no se ha cerrado ningún proceso.",
    // La frase entera cambia de número, no solo el sustantivo: singularizar «cierre» y dejar
    // «registrados» daba «1 cierre registrados».
    recuento: (n: number): string =>
      n === 1 ? "1 cierre registrado" : `${n} cierres registrados`,
    vaciar: "Vaciar historial",
    caption: "Procesos cerrados, del más reciente al más antiguo",
    /** Para `Intl`: la hora relativa del historial («hace 5 minutos») sigue al idioma de la app. */
    locale: "es",
    /**
     * Una tanda de varios procesos cerrados por la misma acción (Tier 11, E). Visible, el número;
     * en el nombre accesible, también que fueron a la vez y de qué eran.
     */
    tanda: (n: number): string => `${n} procesos`,
    tandaSr: "cerrados a la vez",
    cuando: "Cuándo",
    proceso: "Proceso",
    pid: "PID",
    puertosLiberados: "Puertos liberados",
    origen: "Origen",
  },

  confirmar: {
    cancelar: "Cancelar",
    cerrarTitulo: (n: number) =>
      `Cerrar ${n} ${n === 1 ? "proceso" : "procesos"}`,
    cerrarMensaje: (n: number, ambito: string) =>
      `Se ${n === 1 ? "cerrará" : "cerrarán"} ${ambito}. ${
        n === 1 ? "El proceso se cierra" : "Los procesos se cierran"
      } de golpe, sin guardar nada. Esta acción no se puede deshacer.`,
    cerrarBoton: (n: number): string =>
      n === 1 ? "Cerrar proceso" : "Cerrar procesos",
    ambitoSeleccionados: (n: number): string =>
      n === 1 ? "el proceso seleccionado" : `los ${n} procesos seleccionados`,
    /** El proceso de una fila, cuando se cierra con Supr (T14-14), con su carpeta si la tiene (T14-32). */
    ambitoUno: (nombre: string, pid: number, proyecto?: string | null) =>
      proyecto ? `${nombre} de ${proyecto} (PID ${pid})` : `${nombre} (PID ${pid})`,
    ambitoTodos: "todos los procesos de desarrollo activos",
    ambitoFiltrados: "todos los procesos de la lista filtrada",
    /** Detrás de la lista del diálogo de un lote, cuando no caben todos (T14-07). */
    listaMas: (n: number): string => `y ${n} más`,
    /** Se añade al mensaje cuando el lote deja fuera a alguno: que no parezca que se olvidó. */
    protegidosFuera: (n: number): string =>
      n === 1
        ? "El proceso protegido de la lista no se toca."
        : `Los ${n} procesos protegidos de la lista no se tocan.`,
    vaciarTitulo: "Vaciar el historial",
    vaciarMensaje:
      "Se borrará el registro de procesos cerrados. No afecta a ningún proceso en ejecución.",
    vaciarBoton: "Vaciar",
  },

  avisos: {
    /** El nombre de la región de los avisos y el de su botón de cerrar (T14-15). */
    region: "Avisos",
    cerrar: "Cerrar aviso",
    ajustesNoGuardados: "No se pudieron guardar los ajustes",
    noSePudoCerrar: "No se pudo cerrar el proceso",
    /**
     * Se añade a un cierre fallido **solo si la app corre sin elevar**. Es el motivo más común y el
     * único que el usuario puede arreglar: Windows no deja a un proceso normal cerrar uno abierto
     * como administrador. Va como posibilidad y no como diagnóstico, porque también falla con un
     * proceso que acaba de morir por su cuenta.
     */
    quizaAdmin:
      "Si se abrió como administrador, la app necesita ese permiso para cerrarlo: ver Ajustes.",
    fallosParciales: (fallidos: number, total: number) =>
      `${fallidos} de ${total} no se pudieron cerrar`,
    cerradoUno: (name: string, proyecto?: string | null) =>
      proyecto ? `${name} de ${proyecto} cerrado` : `${name} cerrado`,
    cerradosVarios: (n: number) => `${n} procesos cerrados`,
    puertosLiberados: (lista: number[]): string =>
      lista.length === 1
        ? `Puerto ${lista[0]} liberado`
        : `Puertos ${puertos(lista)} liberados`,
    copiado: (que: string) => `Copiado: ${que}`,
    noSePudoCopiar: (e: string) => `No se pudo copiar: ${e}`,
    noSePudoAbrir: (url: string, e: string) => `No se pudo abrir ${url}: ${e}`,
    historialNoVaciado: "No se pudo vaciar el historial",
    hayVersion: (version: string) => `ProcessDevKill v${version} disponible`,
    hayVersionComo: "Ábrelo en Ajustes para descargarlo e instalarlo.",
    irAAjustes: "Ajustes",
    rutaCopiada: "Ruta copiada",
    carpetaNoAbierta: "No se pudo abrir la carpeta",
    rutaNoCopiada: "No se pudo copiar la ruta",
    recursoNoAbierto: (nombre: string) => `No se pudo abrir ${nombre}`,
    navegadorNoAbierto: "No se pudo abrir el navegador",
    serviciosNoLeidos: "No se pudieron leer los servicios",
    protegido: (clave: string) => `«${clave}» protegido`,
    desprotegido: (clave: string) => `«${clave}» ya no está protegido`,
  },

  ajustes: {
    /** Los grupos de Ajustes (Tier 11, D2): diez secciones seguidas se leían como una lista. */
    grupos: {
      general: "General",
      /** El atajo global y los permisos de administrador: lo que la app le pide a Windows. */
      sistema: "Sistema",
      vigilancia: "Vigilancia",
      automatismos: "Automatismos",
    },
    apariencia: {
      titulo: "Apariencia",
      descripcion:
        "Con **Sistema**, la app cambia sola cuando Windows pasa de claro a oscuro." as Rico,
    },
    vigilados: {
      titulo: "Procesos vigilados",
      descripcion:
        "Node, Python, .NET, Java, Deno y Bun se vigilan siempre. Aquí puedes añadir otros ejecutables, como `docker`, `go` o `php`. Se compara el nombre exacto, sin la extensión." as Rico,
      placeholder: "nombre del ejecutable",
      anadir: "Añadir",
      /**
       * El nombre accesible del botón, que **no** es el texto que se ve.
       *
       * Hay dos botones «Añadir» en esta pantalla —procesos y servicios— y anunciados a secas son
       * indistinguibles para un lector de pantalla. Contiene la palabra visible, como pide el
       * criterio 2.5.3 de WCAG. Salió al añadir el segundo: cinco pruebas dejaron de saber cuál
       * pulsar, que es la misma duda que tendría una persona.
       */
      anadirLabel: "Añadir proceso vigilado",
      /** Al intentar añadir uno de `PROCESOS_CRITICOS` (`types.ts`); Rust tampoco lo vigilaría. */
      critico: (nombre: string) =>
        `${nombre} es un proceso de Windows: cerrarlo puede colgar el equipo o cerrar la sesión, así que no se vigila.`,
      quitar: (nombre: string) => `Quitar ${nombre}`,
    },
    servicios: {
      titulo: "Servicios vigilados",
      descripcion:
        "SQL Server, PostgreSQL, MySQL, MongoDB, Redis, Docker e IIS se vigilan siempre. Aquí puedes añadir otros por su **nombre de servicio**: el corto, como `MSSQL$SQLEXPRESS`, y no el que enseña Windows. Se compara exacto." as Rico,
      placeholder: "nombre del servicio",
      anadir: "Añadir",
      anadirLabel: "Añadir servicio vigilado",
      quitar: (nombre: string) => `Quitar ${nombre}`,
    },
    protegidos: {
      titulo: "Procesos protegidos",
      descripcion:
        "Lo que pongas aquí **no lo cierra nada** de la app: ni Kill, ni Nuke All, ni la bandeja, ni el atajo, ni el Auto-Kill. Vale el ejecutable (`node`), el script (`vite`) o la carpeta del proyecto (`mi-api`), exacto. También se protege desde el menú de cada fila. Si usas un programa en Java que no es de desarrollo —un juego, una aplicación de escritorio—, protégelo aquí: Java se vigila siempre." as Rico,
      placeholder: "ejecutable, script o carpeta",
      anadir: "Añadir",
      anadirLabel: "Añadir proceso protegido",
      quitar: (nombre: string) => `Quitar ${nombre}`,
    },
    autoKill: {
      titulo: "Auto-Kill por memoria",
      interruptor: "Cerrar solos los procesos que se pasen de RAM",
      detalle:
        "Vigila los procesos de la lista y cierra **sin pedir confirmación** el que supere el umbral. Pensado para fugas de memoria y watchers desbocados. Avisa por notificación y queda en el historial como **Auto-Kill**." as Rico,
      campoLabel: "Umbral de RAM en MB",
      unidad: (equivalencia: string | null, minimo: number) =>
        `MB por proceso${equivalencia ? ` (${equivalencia})` : ""}. Mínimo ${minimo} MB.`,
    },
    zombie: {
      titulo: "Zombie Finder",
      interruptor: "Resaltar los procesos olvidados",
      detalle:
        "Marca en la tabla los que llevan un rato sin consumir CPU **y siguen ocupando un puerto**: el servidor de la semana pasada que aún tiene cogido el 3000. No cierra nada, solo lo señala." as Rico,
      campoLabel: "Minutos sin actividad",
      unidad: (minimo: number) => `minutos parado. Mínimo ${minimo}.`,
    },
    actualizaciones: {
      titulo: "Actualizaciones",
      /** No dice «al arrancar»: desde T12-31 eso se puede apagar, y lo cuenta el interruptor. */
      descripcion:
        "Las versiones nuevas se publican en GitHub. Preguntar por ellas es lo **único** que la app consulta en la red, y solo descarga si lo confirmas." as Rico,
      alArrancar: "Buscar actualizaciones al arrancar",
      alArrancarDetalle:
        "Con esto apagado, la app no consulta nada por su cuenta: solo busca cuando pulsas el botón de abajo. En cada consulta GitHub ve tu IP, igual que al abrir su página." as Rico,
    },
    acercaDe: {
      titulo: "Acerca de",
      descripcion: (version: string) =>
        `ProcessDevKill${version} — software libre bajo **GPL-3.0**. Los componentes de terceros que la app empaqueta, con sus licencias, están en los avisos.` as Rico,
      licencia: "Licencia",
      avisos: "Avisos de terceros",
      repositorio: "Repositorio",
      apoyar: "Apoyar el proyecto",
      apoyarDetalle:
        "La app es gratis y lo seguirá siendo. Apoyarla es voluntario y no desbloquea nada.",
      logTitulo: "Registro de avisos",
      logDescripcion:
        "Cuando algo falla por dentro —guardar los ajustes, leer los puertos—, la app lo anota aquí. Es un archivo local: **no se envía a ninguna parte** y puedes borrarlo cuando quieras. Si abres un issue, adjuntarlo ayuda." as Rico,
      abrirCarpeta: "Abrir la carpeta",
      copiarRuta: "Copiar la ruta",
    },
    administrador: {
      titulo: "Permisos de administrador",
      estadoSi:
        "La app corre **como administrador**: ve la RAM de los servicios y el detalle de todos los procesos, y puede cerrarlos todos." as Rico,
      estadoNo:
        "La app corre **sin permisos de administrador**. Windows no le deja ver la RAM de los servicios, ni el script y la carpeta de los procesos abiertos como administrador —por ejemplo, desde una terminal elevada—, ni cerrarlos. Todo lo demás funciona igual." as Rico,
      reiniciar: "Reiniciar como administrador",
      interruptor: "Iniciar siempre como administrador",
      detalle:
        "Windows pedirá confirmación (**UAC**) cada vez que se abra la app. Si se cierra sin aprobarla, la app arranca igual, sin permisos. Se aplica desde el próximo arranque." as Rico,
      noSePudo: "No se pudo reiniciar como administrador",
      /** El interruptor que vuelve a enseñar el aviso del sidebar, si se ocultó (T14-28). */
      avisoInterruptor: "Avisar en el sidebar cuando corre sin permisos",
      avisoDetalle: "El recuadro de encima del medidor. Se oculta con su propia equis." as Rico,
    },
    alCerrar: {
      titulo: "Al cerrar la ventana",
      interruptor: "Dejarla en la bandeja en vez de cerrar la app",
      detalle:
        "Con esto activado, **el botón ✕** esconde la ventana y ProcessDevKill **sigue funcionando** en segundo plano: el Auto-Kill y el atajo global siguen vigilando. Para recuperarla, pulsa su icono en la bandeja; para salir del todo, **Salir** en el menú de ese icono." as Rico,
    },
    filtros: {
      titulo: "Filtros del sidebar",
      interruptor: "Mostrar siempre todos los runtimes, tengan procesos o no",
      detalle:
        "Sin esto, bajo **Procesos** solo salen los runtimes que tienen algún proceso, más el que tengas pulsado. Activado, salen siempre los siete, con su recuento a cero: así se ve de un vistazo qué se vigila. En una ventana pequeña, esa lista puede necesitar desplazarse." as Rico,
    },
    atajo: {
      titulo: "Atajo global",
      /** Va delante del `<kbd>`, que es estructura y se queda en el componente. */
      activar: "Activar",
      detalle:
        "Cierra **todos** los procesos vigilados que no estén protegidos, funcione o no la ventana. Es global: mientras esté activo, **ninguna otra app recibe esa combinación** —en los IDE de JetBrains, Ctrl+Alt+K es «Commit and Push»—. Queda registrado en el historial." as Rico,
      combinacion: "Combinación",
      doble: "Pedir dos pulsaciones",
      dobleDetalle:
        "La primera solo avisa de cuántos procesos caerían; la segunda, **dentro de 3 segundos**, los cierra. Sin esto, una pulsación suelta cierra todo sin preguntar." as Rico,
    },
  },

  actualizador: {
    buscar: "Buscar actualizaciones",
    alDia: "Ya tienes la última versión.",
    error: (mensaje: string) => `No se pudo comprobar: ${mensaje}`,
    hayVersion: "Hay una versión nueva:",
    notasLabel: "Novedades de la versión",
    instalar: "Descargar e instalar",
    comoInstala:
      "Se instala en silencio: la app se cierra, se actualiza y vuelve a abrirse sola. No hay que responder a ninguna ventana.",
    descargando: "Descargando…",
    progresoLabel: "Progreso de la descarga",
    instalando: "Instalando y reiniciando…",
  },

  error: {
    titulo: "La ventana ha fallado",
    // El `**…**` de aquí es el mismo que en el resto: lo que no se puede pasar por alto es que
    // esto no ha matado nada.
    cuerpo:
      "Algo se ha roto al pintar la interfaz. **Ningún proceso se ha cerrado** por esto, y tus ajustes y tu historial siguen en su sitio." as Rico,
    recargar: "Recargar la ventana",
  },
};

/** La forma del catálogo, derivada del español. El inglés tiene que encajar aquí exactamente. */
export type Catalogo = typeof es;

/**
 * El inglés, repasado en T12-35. **Una sola variante, en-US**, y cuatro reglas para que lo nuevo
 * no vuelva a mezclar estilos:
 *
 * - «license» y «canceled», no «licence» ni «cancelled»;
 * - coma antes del «and» o del «or» que cierra una lista de tres o más, que es además lo que
 *   escribe `Intl.ListFormat("en")` en `unir`: «A, B, and C»;
 * - el inciso va entre rayas **con espacios y sin coma detrás** (« — así — »). La raya pegada y
 *   seguida de coma («—así—,») es puntuación española;
 * - comillas tipográficas (“ ”) para citar, nunca rectas.
 */
export const en: Catalogo = {
  idioma: {
    titulo: "Idioma / Language",
    descripcion:
      "Changes the window, the tray menu, and Windows notifications. No restart needed.",
    nombres: { es: "Español", en: "English" },
  },

  runtimes: {
    node: "Node.js",
    python: "Python",
    dotnet: ".NET",
    java: "Java",
    deno: "Deno",
    bun: "Bun",
    other: "Other",
  },

  origenes: {
    window: "Window",
    tray: "Tray",
    hotkey: "Shortcut",
    auto: "Auto-Kill",
  },

  temas: {
    system: "System",
    light: "Light",
    dark: "Dark",
  },

  columnas: {
    name: "Process",
    port: "Port",
    pid: "PID",
    cpu: "CPU",
    memoryMb: "RAM",
    runTimeSecs: "Uptime",
  },

  sidebar: {
    subtitulo: "Process Manager",
    procesos: "Processes",
    todos: "All",
    servicios: "Services",
    historial: "History",
    ajustes: "Settings",
    hayVersionNueva: "new version available",
    autoRefresco: "Auto-refresh",
    abrirMenu: "Open the menu",
    sinAdmin: {
      titulo: "Not running as admin",
      detalle: "Service RAM and some process details are not visible.",
      destino: "View in Settings",
      ocultar: "Hide the notice",
      ocultarTitulo: "Hide the notice. You can bring it back in Settings, under “System”.",
    },
  },

  medidor: {
    titulo: "Your environment",
    enPausa: "Paused",
    midiendo: "Measuring…",
    equipo: "Machine",
    tituloCpu: (dev, total) =>
      `Your watched processes are using ${dev} of the CPU. The whole machine is using ${total}.`,
    tituloRam: (dev, usada, instalada) =>
      `Your watched processes are using ${dev}. The whole machine is using ${usada} of ${instalada} installed.`,
  },

  cabecera: {
    buscarPlaceholder: "Search by name, script, folder, PID, or port…",
    buscarLabel: "Search processes",
    enLaLista: (n) => (n === 1 ? "1 process listed" : `${n} processes listed`),
    deTotal: (n, total) => `${n} of ${total}`,
    refrescar: "Refresh",
    refrescarTitulo: (cada) => `Refresh now. The list already refreshes on its own every ${cada}.`,
    borrarBusqueda: "Clear search",
    nukeAll: "Nuke All",
    nukeFiltrados: "Nuke filtered",
    nukeFiltradosLabel: (n) =>
      n === 1
        ? "Nuke filtered: close the process in the filtered list"
        : `Nuke filtered: close the ${n} processes in the filtered list`,
  },

  seleccion: {
    recuento: (n) => (n === 1 ? "1 selected" : `${n} selected`),
    cerrar: "Close",
    cerrarLabel: (n) =>
      n === 1 ? "Close the selected process" : `Close the ${n} selected processes`,
    quitar: "Clear selection",
  },

  vacio: {
    sinCoincidencias: "No processes match the filter.",
    quitarFiltro: "Clear filter",
    sinProcesos: "No development processes running.",
    sugerencia:
      "Node, Python, .NET, Java, Deno, and Bun are always watched. If you work with others — `docker`, `go`, `php` — add them in Settings.",
    boton: "Add watched processes",
    puertoNoVigilado: (puerto, nombre, pid) =>
      `Port ${puerto} is held by ${nombre} (PID ${pid}), which the app does not watch.`,
    puertoFueraDelFiltro: (puerto, nombre, pid) =>
      `Port ${puerto} is held by ${nombre} (PID ${pid}), which the filter leaves out.`,
    vigilar: (nombre) => `Watch ${nombre}`,
  },

  tabla: {
    caption: "Active development processes",
    seleccionarTodos: "Select all",
    seleccionarPid: (pid) => `Select PID ${pid}`,
    acciones: "Actions",
    zombi: "Zombie",
    zombiTitulo: (parado, lista) =>
      `Idle for ${parado}, and still holding ${
        lista.length === 1 ? "port" : "ports"
      } ${puertos(lista)}`,
    kill: "Kill",
    killLabel: (name, pid, proyecto) =>
      proyecto ? `Kill ${name} in ${proyecto}, PID ${pid}` : `Kill ${name}, PID ${pid}`,
    cerrarProceso: "Close process",
    protegido: "Protected",
    protegidoTitulo:
      "Protected: Kill, Nuke All, the tray, the shortcut, and Auto-Kill all leave it alone. Unprotect it from the row menu or in Settings.",
    proteger: (clave) => `Protect “${clave}”`,
    desproteger: (clave) => `Unprotect “${clave}”`,
    copiarPid: "Copy PID",
    copiarNombre: "Copy name",
    copiarPuertos: (n) => (n === 1 ? "Copy port" : "Copy ports"),
    copiarUrl: (url) => `Copy ${url}`,
    abrirUrl: (url) => `Open ${url}`,
    abrirCarpeta: (proyecto) => `Open the “${proyecto}” folder`,
    sinCarpeta: "Open the folder (Windows does not allow reading it)",
    masAcciones: (name, pid) => `More actions for ${name}, PID ${pid}`,
    masAccionesTitulo: "More actions (or right-click the row)",
    filaLabel: (nombre, detalle, lista, pid, protegido) =>
      [
        nombre,
        detalle,
        lista.length === 0 ? "no port" : lista.length === 1 ? `port ${lista[0]}` : `ports ${puertos(lista)}`,
        `PID ${pid}`,
        protegido ? "protected" : "",
      ]
        .filter(Boolean)
        .join(", "),
    teclas: "Arrow keys to move through the rows, Space to select, and Delete to close.",
    todosLosPuertos: (lista) => `Ports ${puertos(lista)}`,
    ficha: (pid, activo) => `PID ${pid} · up ${activo}`,
    quePuertos: (lista) =>
      lista.length === 1 ? `port ${lista[0]}` : `ports ${puertos(lista)}`,
  },

  servicios: {
    titulo: "Development services",
    cargando: "Reading the services…",
    descripcion:
      "The ones that start with Windows without you noticing.",
    porQueAdmin: "Why does it ask for administrator rights?",
    porQueAdminDetalle:
      "Windows only lets administrators control a service. If the app is not running as administrator, starting, stopping, or changing the startup type brings up the UAC prompt **for that action only**. The startup type survives a reboot, so every change is recorded below, where you can undo it.",
    recuento: (n) => (n === 1 ? "1 service" : `${n} services`),
    vacio: "No development services found.",
    vacioDetalle:
      "The app looks for SQL Server, PostgreSQL, MySQL, MongoDB, Redis, Docker, and IIS. If you use something else, add it in Settings.",
    irAAjustes: "Add watched services",
    caption: "Installed development services, running ones first",
    columnas: {
      servicio: "Service",
      estado: "State",
      arranque: "Startup",
      ram: "RAM",
      puertos: "Ports",
      acciones: "Actions",
    },
    estados: {
      running: "Running",
      stopped: "Stopped",
      pending: "Changing…",
    },
    arranques: {
      boot: "Boot start",
      system: "System start",
      automatic: "Automatic",
      automaticDelayed: "Automatic (delayed)",
      manual: "Manual",
      disabled: "Disabled",
      unknown: "Unknown",
    },
    familias: {
      sqlServer: "SQL Server",
      postgres: "PostgreSQL",
      mySql: "MySQL",
      mongoDb: "MongoDB",
      redis: "Redis",
      docker: "Docker",
      iis: "IIS",
      other: "Other",
    },
    ramDesconocida:
      "A service's RAM can only be read with administrator rights. You can have the app start with them in Settings.",
    ramNoLeida: "This service's RAM could not be read.",
    parado: "Stopped: it uses no RAM or ports.",
    sinPuertos:
      "It is not listening on any TCP port. That is normal: SQL Express, for example, ships with TCP/IP disabled.",
    arrancaSolo: "Starts with Windows",
    acciones: {
      arrancar: "Start",
      detener: "Stop",
      arrancarLabel: (n) => `Start ${n}`,
      detenerLabel: (n) => `Stop ${n}`,
      trabajando: "Waiting for Windows…",
      detenerTitulo: (n) => `Stop ${n}`,
      detenerMensaje: (n) =>
        `Windows will stop ${n}. Anything using it right now — an open connection, a query in progress — will be cut off. You can start it again from here.`,
      detenerBoton: "Stop service",
      dependientes: (nombres) =>
        nombres.length === 1
          ? `Windows will not stop it while ${nombres[0]} is still running. Stop that one first.`
          : `Windows will not stop it while these are still running: ${nombres.join(", ")}. Stop those first.`,
      pideAdmin:
        "You will need to approve the Windows administrator prompt. Only this action runs elevated, and only for as long as it takes.",
      arrancado: (n) => `${n} is running.`,
      detenido: (n) => `${n} is stopped.`,
      enTransicion: (n) =>
        `${n} is still changing state. Refresh in a few seconds to see where it ends up.`,
      bloqueado: (n, nombres) =>
        `${n} could not be stopped: ${unir(nombres, "en")} ${nombres.length === 1 ? "is" : "are"} still running.`,
      rechazado: (n) => `Windows did not allow the action on ${n}.`,
    },
    arranque: {
      etiqueta: (n) => `Startup type for ${n}`,
      noAjustable:
        "This startup type belongs to system drivers and cannot be changed from here.",
      titulo: (n) => `Change the startup type of ${n}`,
      mensaje: (n, de, a) => `${n} will go from “${de}” to “${a}”.`,
      aviso:
        "**This change survives a reboot** and it happens in Windows, not inside the app. It is recorded below so you can undo it.",
      avisoDeshacer:
        "**This change survives a reboot** and it happens in Windows, not inside the app. The service goes back to how it was and leaves this list.",
      boton: "Change startup",
      hecho: (n, a) => `${n} is now set to “${a}”.`,
      rechazado: (n) => `Windows did not allow the startup type of ${n} to be changed.`,
      registroTitulo: "Changes made by ProcessDevKill",
      registroDetalle:
        "The app changed these startup types, and they stay that way after a reboot. Undo puts each one back the way it was.",
      registroFila: (de, a) => `from “${de}” to “${a}”`,
      deshacer: "Undo",
      deshacerLabel: (n) => `Undo the startup change for ${n}`,
    },
  },

  historial: {
    vacio: "No processes have been closed yet.",
    // «closes» como sustantivo contable no se dice: lo que se cuenta son procesos cerrados.
    recuento: (n) => (n === 1 ? "1 closed process" : `${n} closed processes`),
    vaciar: "Clear history",
    caption: "Closed processes, newest first",
    locale: "en",
    tanda: (n) => `${n} processes`,
    tandaSr: "closed together",
    cuando: "When",
    proceso: "Process",
    pid: "PID",
    puertosLiberados: "Freed ports",
    origen: "Source",
  },

  confirmar: {
    cancelar: "Cancel",
    cerrarTitulo: (n) => `Close ${n} ${n === 1 ? "process" : "processes"}`,
    // «This will close …» y no el ámbito de primero: en inglés el ámbito empieza por minúscula
    // («the selected process»), y abrir la frase con él la deja mal escrita. «Immediately» y no
    // «at once», que también se lee como «todos a la vez».
    cerrarMensaje: (n, ambito) =>
      `This will close ${ambito}. ${
        n === 1 ? "The process is closed" : "The processes are closed"
      } immediately, without saving anything. This action cannot be undone.`,
    cerrarBoton: (n) => (n === 1 ? "Close process" : "Close processes"),
    ambitoSeleccionados: (n) =>
      n === 1 ? "the selected process" : `the ${n} selected processes`,
    ambitoUno: (nombre, pid, proyecto) =>
      proyecto ? `${nombre} in ${proyecto} (PID ${pid})` : `${nombre} (PID ${pid})`,
    ambitoTodos: "every active development process",
    ambitoFiltrados: "every process in the filtered list",
    listaMas: (n) => `and ${n} more`,
    protegidosFuera: (n) =>
      n === 1
        ? "The protected process in the list is left alone."
        : `The ${n} protected processes in the list are left alone.`,
    vaciarTitulo: "Clear the history",
    vaciarMensaje:
      "The record of closed processes will be deleted. This does not affect any running process.",
    vaciarBoton: "Clear",
  },

  avisos: {
    region: "Notifications",
    cerrar: "Close notification",
    ajustesNoGuardados: "Settings could not be saved",
    noSePudoCerrar: "The process could not be closed",
    quizaAdmin:
      "If it was opened as administrator, the app needs administrator rights to close it. See Settings.",
    fallosParciales: (fallidos, total) =>
      `${fallidos} of ${total} could not be closed`,
    cerradoUno: (name, proyecto) => (proyecto ? `${name} in ${proyecto} closed` : `${name} closed`),
    cerradosVarios: (n) => `${n} processes closed`,
    puertosLiberados: (lista) =>
      lista.length === 1
        ? `Port ${lista[0]} freed`
        : `Ports ${puertos(lista)} freed`,
    copiado: (que) => `Copied: ${que}`,
    noSePudoCopiar: (e) => `Could not copy: ${e}`,
    noSePudoAbrir: (url, e) => `Could not open ${url}: ${e}`,
    historialNoVaciado: "The history could not be cleared",
    hayVersion: (version) => `ProcessDevKill v${version} available`,
    hayVersionComo: "Go to Settings to download and install it.",
    irAAjustes: "Settings",
    rutaCopiada: "Path copied",
    carpetaNoAbierta: "Could not open the folder",
    rutaNoCopiada: "Could not copy the path",
    recursoNoAbierto: (nombre) => `Could not open ${nombre}`,
    navegadorNoAbierto: "Could not open the browser",
    serviciosNoLeidos: "The services could not be read",
    protegido: (clave) => `“${clave}” protected`,
    desprotegido: (clave) => `“${clave}” is no longer protected`,
  },

  ajustes: {
    grupos: {
      general: "General",
      sistema: "System",
      vigilancia: "Watching",
      automatismos: "Automation",
    },
    apariencia: {
      titulo: "Appearance",
      descripcion:
        "With **System**, the app follows Windows when it switches between light and dark.",
    },
    vigilados: {
      titulo: "Watched processes",
      descripcion:
        "Node, Python, .NET, Java, Deno, and Bun are always watched. Here you can add other executables, such as `docker`, `go`, or `php`. The name is matched exactly, without the extension.",
      placeholder: "executable name",
      anadir: "Add",
      anadirLabel: "Add watched process",
      critico: (nombre) =>
        `${nombre} is part of Windows: closing it can freeze the computer or end your session, so it is not watched.`,
      quitar: (nombre) => `Remove ${nombre}`,
    },
    servicios: {
      titulo: "Watched services",
      descripcion:
        "SQL Server, PostgreSQL, MySQL, MongoDB, Redis, Docker, and IIS are always watched. Here you can add others by their **service name**: the short one, like `MSSQL$SQLEXPRESS`, not the one Windows displays. It is matched exactly.",
      placeholder: "service name",
      anadir: "Add",
      anadirLabel: "Add watched service",
      quitar: (nombre) => `Remove ${nombre}`,
    },
    protegidos: {
      titulo: "Protected processes",
      descripcion:
        "Anything you add here is **never closed by the app**: not by Kill, Nuke All, the tray, the shortcut, or Auto-Kill. It can be the executable (`node`), the script (`vite`), or the project folder (`my-api`), matched exactly. You can also protect a process from its row menu. If you run a Java program that is not for development — a game, a desktop app — protect it here: Java is always watched.",
      placeholder: "executable, script, or folder",
      anadir: "Add",
      anadirLabel: "Add protected process",
      quitar: (nombre) => `Remove ${nombre}`,
    },
    autoKill: {
      titulo: "Auto-Kill by memory",
      // «On their own» al final se leía como que los procesos se pasaban solos del límite.
      interruptor: "Automatically close processes that go over the RAM limit",
      detalle:
        "Watches the processes in the list and closes any that goes over the threshold **without asking for confirmation**. Meant for memory leaks and runaway watchers. You get a notification, and the close is recorded in the history as **Auto-Kill**.",
      campoLabel: "RAM threshold in MB",
      unidad: (equivalencia, minimo) =>
        `MB per process${equivalencia ? ` (${equivalencia})` : ""}. Minimum ${minimo} MB.`,
    },
    zombie: {
      titulo: "Zombie Finder",
      interruptor: "Highlight forgotten processes",
      detalle:
        "Flags processes in the table that have used no CPU for a while **and are still holding a port**: last week's server still sitting on 3000. It closes nothing; it only points them out.",
      campoLabel: "Minutes of inactivity",
      unidad: (minimo) => `minutes idle. Minimum ${minimo}.`,
    },
    actualizaciones: {
      titulo: "Updates",
      descripcion:
        "New versions are published on GitHub. Checking for them is the **only** network request the app makes, and it only downloads if you confirm.",
      alArrancar: "Check for updates at startup",
      alArrancarDetalle:
        "With this off, the app makes no requests on its own: it only checks when you press the button below. On every check, GitHub sees your IP address, just as when you open its website.",
    },
    acercaDe: {
      titulo: "About",
      descripcion: (version) =>
        `ProcessDevKill${version} — free software under **GPL-3.0**. The third-party components bundled with the app, along with their licenses, are listed in the notices.`,
      licencia: "License",
      avisos: "Third-party notices",
      repositorio: "Repository",
      apoyar: "Support the project",
      apoyarDetalle:
        "The app is free and will stay that way. Supporting it is optional and unlocks nothing.",
      logTitulo: "Warning log",
      logDescripcion:
        "When something fails internally — saving the settings, reading the ports — the app records it here. It is a local file: **it is never sent anywhere**, and you can delete it whenever you want. If you open an issue, attaching it helps.",
      abrirCarpeta: "Open the folder",
      copiarRuta: "Copy the path",
    },
    administrador: {
      titulo: "Administrator rights",
      estadoSi:
        "The app is running **as administrator**: it can see service RAM and the details of every process, and it can close them all.",
      estadoNo:
        "The app is running **without administrator rights**. Windows does not let it see service RAM, see the script and folder of processes opened as administrator — from an elevated terminal, for example — or close those processes. Everything else works the same.",
      reiniciar: "Restart as administrator",
      interruptor: "Always start as administrator",
      detalle:
        "Windows will ask for confirmation (**UAC**) every time the app opens. If you dismiss the prompt, the app still starts, without administrator rights. Takes effect the next time the app starts.",
      noSePudo: "Could not restart as administrator",
      avisoInterruptor: "Show a notice in the sidebar when running without rights",
      avisoDetalle: "The box above the usage meter. Hide it with its own X.",
    },
    alCerrar: {
      titulo: "When the window is closed",
      interruptor: "Leave it in the tray instead of quitting the app",
      detalle:
        "With this on, **the ✕ button** hides the window and ProcessDevKill **keeps running** in the background: Auto-Kill and the global shortcut stay active. To bring it back, click its tray icon; to quit completely, choose **Quit** from that icon's menu.",
    },
    filtros: {
      titulo: "Sidebar filters",
      interruptor: "Always show every runtime, with or without processes",
      detalle:
        "Without this, only the runtimes that have at least one process appear under **Processes**, plus the one you have selected. With it on, all seven are always shown, with a count of zero, so you can see at a glance what is being watched. In a small window, that list may need to scroll.",
    },
    atajo: {
      titulo: "Global shortcut",
      activar: "Enable",
      detalle:
        "Closes **every** watched process that is not protected, whether or not the window is responding. It is global: while it is on, **no other app receives that combination** (in JetBrains IDEs, Ctrl+Alt+K is “Commit and Push”). Every use is recorded in the history.",
      combinacion: "Combination",
      doble: "Require two presses",
      dobleDetalle:
        "The first press only tells you how many processes would be closed; the second, **within 3 seconds**, closes them. Without this, a single stray press closes everything without asking.",
    },
  },

  actualizador: {
    buscar: "Check for updates",
    alDia: "You already have the latest version.",
    error: (mensaje) => `Could not check: ${mensaje}`,
    hayVersion: "A new version is available:",
    notasLabel: "What's new in this version",
    instalar: "Download and install",
    comoInstala:
      "It installs silently: the app closes, updates, and reopens on its own. There are no prompts to answer.",
    descargando: "Downloading…",
    progresoLabel: "Download progress",
    instalando: "Installing and restarting…",
  },

  error: {
    titulo: "The window crashed",
    cuerpo:
      "Something broke while rendering the interface. **No process has been closed** because of this, and your settings and history are intact.",
    recargar: "Reload the window",
  },
};

export const CATALOGOS: Record<Language, Catalogo> = { es, en };

// -------------------------------------------------------------------- acceso ---

const I18nContext = createContext<Catalogo>(es);

/**
 * El catálogo vigente, para quien **no** está dentro del proveedor.
 *
 * Lo necesita `ErrorBoundary`, que envuelve a `App` desde `main.tsx` —a propósito: una barrera
 * puesta dentro no llegaría a montarse si el fallo estuviera en el propio `App`—. Al estar fuera,
 * el contexto le daría siempre el español. Para cuando esa pantalla llega a pintarse, los ajustes
 * hace rato que se cargaron, así que esta copia ya tiene el idioma bueno.
 */
let vigente: Catalogo = es;

/** Los textos del idioma elegido. Sin proveedor delante, español. */
export function useT(): Catalogo {
  return useContext(I18nContext);
}

/**
 * El idioma elegido, para lo que no es un texto del catálogo: las notas de un release llegan de
 * GitHub en los dos idiomas y hay que saber qué mitad enseñar (T13-04). Sale del propio catálogo,
 * sin un segundo contexto que pudiera decir otra cosa.
 */
export function useIdioma(): Language {
  const t = useT();
  return (Object.keys(CATALOGOS) as Language[]).find((l) => CATALOGOS[l] === t) ?? "es";
}

/** El catálogo vigente sin pasar por React. **Solo para lo que vive fuera del proveedor.** */
export function catalogoVigente(): Catalogo {
  return vigente;
}

export function I18nProvider({
  language,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  const catalogo = CATALOGOS[language] ?? es;

  // La copia para quien vive fuera del proveedor se actualiza en un efecto y no durante el render:
  // escribir una variable de módulo mientras se renderiza es un efecto secundario, y React no
  // promete cuántas veces va a llamar a esta función. El desfase no importa: en el primer render
  // el idioma es el de fábrica —español, el mismo que ya tiene `vigente`—, y los ajustes de verdad
  // llegan de Rust después de montar, con el efecto ya en marcha.
  useEffect(() => {
    vigente = catalogo;
  }, [catalogo]);

  // El `lang` del documento sigue al idioma de la app (T12-38). `index.html` lo trae fijo en `es`,
  // y con la interfaz en inglés un lector de pantalla leía el inglés con voz española.
  const idioma: Language = CATALOGOS[language] ? language : "es";
  useEffect(() => {
    document.documentElement.lang = idioma;
  }, [idioma]);

  return (
    <I18nContext.Provider value={catalogo}>{children}</I18nContext.Provider>
  );
}
