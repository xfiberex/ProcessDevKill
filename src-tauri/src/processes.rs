//! Lectura y cierre de los procesos de desarrollo vigilados.

use std::collections::HashMap;
use std::ffi::OsString;
use std::path::Path;

use serde::Serialize;
use sysinfo::{
    CpuRefreshKind, Pid, ProcessRefreshKind, ProcessesToUpdate, RefreshKind, System, UpdateKind,
};

use crate::ports::listening_ports;

/// Runtimes que la app vigila. `Other` agrupa los nombres que añade el usuario.
#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Runtime {
    Node,
    Python,
    Dotnet,
    Java,
    Deno,
    Bun,
    Other,
}

impl Runtime {
    pub fn label(self) -> &'static str {
        match self {
            Runtime::Node => "Node",
            Runtime::Python => "Python",
            Runtime::Dotnet => ".NET",
            Runtime::Java => "Java",
            Runtime::Deno => "Deno",
            Runtime::Bun => "Bun",
            Runtime::Other => "otros",
        }
    }

    /// Los que tienen accion propia en el menu de la bandeja.
    ///
    /// Estuvo bajo `cfg(test)` mientras el menu nombraba los tres a mano. Al traducirlo (T4-01)
    /// esas tres lineas pasaron a pedir cada una su traduccion, asi que el menu se arma
    /// recorriendo esta lista y la constante dejo de ser solo de pruebas.
    pub const BUILT_INS: [Runtime; 6] = [
        Runtime::Node,
        Runtime::Python,
        Runtime::Dotnet,
        Runtime::Java,
        Runtime::Deno,
        Runtime::Bun,
    ];
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    pub runtime: Runtime,
    pub cpu: f32,
    pub memory_mb: f64,
    pub run_time_secs: u64,
    /// Cuando arranco, en segundos desde 1970. **Junto con el PID es la identidad del proceso**:
    /// Windows reutiliza los PID, y dos procesos con el mismo numero solo se distinguen por esto
    /// (T12-09). No viaja a la ventana: lo guarda Rust para comprobarlo al cerrar.
    #[serde(skip)]
    pub start_time: u64,
    /// Puertos TCP en los que el proceso esta escuchando, ordenados.
    pub ports: Vec<u16>,
    /// Segundos que lleva seguidos sin actividad de CPU. 0 si acaba de moverse o
    /// si el Zombie Finder esta apagado.
    pub idle_secs: u64,
    /// Ocioso desde hace mas del tiempo configurado y **ademas** ocupando un
    /// puerto. Lo decide Rust y la UI solo lo pinta.
    pub zombie: bool,
    /// Lo que ejecuta el proceso, reducido a un nombre: `vite`, `@tauri-apps/cli`, `-m uvicorn`.
    /// `None` si no se pudo leer la linea de comandos. Ver [`describe`].
    pub script: Option<String>,
    /// La carpeta desde la que se lanzo, solo su ultimo tramo: `mi-proyecto`, no la ruta entera.
    pub project: Option<String>,
    /// Si el usuario lo ha protegido. Lo marca `read_list`; cada lectura sale sin marcar.
    pub protected: bool,
}

impl ProcessInfo {
    /// Si alguno de sus tres nombres —ejecutable, script o carpeta— esta en la lista de protegidos.
    pub fn is_protected(&self, protected: &[String]) -> bool {
        is_protected(
            &self.name,
            self.script.as_deref(),
            self.project.as_deref(),
            protected,
        )
    }
}

/// Decide si un proceso esta protegido. `protected` llega ya normalizado (minusculas, sin `.exe`).
///
/// Se compara **exacto** con cualquiera de los tres nombres, no por contenido: con `api` protegido,
/// una busqueda por subcadena salvaria tambien a `rapid-prototype`, y una lista que protege de mas
/// acaba ignorandose igual que una que protege de menos.
pub fn is_protected(
    name: &str,
    script: Option<&str>,
    project: Option<&str>,
    protected: &[String],
) -> bool {
    if protected.is_empty() {
        return false;
    }
    let lower = name.to_lowercase();
    let stem = lower.strip_suffix(".exe").unwrap_or(&lower);

    protected.iter().any(|p| {
        p == stem
            || script.is_some_and(|s| s.to_lowercase() == *p)
            || project.is_some_and(|d| d.to_lowercase() == *p)
    })
}

/// Reduce la linea de comandos y la carpeta de trabajo a los dos nombres que identifican una fila.
///
/// Existe porque en la auditoria del 2026-09-23 **13 de 15 filas eran `node.exe`** y nada en la
/// tabla decia cual era cual: Kill y Nuke All se usaban a ciegas. Se enseña el script y la carpeta,
/// **nunca la linea de comandos entera**, que puede llevar tokens (`--token=...`, una URL con
/// credenciales) y acabaria en una captura de pantalla.
///
/// - Del script, solo el nombre del archivo. Si esta dentro de `node_modules`, el del paquete:
///   `node_modules\vite\bin\vite.js` dice mucho mas como `vite` que como `vite.js`.
/// - `python -m uvicorn` es un modulo, no un archivo: sale `-m uvicorn`.
/// - `node -e "..."` es codigo en linea: sale `-e` y no el codigo, que puede ser cualquier cosa.
/// - De la carpeta, solo el ultimo tramo. `System32` y compañia no dicen nada de un proyecto —es
///   donde arranca lo que lanza Windows— y se omiten.
pub fn describe(cmd: &[OsString], cwd: Option<&Path>) -> (Option<String>, Option<String>) {
    (script_of(cmd), cwd.and_then(project_of))
}

/// Opciones de `node`, `python` y `dotnet` que llevan **su valor en el argumento siguiente**.
///
/// Sin esta lista, ese valor se tomaba por el script (T12-10). Solo estan las que de verdad toman
/// un valor aparte: meter aqui una opcion que no lo lleva haria lo contrario, saltarse el script.
/// Por eso no esta `-c`, que en Python lleva codigo —y se trata mas abajo— y en Node no lleva nada.
/// Las de Java, Deno y Bun van en su [`Sintaxis`], porque chocan con estas.
///
/// **No resuelve el caso general, y no puede:** una opcion que la app no conoce, con su valor
/// aparte (`node --token abc123 server.js`), sigue enseñando el valor. Lo dice el README en
/// Privacidad y lo fija `una_opcion_con_igual_no_se_muestra_y_con_espacio_si`.
const OPCIONES_CON_VALOR: &[&str] = &[
    // node
    "-r",
    "--require",
    "--import",
    "--loader",
    "--experimental-loader",
    "-C",
    "--conditions",
    "--env-file",
    "--title",
    "--watch-path",
    // python
    "-X",
    "-W",
    // dotnet
    "--fx-version",
    "--roll-forward",
    "--runtimeconfig",
    "--depsfile",
    "--additionalprobingpath",
    "--additional-deps",
];

/// Lo que un ejecutable tiene de suyo al leer su línea de comandos (T13-01).
///
/// Va aparte de `OPCIONES_CON_VALOR` porque estas opciones **chocan** con las de los otros: `-p` es
/// el *module path* en Java y en Node es `--print`; `-c` es el archivo de configuración en Deno y
/// Bun, y en Python, código en línea. Juntas en una lista, una de las dos lecturas saldría mal.
struct Sintaxis {
    /// Opciones que llevan su valor en el argumento siguiente, además de las comunes.
    con_valor: &'static [&'static str],
    /// Verbos que no dicen qué se ejecuta: se saltan y vale lo que venga detrás. Si detrás no
    /// viene nada (`deno test`, `bun test`), el verbo es lo que mejor lo describe y sale él.
    verbos: &'static [&'static str],
    /// Verbos detrás de los que viene **código**, no un nombre: se enseña el verbo y se para, por
    /// lo mismo que `-e` (ver `el_codigo_en_linea_no_se_muestra`). Por eso no están en `verbos`.
    codigo: &'static [&'static str],
}

const SIN_SINTAXIS: Sintaxis = Sintaxis {
    con_valor: &[],
    verbos: &[],
    codigo: &[],
};

/// Sin esto, `java -cp C:\libs\a.jar;C:\libs\b.jar com.app.Main` tomaba el classpath por el script y
/// la fila decía `b.jar`. Lo que identifica un proceso de Java es su clase principal o su `.jar`;
/// `-jar app.jar` ya salía bien, porque `-jar` no se salta como opción con valor.
const JAVA: Sintaxis = Sintaxis {
    con_valor: &[
        "-cp",
        "-classpath",
        "--class-path",
        "-p",
        "--module-path",
        "--upgrade-module-path",
        "--add-modules",
        "--add-opens",
        "--add-exports",
        "--add-reads",
        "--patch-module",
        "--limit-modules",
        "--enable-native-access",
        "--source",
    ],
    verbos: &[],
    codigo: &[],
};

const DENO: Sintaxis = Sintaxis {
    con_valor: &[
        "-c",
        "--config",
        "--import-map",
        "--lock",
        "--cert",
        "--location",
        "-L",
        "--log-level",
        "--port",
    ],
    verbos: &["run", "serve", "task", "test", "bench"],
    codigo: &["eval"],
};

const BUN: Sintaxis = Sintaxis {
    con_valor: &[
        "-c",
        "--config",
        "--cwd",
        "--preload",
        "--env-file",
        "--tsconfig-override",
        "--port",
    ],
    verbos: &["run", "x", "test"],
    // `bun exec "..."` ejecuta una orden de shell entera, que puede llevar cualquier cosa.
    codigo: &["exec"],
};

fn sintaxis_de(cmd: &[OsString]) -> &'static Sintaxis {
    let Some(exe) = cmd.first() else {
        return &SIN_SINTAXIS;
    };
    // Del primer argumento vale el nombre del archivo: suele venir con su ruta entera.
    let exe = exe.to_string_lossy().to_lowercase();
    let nombre = exe.rsplit(['\\', '/']).next().unwrap_or(&exe);
    match nombre.strip_suffix(".exe").unwrap_or(nombre) {
        "java" | "javaw" => &JAVA,
        "deno" => &DENO,
        "bun" | "bunx" => &BUN,
        _ => &SIN_SINTAXIS,
    }
}

fn script_of(cmd: &[OsString]) -> Option<String> {
    let sintaxis = sintaxis_de(cmd);
    let mut args = cmd.iter().skip(1).map(|a| a.to_string_lossy().into_owned());
    let mut verbo = None;

    while let Some(a) = args.next() {
        // Las opciones con valor, antes que nada: en Deno y Bun, `-c` lleva un archivo y no código.
        if sintaxis.con_valor.contains(&a.as_str()) || OPCIONES_CON_VALOR.contains(&a.as_str()) {
            args.next();
            continue;
        }
        match a.as_str() {
            "-m" => return args.next().map(|m| format!("-m {m}")),
            "-e" | "-p" | "-c" | "--eval" | "--print" => return Some(a),
            _ if sintaxis.codigo.contains(&a.as_str()) => return Some(a),
            // `dotnet exec app.dll`: el verbo no identifica nada, el ensamblado si.
            "exec" => {}
            // Solo el primero: en `bun run test`, `test` es el script y no otro verbo.
            _ if verbo.is_none() && sintaxis.verbos.contains(&a.as_str()) => verbo = Some(a),
            _ if a.starts_with('-') => {}
            _ => return Some(script_name(&a)),
        }
    }
    verbo
}

/// El nombre corto de un script: el paquete si vive en `node_modules`, el archivo si no.
fn script_name(arg: &str) -> String {
    // Resolviendo `..` y `.` antes de buscar: los lanzadores de npm llaman a
    // `node_modules\.bin\..\vite\bin\vite.js`, y sin esto el paquete salia como `.bin`. Visto en la
    // verificacion en vivo, en el Vite y el CLI de Tauri de la propia sesion.
    let mut tramos: Vec<&str> = Vec::new();
    for t in arg.split(['\\', '/']) {
        match t {
            "" | "." => {}
            ".." => {
                tramos.pop();
            }
            _ => tramos.push(t),
        }
    }

    // El ultimo `node_modules`, por si hay paquetes anidados: el que se ejecuta es el de dentro.
    if let Some(pos) = tramos
        .iter()
        .rposition(|t| t.eq_ignore_ascii_case("node_modules"))
    {
        match (tramos.get(pos + 1), tramos.get(pos + 2)) {
            (Some(scope), Some(pkg)) if scope.starts_with('@') => return format!("{scope}/{pkg}"),
            // `.bin` no es un paquete, es la carpeta de lanzadores: ahi vale el nombre del archivo.
            (Some(pkg), _) if !pkg.starts_with('@') && *pkg != ".bin" => {
                return (*pkg).to_string()
            }
            _ => {}
        }
    }

    tramos.last().copied().unwrap_or(arg).to_string()
}

fn project_of(cwd: &Path) -> Option<String> {
    let ultimo = cwd.file_name()?.to_string_lossy().into_owned();
    if matches!(
        ultimo.to_lowercase().as_str(),
        "system32" | "syswow64" | "windows"
    ) {
        return None;
    }
    Some(ultimo)
}

/// Que paso con cada PID de un intento de cierre en lote.
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KillOutcome {
    pub pid: u32,
    pub killed: bool,
    pub error: Option<String>,
    pub freed_ports: Vec<u16>,
    /// Nombre del ejecutable, para poder registrarlo en el historial.
    pub name: String,
    /// El script y la carpeta del proceso cerrado, para el historial (T14-11). **No viajan a la
    /// ventana**: `skip`, porque el aviso de la ventana ya los saca de la lista que tiene delante,
    /// y así `KillOutcome` sigue siendo el mismo para `types.ts`.
    #[serde(skip)]
    pub script: Option<String>,
    #[serde(skip)]
    pub project: Option<String>,
}

/// Puertos que ha liberado un lote de cierres, ordenados y sin repetir.
///
/// Sale aparte porque lo necesitan dos sitios: el aviso automatico de `kill_and_record` y los
/// mensajes que la bandeja y el atajo global componen ellos mismos. Dos copias de este `dedup` se
/// habrian separado a la primera.
pub fn freed_ports(outcomes: &[KillOutcome]) -> Vec<u16> {
    let mut puertos: Vec<u16> = outcomes
        .iter()
        .flat_map(|o| o.freed_ports.iter().copied())
        .collect();
    puertos.sort_unstable();
    puertos.dedup();
    puertos
}

/// Cuanto se esta comiendo el entorno de desarrollo del total de la maquina.
///
/// Las barras de la tabla se escalan al proceso que mas consume de la lista, no a
/// la capacidad del equipo (ver `UsageBar`), asi que un proceso puede pintar la
/// barra llena gastando el 2 % de la RAM. Esto es el denominador que falta: la
/// misma cifra, pero contra el equipo entero.
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SystemUsage {
    /// CPU del equipo entero, 0-100.
    pub cpu: f32,
    /// La parte de ese 0-100 que se llevan los procesos vigilados.
    pub dev_cpu: f32,
    /// RAM en uso en todo el equipo.
    pub used_memory_mb: f64,
    /// RAM instalada. Es el 100 % contra el que se pintan las dos barras.
    pub total_memory_mb: f64,
    /// La parte de `used_memory_mb` que se llevan los procesos vigilados.
    pub dev_memory_mb: f64,
}

/// Intervalo minimo entre dos medidas del equipo.
///
/// sysinfo calcula el porcentaje de CPU comparando contra la lectura anterior, asi
/// que preguntar dos veces seguidas no tiene contra que comparar. **Y no responde
/// 0, responde 100**, igual que la primera lectura de un `System` sin calentar.
///
/// Medido el 2026-08-07 con la maquina al 10 % real, repitiendo la medida a
/// distintos plazos: 0 ms → **100,000 %**; 10 ms → 11,6 %; 50 ms → 7,3 %;
/// 100 ms → 3,3 %; 200 ms → 12,2 %. O sea que lo grave es el caso pegado —un 100 %
/// falso, que ademas es la cifra mas alarmante posible— y por debajo de este plazo
/// la lectura se va quedando corta.
pub const MIN_USAGE_INTERVAL: std::time::Duration = sysinfo::MINIMUM_CPU_UPDATE_INTERVAL;

/// Lo que suman los procesos vigilados: `(CPU, RAM en MB)`.
///
/// Funcion aparte y pura porque es la mitad interesante del medidor —la del
/// equipo la da sysinfo— y asi se prueba sin leer la maquina.
///
/// Cada `cpu` ya viene dividido entre los nucleos en `collect_processes`, o sea
/// que es porcentaje de la capacidad total: sumarlos da la parte del equipo que
/// ocupa el entorno, en la misma escala que `SystemUsage::cpu`.
pub fn dev_totals(list: &[ProcessInfo]) -> (f32, f64) {
    list.iter()
        .fold((0.0, 0.0), |(cpu, mb), p| (cpu + p.cpu, mb + p.memory_mb))
}

/// Mide el equipo y le pega lo que consumen los vigilados de `list`.
///
/// ⚠️ No llamarla mas a menudo que `MIN_USAGE_INTERVAL` —dos medidas pegadas dan
/// un 100 % falso—; quien la use se encarga de espaciarla. Hoy solo la llama el
/// hilo del poller, que corre a un ritmo conocido.
///
/// `dev_memory_mb` puede pasarse un poco de `used_memory_mb`: la memoria residente
/// de dos procesos cuenta dos veces las paginas que comparten. Es un margen
/// pequeño y se prefiere a inventarse una correccion; las barras se recortan al
/// 100 % en la UI.
pub fn collect_system_usage(sys: &mut System, list: &[ProcessInfo]) -> SystemUsage {
    sys.refresh_cpu_usage();
    sys.refresh_memory();

    let (dev_cpu, dev_memory_mb) = dev_totals(list);

    SystemUsage {
        cpu: sys.global_cpu_usage(),
        dev_cpu,
        used_memory_mb: sys.used_memory() as f64 / 1_048_576.0,
        total_memory_mb: sys.total_memory() as f64 / 1_048_576.0,
        dev_memory_mb,
    }
}

/// Ejecutables de Windows que la app **no vigila aunque el usuario los añada** a mano (T12-01).
///
/// La lista de vigilados acepta cualquier nombre, y hasta 2026-09-25 eso incluía `svchost` o
/// `csrss`: Nuke All, el atajo global y el Auto-Kill los habrían cerrado todos de golpe. Sin elevar,
/// Windows rechaza casi todos; elevada (v1.7.0) cerrar `csrss`, `wininit` o `smss` es un pantallazo
/// azul, y `winlogon` cierra la sesión. Se aplica en `classify` porque por ahí pasan todas las vías,
/// la lista incluida: un nombre de estos ni se enseña.
///
/// Van normalizados como los compara `classify`: minúsculas y sin `.exe`. Los tres con espacio son
/// los pseudoprocesos que sysinfo nombra así. `src/types.ts` tiene la copia con la que Ajustes avisa
/// al añadirlos, y `types.test.ts` comprueba que sean la misma lista.
pub const CRITICOS: &[&str] = &[
    "system",
    "system idle process",
    "secure system",
    "registry",
    "memory compression",
    "memcompression",
    "smss",
    "csrss",
    "wininit",
    "winlogon",
    "services",
    "lsass",
    "lsaiso",
    "svchost",
    "fontdrvhost",
    "dwm",
    "sihost",
    "explorer",
];

/// Clasifica un ejecutable por su nombre; `None` si no esta vigilado.
///
/// Compara sin extension y en minusculas para que el mismo codigo sirva en
/// Windows (`node.exe`) y en Unix (`node`). Para los runtimes integrados exige
/// coincidencia exacta o sufijo de version (`python3.11`), de forma que binarios
/// como `nodemon` no cuenten como Node.
///
/// `custom` son los nombres que añade el usuario, ya normalizados; ahi la
/// comparacion es exacta porque el usuario escribe el nombre que quiere vigilar.
/// Salvo los de [`CRITICOS`], que no se vigilan aunque esten en la lista.
pub fn classify(file_name: &str, custom: &[String]) -> Option<Runtime> {
    let lower = file_name.to_lowercase();
    let stem = lower.strip_suffix(".exe").unwrap_or(&lower);

    let built_in = match stem {
        "node" | "nodejs" => Some(Runtime::Node),
        "dotnet" => Some(Runtime::Dotnet),
        "python" | "pythonw" => Some(Runtime::Python),
        // `javaw` es el mismo Java sin consola, y lo usan herramientas de desarrollo (Eclipse, los
        // servidores de lenguaje). También algún programa que no lo es: por eso se protege, no se
        // deja fuera (CONTEXT §4, 2026-10-02). `javaws`, el de Web Start, no es ninguno de los dos.
        "java" | "javaw" => Some(Runtime::Java),
        "deno" => Some(Runtime::Deno),
        // `bunx` es `bun x` con otro nombre, y se instala con Bun: el proceso es el mismo Bun.
        "bun" | "bunx" => Some(Runtime::Bun),
        _ => stem
            .strip_prefix("python")
            .filter(|v| !v.is_empty() && v.chars().all(|c| c.is_ascii_digit() || c == '.'))
            .map(|_| Runtime::Python),
    };
    if built_in.is_some() {
        return built_in;
    }
    if CRITICOS.contains(&stem) {
        return None;
    }

    custom
        .iter()
        .any(|name| name == stem)
        .then_some(Runtime::Other)
}

/// Crea el `System` de la app **con la lista de CPUs poblada**.
///
/// No es opcional: sysinfo calcula el uso de CPU de cada proceso multiplicando
/// por `self.cpus.len()`, asi que con un `System::new()` pelado esa lista queda
/// vacia y `cpu_usage()` devuelve 0 para absolutamente todos los procesos.
/// `CpuRefreshKind::nothing()` enumera los nucleos sin pagar la consulta PDH,
/// que es lenta de abrir la primera vez.
pub fn new_system() -> System {
    System::new_with_specifics(RefreshKind::nothing().with_cpu(CpuRefreshKind::nothing()))
}

/// Refresca `sys` y devuelve los procesos vigilados, del que mas RAM consume al
/// que menos.
pub fn collect_processes(sys: &mut System, custom: &[String]) -> Vec<ProcessInfo> {
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_cpu().with_memory(),
    );

    // sysinfo devuelve 100 por nucleo saturado (400 si un proceso ocupa 4 hilos).
    // Dividir entre los nucleos deja un 0-100 con la misma lectura que el
    // Administrador de tareas: porcentaje de la capacidad total del equipo.
    let cores = sys.cpus().len().max(1) as f32;
    let mut ports = listening_ports();

    let mut processes: Vec<ProcessInfo> = sys
        .processes()
        .values()
        .filter_map(|p| {
            let name = p.name().to_string_lossy().into_owned();
            let runtime = classify(&name, custom)?;
            let pid = p.pid().as_u32();

            Some(ProcessInfo {
                pid,
                name,
                runtime,
                cpu: p.cpu_usage() / cores,
                memory_mb: p.memory() as f64 / 1_048_576.0,
                run_time_secs: p.run_time(),
                start_time: p.start_time(),
                ports: ports.remove(&pid).unwrap_or_default(),
                // Los rellena `ZombieWatch`, que es quien tiene memoria de los
                // refrescos anteriores; aqui cada lectura es una foto sin pasado.
                idle_secs: 0,
                zombie: false,
                // Los rellena el bloque de abajo, cuando ya se sabe a quien vigilar.
                script: None,
                project: None,
                protected: false,
            })
        })
        .collect();

    // La linea de comandos y la carpeta, **solo de los vigilados y solo la primera vez**.
    //
    // Pedirlas en el refresco de arriba las leeria de los ~300 procesos del equipo, y leerlas obliga
    // a abrir cada proceso y copiar un trozo de su memoria. Con `OnlyIfNotSet` se leen una vez por
    // proceso: no cambian mientras vive. Los que no se dejan leer —de otro usuario, elevados— se
    // reintentan en cada ciclo, pero son de los vigilados y son pocos.
    let pids: Vec<Pid> = processes.iter().map(|p| Pid::from_u32(p.pid)).collect();
    if !pids.is_empty() {
        sys.refresh_processes_specifics(
            ProcessesToUpdate::Some(&pids),
            false,
            ProcessRefreshKind::nothing()
                .with_cmd(UpdateKind::OnlyIfNotSet)
                .with_cwd(UpdateKind::OnlyIfNotSet),
        );
        for info in processes.iter_mut() {
            if let Some(p) = sys.process(Pid::from_u32(info.pid)) {
                (info.script, info.project) = describe(p.cmd(), p.cwd());
            }
        }
    }

    processes.sort_by(|a, b| b.memory_mb.total_cmp(&a.memory_mb));
    processes
}

/// Marca los protegidos de la lista. Aparte de `collect_processes` porque la lista vive en los
/// ajustes, y quien lee procesos no tiene por que saber de ajustes.
pub fn mark_protected(list: &mut [ProcessInfo], protected: &[String]) {
    for p in list.iter_mut() {
        p.protected = p.is_protected(protected);
    }
}

/// Toma las muestras previas que sysinfo necesita para que `cpu_usage()` sea real.
///
/// Hacen falta **tres** lecturas de un proceso, no dos: en la primera sysinfo sale
/// por un early-return sin guardar lineas base, y la segunda las compara contra
/// cero, devolviendo valores ridiculos (medido: 0.0004 % para un proceso que
/// saturaba un nucleo entero). Solo la tercera da el porcentaje correcto.
///
/// Esto solo cubre los procesos vivos al arrancar. Uno que aparezca despues
/// mostrara 0 % durante sus dos primeros refrescos y se corregira solo.
pub fn warm_up_cpu(sys: &mut System, custom: &[String]) {
    for _ in 0..2 {
        let list = collect_processes(sys, custom);
        // El uso global del equipo necesita su propia muestra previa: `new_system()`
        // enumera los nucleos con `CpuRefreshKind::nothing()` y no deja linea base
        // de uso, asi que la primera lectura no se compara contra nada.
        //
        // ⚠️ **Y no falla hacia 0, sino hacia 100.** Medido el 2026-08-07: un
        // `System` recien creado responde 100.000 % a la primera, con la maquina al
        // 10 % de verdad, y da igual cuanto se espere antes de preguntar. Sin este
        // calentamiento el sidebar se abriria diciendo que el equipo esta al tope.
        collect_system_usage(sys, &list);
        std::thread::sleep(sysinfo::MINIMUM_CPU_UPDATE_INTERVAL);
    }
}

/// Los procesos de la lista que se pasan del umbral de RAM, en MB.
///
/// Funcion aparte, y pura, a proposito: es la que decide a quien mata el Auto-Kill
/// sin preguntar a nadie. Un `>=` de mas aqui cerraria procesos que estan justo en
/// el limite, asi que conviene poder probarla sin montar una `App` ni el sistema.
/// La comparacion es **estricta**: el umbral hay que superarlo, no alcanzarlo.
///
/// Los protegidos no se eligen nunca, pasen de lo que pasen. `kill_one` los rechazaria igual, pero
/// elegirlos aqui haria que el Auto-Kill lo intentara en cada ciclo, cada dos segundos, contra un
/// proceso que el usuario ya dijo que no se toca.
pub fn over_memory_limit(list: &[ProcessInfo], limit_mb: u64) -> Vec<&ProcessInfo> {
    list.iter()
        .filter(|p| !p.protected && p.memory_mb > limit_mb as f64)
        .collect()
}

/// Por debajo de este porcentaje se considera que un proceso no esta haciendo
/// nada. No se compara contra 0 exacto: un servidor parado sigue despertando por
/// sus temporizadores y el recolector de basura, y marca decimas sueltas.
pub const ZOMBIE_CPU_MAX: f32 = 0.5;

/// Memoria de los refrescos anteriores para saber cuanto lleva parado cada proceso.
///
/// Hace falta porque `collect_processes` devuelve una foto sin pasado: con una sola
/// lectura no hay forma de distinguir el proceso que lleva diez minutos muerto de
/// aburrimiento del que acaba de terminar una compilacion.
#[derive(Default)]
pub struct ZombieWatch {
    /// PID -> epoch en ms en que empezo la racha sin CPU.
    idle_since: HashMap<u32, u64>,
}

impl ZombieWatch {
    /// Actualiza el seguimiento con la lista recien leida y marca los zombis.
    ///
    /// `minutes` a `None` apaga la funcion: se olvida lo seguido hasta ahora, de
    /// modo que al reactivarla las rachas empiezan de cero. Es lo honesto, porque
    /// mientras estuvo apagada nadie miraba.
    ///
    /// Un proceso solo es zombi si ademas **ocupa algun puerto**: sin esa
    /// condicion casi cualquier proceso de desarrollo en reposo marca 0 % de CPU y
    /// la tabla entera acabaria resaltada, que es lo mismo que no resaltar nada.
    pub fn track(&mut self, list: &mut [ProcessInfo], now_ms: u64, minutes: Option<u64>) {
        // Se parte siempre de "no es zombi". La marca es un dato calculado, no
        // acumulado: si la lista llega con una marca de la pasada anterior y el
        // proceso ya se ha movido, dejarla puesta seria mentir.
        for p in list.iter_mut() {
            p.idle_secs = 0;
            p.zombie = false;
        }

        let Some(minutes) = minutes else {
            self.idle_since.clear();
            return;
        };

        // Olvidar los PIDs que ya no estan, o el mapa creceria sin fin en una app
        // que vive en la bandeja durante dias.
        // `HashSet` y no `Vec`: `contains` sobre un `Vec` es busqueda lineal, y esto corre por cada
        // entrada del mapa en cada refresco -cada dos segundos, durante dias-. Con decenas de
        // procesos da igual; se cambia porque el arreglo es una palabra.
        let vivos: std::collections::HashSet<u32> = list.iter().map(|p| p.pid).collect();
        self.idle_since.retain(|pid, _| vivos.contains(pid));

        let umbral_secs = minutes.saturating_mul(60);

        for p in list.iter_mut() {
            if p.cpu > ZOMBIE_CPU_MAX {
                // Se ha movido: la racha se rompe.
                self.idle_since.remove(&p.pid);
                continue;
            }

            let desde = *self.idle_since.entry(p.pid).or_insert(now_ms);
            p.idle_secs = now_ms.saturating_sub(desde) / 1000;
            p.zombie = p.idle_secs >= umbral_secs && !p.ports.is_empty();
        }
    }
}

/// Los PIDs de un runtime, **sin los protegidos**. Es lo que cierra el menu de la bandeja.
///
/// Se filtran aqui y no solo en `kill_one` para que las cuentas salgan bien: si todos los Node
/// estan protegidos, la bandeja tiene que decir «no hay procesos Node activos», no «0 cerrados».
pub fn pids_of_runtime(
    sys: &mut System,
    custom: &[String],
    protected: &[String],
    runtime: Runtime,
) -> Vec<u32> {
    collect_processes(sys, custom)
        .into_iter()
        .filter(|p| p.runtime == runtime && !p.is_protected(protected))
        .map(|p| p.pid)
        .collect()
}

/// Todos los PIDs vigilados salvo los protegidos. Es lo que cierra el atajo global.
pub fn unprotected_pids(sys: &mut System, custom: &[String], protected: &[String]) -> Vec<u32> {
    collect_processes(sys, custom)
        .into_iter()
        .filter(|p| !p.is_protected(protected))
        .map(|p| p.pid)
        .collect()
}

/// Termina varios procesos vigilados y cuenta que paso con cada uno.
///
/// **La tabla de sockets se lee una sola vez para todo el lote.** Antes cada
/// `kill_one` la enumeraba por su cuenta, asi que un "Nuke All" de quince procesos
/// recorria todos los sockets del sistema quince veces. Leerlos antes de matar
/// sigue siendo obligatorio —despues el socket ya no existe—, lo que sobraba era
/// repetir la lectura.
///
/// De paso queda mas correcto: la foto de puertos se toma con todos los procesos
/// del lote todavia vivos, en vez de irse degradando conforme caen.
///
/// `protected` es la segunda guardia, detras de la de `classify`. Quien llama ya deja fuera a los
/// protegidos, pero aqui se vuelven a mirar: un comando de Tauri acepta los PIDs que le manden.
///
/// `lang` es solo para el texto del error, que acaba en el toast de la ventana (T12-05).
///
/// `vistos` es la hora de arranque con la que la ventana vio cada PID, o vacio si quien pide el
/// cierre acaba de leer la lista el mismo. Ver [`kill_one`].
pub fn kill_many(
    sys: &mut System,
    custom: &[String],
    protected: &[String],
    pids: Vec<u32>,
    vistos: &HashMap<u32, u64>,
    lang: crate::storage::Language,
) -> Vec<KillOutcome> {
    let mut ports = listening_ports();

    pids.into_iter()
        .map(|pid| match kill_one(sys, custom, protected, pid, vistos.get(&pid).copied(), &mut ports)
            .map_err(|f| crate::textos::fallo_cierre(lang, &f))
        {
            Ok(cerrado) => KillOutcome {
                pid,
                killed: true,
                error: None,
                freed_ports: cerrado.freed_ports,
                name: cerrado.name,
                script: cerrado.script,
                project: cerrado.project,
            },
            Err(error) => KillOutcome {
                pid,
                killed: false,
                error: Some(error),
                freed_ports: Vec::new(),
                name: String::new(),
                script: None,
                project: None,
            },
        })
        .collect()
}

/// Por qué no se abrió la carpeta de un proceso, sin frase: la pone `textos::fallo_carpeta`.
#[derive(Debug, Clone, PartialEq)]
pub enum FalloCarpeta {
    NoExiste { pid: u32 },
    NoVigilado { name: String },
    /// Windows no deja leer su carpeta: casi siempre, un proceso elevado y la app sin elevar.
    SinCarpeta { name: String },
}

/// La carpeta de trabajo de un PID **vigilado**, para abrirla en el Explorador (T14-10).
///
/// Con la misma guardia que el cierre: un comando de Tauri acepta el PID que le manden, y sin ella
/// la ventana podría pedir la carpeta de cualquier proceso del equipo. La ruta se lee aquí y no
/// viaja a la ventana: lo que la ventana tiene es el último tramo (`project`), y así se queda.
pub fn carpeta_de_trabajo(
    sys: &mut System,
    custom: &[String],
    pid: u32,
) -> Result<std::path::PathBuf, FalloCarpeta> {
    let target = Pid::from_u32(pid);
    // `Always` y no `OnlyIfNotSet`: si el proceso cambió de carpeta desde la última lectura, se
    // abre la de ahora.
    sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[target]),
        true,
        ProcessRefreshKind::nothing().with_cwd(UpdateKind::Always),
    );
    let process = sys.process(target).ok_or(FalloCarpeta::NoExiste { pid })?;
    let name = process.name().to_string_lossy().into_owned();
    if classify(&name, custom).is_none() {
        return Err(FalloCarpeta::NoVigilado { name });
    }
    match process.cwd() {
        Some(cwd) if !cwd.as_os_str().is_empty() => Ok(cwd.to_path_buf()),
        _ => Err(FalloCarpeta::SinCarpeta { name }),
    }
}

/// Por qué no se cerró un proceso, sin frase: la pone `textos::fallo_cierre` (T12-05).
#[derive(Debug, Clone, PartialEq)]
pub enum FalloCierre {
    NoExiste { pid: u32 },
    NoVigilado { name: String },
    Protegido { name: String, pid: u32 },
    NoSeCerro { name: String, pid: u32 },
}

/// Lo que [`kill_one`] sabe del proceso que acaba de cerrar.
///
/// El script y la carpeta salen de la misma lectura con la que se decide si está protegido: el
/// historial los guarda (T14-11) y, una vez muerto el proceso, ya no se pueden leer.
struct Cerrado {
    name: String,
    freed_ports: Vec<u16>,
    script: Option<String>,
    project: Option<String>,
}

/// Termina un unico proceso vigilado. Devuelve su nombre y los puertos liberados.
///
/// `ports` es el mapa PID -> puertos ya leido por [`kill_many`]; se saca de el la
/// entrada de este PID. Recibirlo en vez de leerlo aqui es lo que evita enumerar
/// los sockets una vez por proceso.
///
/// `visto` es la hora de arranque que tenia este PID **en la lista que la ventana tiene
/// delante**. Si el proceso de ahora arranco en otro momento, no es el que el usuario pidio cerrar:
/// aquel murio y Windows le dio su numero a otro (T12-09).
///
/// Hasta entonces la guardia era solo el nombre, y el comentario decia que «el nombre ya no
/// coincidira». Es cierto si el PID lo hereda otro programa, y falso en el caso que mas se da en
/// un equipo de desarrollo: que lo herede **otro `node.exe`**. Con el refresco en «Off» la lista
/// puede tener minutos, y el Kill de una fila vieja cerraba un proceso que nadie habia visto.
///
/// Se contesta `NoExiste` y no un error propio porque es lo que ha pasado: el proceso que se pidio
/// cerrar ya no existe.
fn kill_one(
    sys: &mut System,
    custom: &[String],
    protected: &[String],
    pid: u32,
    visto: Option<u64>,
    ports: &mut HashMap<u32, Vec<u16>>,
) -> Result<Cerrado, FalloCierre> {
    let target = Pid::from_u32(pid);

    // Releer solo este PID antes de matarlo: si murio desde el ultimo refresco, deja de estar, y
    // si el sistema le dio su numero a otro, lo que se lee aqui es el de ahora.
    // Con la linea de comandos y la carpeta, que es con lo que se decide si esta protegido.
    sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[target]),
        true,
        ProcessRefreshKind::nothing()
            .with_cmd(UpdateKind::OnlyIfNotSet)
            .with_cwd(UpdateKind::OnlyIfNotSet),
    );

    let process = sys
        .process(target)
        .ok_or(FalloCierre::NoExiste { pid })?;
    if visto.is_some_and(|arranque| arranque != process.start_time()) {
        return Err(FalloCierre::NoExiste { pid });
    }
    let name = process.name().to_string_lossy().into_owned();

    // El frontend solo deberia enviar PIDs de la lista, pero un comando de Tauri
    // acepta cualquier entrada: sin esta guardia seria un "mata lo que quieras".
    if classify(&name, custom).is_none() {
        return Err(FalloCierre::NoVigilado { name });
    }

    let (script, project) = describe(process.cmd(), process.cwd());
    if is_protected(&name, script.as_deref(), project.as_deref(), protected) {
        return Err(FalloCierre::Protegido { name, pid });
    }

    // Los puertos ya venian leidos de antes de empezar el lote, que es cuando
    // habia que leerlos: una vez muerto el proceso, su socket ya no existe.
    let freed = ports.remove(&pid).unwrap_or_default();

    if process.kill() {
        Ok(Cerrado {
            name,
            freed_ports: freed,
            script,
            project,
        })
    } else {
        Err(FalloCierre::NoSeCerro { name, pid })
    }
}

/// Lo que hace una prueba cuando no puede montar lo que necesita: decirlo y, si se le exige, fallar.
///
/// Varias pruebas de este archivo lanzan un `node` de verdad —o una copia de `PING.EXE`— y, si no
/// pueden, salen con `return`. Eso las da por **superadas**: la guardia de PID, los protegidos, los
/// puertos de un lote y la CPU podían estar sin probar en un equipo sin Node sin que nada lo
/// dijera (T12-18). En el equipo de quien desarrolla es lo razonable; en la CI y en el corte de
/// una versión, no.
///
/// Con `PDK_EXIGIR_NODE=1` en el entorno, saltarse una prueba es un fallo. La ponen `ci.yml` y
/// `release.ps1`.
#[cfg(test)]
pub(crate) fn omitir(motivo: &str) {
    let exigir = std::env::var("PDK_EXIGIR_NODE").is_ok_and(|v| !v.is_empty() && v != "0");
    assert!(
        !exigir,
        "{motivo}: la prueba no se ha podido hacer, y PDK_EXIGIR_NODE pide que eso sea un fallo"
    );
    println!("{motivo}: se omite");
}

#[cfg(test)]
mod tests {
    use super::*;

    const SIN_EXTRAS: &[String] = &[];

    #[test]
    fn clasifica_ejecutables_de_windows_y_unix() {
        assert_eq!(classify("node.exe", SIN_EXTRAS), Some(Runtime::Node));
        assert_eq!(classify("node", SIN_EXTRAS), Some(Runtime::Node));
        assert_eq!(classify("Python.EXE", SIN_EXTRAS), Some(Runtime::Python));
        assert_eq!(classify("python3", SIN_EXTRAS), Some(Runtime::Python));
        assert_eq!(classify("python3.11", SIN_EXTRAS), Some(Runtime::Python));
        assert_eq!(classify("dotnet.exe", SIN_EXTRAS), Some(Runtime::Dotnet));
        assert_eq!(classify("java.exe", SIN_EXTRAS), Some(Runtime::Java));
        assert_eq!(classify("javaw.exe", SIN_EXTRAS), Some(Runtime::Java));
        assert_eq!(classify("Deno.exe", SIN_EXTRAS), Some(Runtime::Deno));
        assert_eq!(classify("bun.exe", SIN_EXTRAS), Some(Runtime::Bun));
        assert_eq!(classify("bunx.exe", SIN_EXTRAS), Some(Runtime::Bun));
    }

    #[test]
    fn ignora_binarios_que_solo_comparten_prefijo() {
        assert_eq!(classify("nodemon.exe", SIN_EXTRAS), None);
        assert_eq!(classify("pythonista", SIN_EXTRAS), None);
        assert_eq!(classify("explorer.exe", SIN_EXTRAS), None);
        assert_eq!(classify("", SIN_EXTRAS), None);
    }

    /// El criterio negativo de T13-01: los tres runtimes nuevos se comparan exactos, como los
    /// otros. `javaws` es Java Web Start, `jav` y `javac` no son procesos que se queden vivos, y lo
    /// demás solo se parece en el nombre.
    #[test]
    fn java_deno_y_bun_no_atrapan_nombres_parecidos() {
        for nombre in [
            "javaws.exe",
            "javac.exe",
            "jav.exe",
            "javascript.exe",
            "java8.exe",
            "denort.exe",
            "denomination.exe",
            "bunny.exe",
            "bundle.exe",
            "bunx-helper.exe",
        ] {
            assert_eq!(classify(nombre, SIN_EXTRAS), None, "{nombre} no deberia vigilarse");
        }
    }

    /// Quien ya vigilaba `java` a mano lo tenia como «otros». Ahora es Java, y no cuenta dos veces.
    #[test]
    fn un_runtime_nuevo_que_ya_estaba_en_la_lista_del_usuario_pasa_a_ser_suyo() {
        let custom = vec!["java".to_string(), "deno".to_string(), "bun".to_string()];
        assert_eq!(classify("java.exe", &custom), Some(Runtime::Java));
        assert_eq!(classify("deno.exe", &custom), Some(Runtime::Deno));
        assert_eq!(classify("bun.exe", &custom), Some(Runtime::Bun));
    }

    #[test]
    fn reconoce_los_nombres_que_añade_el_usuario() {
        let custom = vec!["docker".to_string(), "go".to_string()];

        assert_eq!(classify("docker.exe", &custom), Some(Runtime::Other));
        assert_eq!(classify("GO.EXE", &custom), Some(Runtime::Other));
        // Los integrados mandan sobre la lista del usuario.
        assert_eq!(classify("node.exe", &custom), Some(Runtime::Node));
        // Exacto, no por prefijo: "golang" no es "go".
        assert_eq!(classify("golang.exe", &custom), None);
        assert_eq!(classify("dockerd.exe", &custom), None);
    }

    /// El criterio negativo de T12-01: lo que NO se vigila aunque lo pida el usuario.
    #[test]
    fn los_procesos_criticos_no_se_vigilan_aunque_se_añadan() {
        let custom: Vec<String> = ["csrss", "svchost", "lsass", "winlogon", "system", "docker"]
            .iter()
            .map(|s| s.to_string())
            .collect();

        for nombre in ["csrss.exe", "Svchost.EXE", "lsass", "winlogon.exe", "System"] {
            assert_eq!(classify(nombre, &custom), None, "{nombre} no deberia vigilarse");
        }
        // El resto de la lista del usuario sigue valiendo.
        assert_eq!(classify("docker.exe", &custom), Some(Runtime::Other));
        // La lista se compara normalizada: un nombre en mayusculas o con `.exe` no la esquiva.
        assert!(CRITICOS
            .iter()
            .all(|c| *c == c.to_lowercase() && !c.ends_with(".exe")));
    }

    /// La misma regla, por el camino que de verdad cierra: con `svchost` en la lista del usuario,
    /// `kill_many` se niega a cerrar un proceso que se llama así.
    ///
    /// El proceso es una **copia de `PING.EXE` renombrada** en una carpeta temporal, lanzada por la
    /// prueba: a `kill_many` solo le llega su PID. Pasarle el de un `svchost` de verdad habría sido
    /// más directo, pero si la guardia fallara, la prueba cerraría un proceso del sistema.
    #[test]
    fn kill_many_no_cierra_un_proceso_critico_aunque_este_en_la_lista() {
        let origen = std::path::Path::new(r"C:\Windows\System32\PING.EXE");
        let carpeta = std::env::temp_dir().join(format!("pdk_critico_{}", std::process::id()));
        let disfrazado = carpeta.join("svchost.exe");
        if std::fs::create_dir_all(&carpeta).is_err() || std::fs::copy(origen, &disfrazado).is_err()
        {
            omitir("no se pudo preparar la copia de PING.EXE");
            return;
        }
        let Ok(mut hijo) = std::process::Command::new(&disfrazado)
            .args(["-n", "60", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .spawn()
        else {
            let _ = std::fs::remove_dir_all(&carpeta);
            omitir("no se pudo lanzar la copia");
            return;
        };
        let pid = hijo.id();
        let target = Pid::from_u32(pid);

        let mut sys = new_system();
        sys.refresh_processes_specifics(
            ProcessesToUpdate::Some(&[target]),
            true,
            ProcessRefreshKind::nothing(),
        );
        let nombre = sys
            .process(target)
            .map(|p| p.name().to_string_lossy().into_owned());

        let custom = vec!["svchost".to_string()];
        let rechazo = kill_many(&mut sys, &custom, SIN_EXTRAS, vec![pid], &HashMap::new(), crate::storage::Language::Es);
        let sigue_vivo = matches!(hijo.try_wait(), Ok(None));

        let _ = hijo.kill();
        let _ = hijo.wait();
        let _ = std::fs::remove_dir_all(&carpeta);

        assert_eq!(
            nombre.as_deref().map(str::to_lowercase).as_deref(),
            Some("svchost.exe"),
            "la prueba no demuestra nada si el proceso no se llama svchost.exe"
        );
        assert!(!rechazo[0].killed, "un proceso llamado svchost no deberia cerrarse");
        assert!(sigue_vivo, "la guardia devolvio error pero el proceso murio igual");
    }

    /// Lanza una copia de `PING.EXE` con otro nombre, que dura un minuto si nadie la cierra.
    ///
    /// Para las pruebas que necesitan un proceso propio con un nombre concreto y no pueden
    /// depender de que `node` este instalado. `None` si no se pudo preparar.
    fn lanzar_disfrazado(carpeta: &std::path::Path, nombre: &str) -> Option<std::process::Child> {
        let origen = std::path::Path::new(r"C:\Windows\System32\PING.EXE");
        let copia = carpeta.join(nombre);
        std::fs::create_dir_all(carpeta).ok()?;
        if !copia.exists() {
            std::fs::copy(origen, &copia).ok()?;
        }
        std::process::Command::new(&copia)
            .args(["-n", "60", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .spawn()
            .ok()
    }

    /// T14-10, el criterio negativo: la carpeta de un proceso que no se vigila no se da. El de
    /// esta misma prueba es el ejecutable de `cargo test`, que no es de ningún runtime.
    #[test]
    fn no_da_la_carpeta_de_un_proceso_que_no_se_vigila() {
        let mut sys = new_system();
        let propio = std::process::id();

        let fallo = carpeta_de_trabajo(&mut sys, SIN_EXTRAS, propio);

        assert!(
            matches!(fallo, Err(FalloCarpeta::NoVigilado { .. })),
            "dio la carpeta de un proceso no vigilado: {fallo:?}"
        );
        assert_eq!(
            carpeta_de_trabajo(&mut sys, SIN_EXTRAS, u32::MAX),
            Err(FalloCarpeta::NoExiste { pid: u32::MAX })
        );
    }

    /// Y la de uno vigilado, sí: la carpeta desde la que se lanzó.
    #[test]
    fn da_la_carpeta_de_trabajo_de_un_proceso_vigilado() {
        let carpeta = std::env::temp_dir().join(format!("pdk_carpeta_{}", std::process::id()));
        let custom = vec!["pdk-carpeta".to_string()];
        let Some(mut hijo) = lanzar_disfrazado(&carpeta, "pdk-carpeta.exe") else {
            omitir("no se pudo lanzar la copia de PING.EXE");
            return;
        };
        let pid = hijo.id();
        // `lanzar_disfrazado` no fija la carpeta de trabajo: el hijo hereda la de la prueba.
        let esperada = std::env::current_dir().expect("carpeta de la prueba");

        let mut sys = new_system();
        let mut leida = carpeta_de_trabajo(&mut sys, &custom, pid);
        for _ in 0..20 {
            if leida.is_ok() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
            leida = carpeta_de_trabajo(&mut sys, &custom, pid);
        }
        let _ = hijo.kill();
        let _ = hijo.wait();
        let _ = std::fs::remove_dir_all(&carpeta);

        let leida = leida.expect("la carpeta de un vigilado");
        let normal = |p: &std::path::Path| p.to_string_lossy().trim_end_matches('\\').to_lowercase();
        assert_eq!(normal(&leida), normal(&esperada));
    }

    /// T12-09. Dos procesos con el mismo nombre, lanzados con mas de un segundo de diferencia.
    ///
    /// No se puede obligar a Windows a reutilizar un PID, asi que se prueba lo que la guardia
    /// compara: se pide cerrar el segundo diciendo que la ventana lo vio arrancar **cuando arranco
    /// el primero**. Es exactamente lo que ve `kill_one` cuando el primero muere y el segundo
    /// hereda su numero: mismo PID, mismo nombre, otra hora de arranque.
    #[test]
    fn no_cierra_un_proceso_que_arranco_en_otro_momento_que_el_que_vio_la_ventana() {
        let carpeta = std::env::temp_dir().join(format!("pdk_gemelos_{}", std::process::id()));
        let custom = vec!["pdk-gemelo".to_string()];

        let Some(mut primero) = lanzar_disfrazado(&carpeta, "pdk-gemelo.exe") else {
            omitir("no se pudo lanzar la copia de PING.EXE");
            return;
        };
        // La hora de arranque que da sysinfo va en segundos: con menos separacion, los dos
        // procesos podrian compartirla y la prueba no distinguiria nada.
        std::thread::sleep(std::time::Duration::from_millis(1500));
        let Some(mut segundo) = lanzar_disfrazado(&carpeta, "pdk-gemelo.exe") else {
            let _ = primero.kill();
            let _ = primero.wait();
            omitir("no se pudo lanzar la segunda copia");
            return;
        };

        let mut sys = new_system();
        let lista = collect_processes(&mut sys, &custom);
        let arranque = |pid: u32| lista.iter().find(|p| p.pid == pid).map(|p| p.start_time);
        let (Some(del_primero), Some(del_segundo)) = (arranque(primero.id()), arranque(segundo.id()))
        else {
            panic!("los dos procesos lanzados tienen que salir en la lista");
        };

        // La ventana cree que el PID del segundo es un proceso que arranco cuando el primero.
        let viejo: HashMap<u32, u64> = [(segundo.id(), del_primero)].into();
        let rechazo = kill_many(&mut sys, &custom, SIN_EXTRAS, vec![segundo.id()], &viejo, crate::storage::Language::Es);
        let sigue_vivo = matches!(segundo.try_wait(), Ok(None));

        // Y con la hora de arranque que de verdad tiene, se cierra.
        let bueno: HashMap<u32, u64> = [(segundo.id(), del_segundo)].into();
        let aceptado = kill_many(&mut sys, &custom, SIN_EXTRAS, vec![segundo.id()], &bueno, crate::storage::Language::Es);

        let _ = primero.kill();
        let _ = primero.wait();
        let _ = segundo.kill();
        let _ = segundo.wait();
        let _ = std::fs::remove_dir_all(&carpeta);

        assert_ne!(
            del_primero, del_segundo,
            "la prueba no demuestra nada si los dos arrancaron en el mismo segundo"
        );
        assert!(!rechazo[0].killed, "se cerro un proceso que no es el que vio la ventana");
        assert_eq!(
            rechazo[0].error.as_deref(),
            Some(crate::textos::fallo_cierre(
                crate::storage::Language::Es,
                &FalloCierre::NoExiste { pid: segundo.id() }
            ).as_str()),
            "lo que ha pasado es que el proceso pedido ya no existe"
        );
        assert!(sigue_vivo, "la guardia devolvio error pero el proceso murio igual");
        assert!(aceptado[0].killed, "con su propia hora de arranque, se tiene que poder cerrar");
    }

    /// El menu de la bandeja ofrece "Cerrar todos los Node/Python/.NET". Si esa
    /// seleccion se equivocara, el usuario mataria procesos que no pidio y sin
    /// ventana abierta para verlo venir, asi que se comprueba que cada runtime
    /// solo devuelve los suyos.
    ///
    /// ⚠️ **Se comprueba el criterio negativo —que no cuele un PID ajeno— y no que
    /// los conteos cuadren.** La version anterior tomaba dos fotos del sistema y
    /// exigia que fueran identicas, cosa que en una maquina de desarrollo no se
    /// sostiene: los procesos van y vienen entre una lectura y la siguiente. Fallo
    /// de verdad (15 contra 13) en cuanto otro test empezo a lanzar servidores node
    /// en paralelo, y ya era fragil antes por el node de
    /// `reporta_cpu_de_un_proceso_ocupado`. Lo que importa aqui es a quien NO se
    /// mata, que es ademas la regla de la casa para todo lo que cierra procesos.
    #[test]
    fn selecciona_solo_los_pids_del_runtime_pedido() {
        let mut sys = new_system();

        for runtime in Runtime::BUILT_INS {
            let elegidos = pids_of_runtime(&mut sys, SIN_EXTRAS, SIN_EXTRAS, runtime);
            // Foto inmediatamente posterior con la que contrastar.
            let ahora = collect_processes(&mut sys, SIN_EXTRAS);

            for pid in &elegidos {
                match ahora.iter().find(|p| p.pid == *pid) {
                    Some(p) => assert_eq!(
                        p.runtime,
                        runtime,
                        "{} incluyo el PID {pid}, que es de {}",
                        runtime.label(),
                        p.runtime.label()
                    ),
                    // Murio entre las dos lecturas. No demuestra nada malo: lo que
                    // no puede pasar es devolver un PID vivo de otro runtime.
                    None => continue,
                }
            }
        }
    }

    /// El Auto-Kill cierra sin confirmacion, asi que su criterio se prueba con
    /// numeros exactos: quien esta justo en el umbral **no** muere, y quien no
    /// llega tampoco. Un `>=` por descuido aqui cerraria procesos sanos.
    #[test]
    fn el_auto_kill_solo_elige_a_quien_pasa_del_umbral() {
        fn falso(pid: u32, memory_mb: f64) -> ProcessInfo {
            ProcessInfo {
                pid,
                name: "node.exe".into(),
                runtime: Runtime::Node,
                cpu: 0.0,
                memory_mb,
                run_time_secs: 0,
                start_time: 0,
                ports: Vec::new(),
                idle_secs: 0,
                zombie: false,
                script: None,
                project: None,
                protected: false,
            }
        }

        let lista = vec![
            falso(1, 2048.5), // pasado
            falso(2, 2048.0), // justo en el limite
            falso(3, 300.0),  // muy por debajo
            falso(4, 9000.0), // pasadisimo
        ];

        let elegidos: Vec<u32> = over_memory_limit(&lista, 2048)
            .iter()
            .map(|p| p.pid)
            .collect();
        assert_eq!(elegidos, vec![1, 4]);

        // Sin nadie por encima, no se toca a nadie.
        assert!(over_memory_limit(&lista, 16_384).is_empty());
    }

    /// Proceso de mentira para los tests del Zombie Finder.
    fn parado(pid: u32, cpu: f32, ports: Vec<u16>) -> ProcessInfo {
        ProcessInfo {
            pid,
            name: "node.exe".into(),
            runtime: Runtime::Node,
            cpu,
            memory_mb: 300.0,
            run_time_secs: 3600,
            start_time: 0,
            ports,
            idle_secs: 0,
            zombie: false,
            script: None,
            project: None,
            protected: false,
        }
    }

    const MINUTO: u64 = 60_000;

    #[test]
    fn marca_zombi_solo_tras_el_tiempo_configurado() {
        let mut watch = ZombieWatch::default();
        let mut lista = vec![parado(1, 0.0, vec![3000])];

        watch.track(&mut lista, 0, Some(10));
        assert_eq!(lista[0].idle_secs, 0);
        assert!(!lista[0].zombie, "acaba de empezar la racha");

        watch.track(&mut lista, 9 * MINUTO, Some(10));
        assert_eq!(lista[0].idle_secs, 540);
        assert!(!lista[0].zombie, "aun no llega al umbral");

        watch.track(&mut lista, 10 * MINUTO, Some(10));
        assert!(lista[0].zombie, "10 minutos parado y con el puerto ocupado");
    }

    #[test]
    fn moverse_rompe_la_racha() {
        let mut watch = ZombieWatch::default();
        let mut lista = vec![parado(1, 0.0, vec![3000])];

        watch.track(&mut lista, 0, Some(5));
        watch.track(&mut lista, 10 * MINUTO, Some(5));
        assert!(lista[0].zombie);

        // Vuelve a trabajar: deja de ser zombi al instante.
        lista[0].cpu = 12.0;
        watch.track(&mut lista, 11 * MINUTO, Some(5));
        assert!(!lista[0].zombie);

        // Y cuando se para otra vez, la cuenta arranca de cero.
        lista[0].cpu = 0.0;
        watch.track(&mut lista, 12 * MINUTO, Some(5));
        assert_eq!(lista[0].idle_secs, 0);
        assert!(!lista[0].zombie);
    }

    /// Sin esta condicion la funcion no sirve de nada: casi todo proceso de
    /// desarrollo en reposo marca 0 % de CPU, asi que la tabla entera saldria
    /// resaltada y el aviso dejaria de significar algo.
    #[test]
    fn un_proceso_parado_sin_puerto_no_es_zombi() {
        let mut watch = ZombieWatch::default();
        let mut lista = vec![parado(1, 0.0, vec![])];

        watch.track(&mut lista, 0, Some(1));
        watch.track(&mut lista, 60 * MINUTO, Some(1));

        assert_eq!(lista[0].idle_secs, 3600, "el tiempo si se cuenta");
        assert!(!lista[0].zombie, "pero sin puerto no molesta a nadie");
    }

    #[test]
    fn apagado_no_marca_nada_y_olvida_las_rachas() {
        let mut watch = ZombieWatch::default();
        let mut lista = vec![parado(1, 0.0, vec![3000])];

        watch.track(&mut lista, 0, Some(5));
        watch.track(&mut lista, 30 * MINUTO, None);
        assert!(!lista[0].zombie);
        assert_eq!(lista[0].idle_secs, 0);

        // Al reactivarlo, la racha empieza de nuevo: mientras estuvo apagado no
        // habia nadie mirando y contar ese rato seria inventarselo.
        watch.track(&mut lista, 31 * MINUTO, Some(5));
        assert_eq!(lista[0].idle_secs, 0);
    }

    /// La app vive dias en la bandeja: si el seguimiento no soltara los PIDs
    /// muertos, el mapa creceria sin fin y un PID reciclado por Windows heredaria
    /// la racha del proceso anterior.
    #[test]
    fn olvida_los_pids_que_desaparecen() {
        let mut watch = ZombieWatch::default();
        let mut lista = vec![parado(1, 0.0, vec![3000])];
        watch.track(&mut lista, 0, Some(5));

        let mut sin_el = vec![parado(2, 0.0, vec![4000])];
        watch.track(&mut sin_el, 10 * MINUTO, Some(5));

        // El 1 vuelve (mismo PID, proceso nuevo): no debe heredar nada.
        let mut vuelve = vec![parado(1, 0.0, vec![3000])];
        watch.track(&mut vuelve, 20 * MINUTO, Some(5));
        assert_eq!(vuelve[0].idle_secs, 0);
        assert!(!vuelve[0].zombie);
    }

    /// El riesgo de leer los puertos una sola vez por lote es **cruzarlos**: que el
    /// puerto de un proceso acabe apuntado en el resultado de otro, o que se pierda.
    /// Y eso no se ve en la UI —el numero sale igual de plausible—, solo en el
    /// historial, cuando ya no hay forma de saber que era verdad.
    ///
    /// Se prueba con dos servidores de verdad, cada uno en su puerto, matados en el
    /// mismo lote. Los lanza el propio test y solo mata esos dos.
    #[test]
    fn un_lote_no_cruza_los_puertos_de_cada_proceso() {
        const A: u16 = 45871;
        const B: u16 = 45872;

        fn servidor(puerto: u16) -> Option<std::process::Child> {
            std::process::Command::new("node")
                .arg("-e")
                .arg(format!("require('net').createServer().listen({puerto})"))
                .spawn()
                .ok()
        }

        let (Some(mut uno), Some(mut dos)) = (servidor(A), servidor(B)) else {
            omitir("sin node instalado");
            return;
        };
        let (pid_uno, pid_dos) = (uno.id(), dos.id());

        // Esperar a que los dos esten escuchando de verdad.
        let mut listos = false;
        for _ in 0..50 {
            let mapa = listening_ports();
            if mapa.get(&pid_uno).is_some_and(|p| p.contains(&A))
                && mapa.get(&pid_dos).is_some_and(|p| p.contains(&B))
            {
                listos = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }

        if !listos {
            // Puertos ocupados u otro estorbo del entorno: se limpia y se sale sin
            // dar un fallo que no es del codigo.
            let _ = uno.kill();
            let _ = dos.kill();
            let _ = uno.wait();
            let _ = dos.wait();
            omitir("los servidores de prueba no llegaron a escuchar");
            return;
        }

        let mut sys = new_system();
        let outcomes = kill_many(&mut sys, SIN_EXTRAS, SIN_EXTRAS, vec![pid_uno, pid_dos], &HashMap::new(), crate::storage::Language::Es);

        // Recoger a los hijos pase lo que pase, antes de cualquier asercion.
        let _ = uno.wait();
        let _ = dos.wait();

        assert_eq!(outcomes.len(), 2);
        let de = |pid: u32| {
            outcomes
                .iter()
                .find(|o| o.pid == pid)
                .unwrap_or_else(|| panic!("falta el resultado del PID {pid}"))
        };

        assert!(de(pid_uno).killed, "no se pudo cerrar el primero");
        assert!(de(pid_dos).killed, "no se pudo cerrar el segundo");

        // Cada uno con SU puerto, y sin el del otro: es lo que se romperia al
        // compartir el mapa entre las dos llamadas.
        assert!(
            de(pid_uno).freed_ports.contains(&A),
            "el primero deberia liberar el {A}, y trajo {:?}",
            de(pid_uno).freed_ports
        );
        assert!(
            !de(pid_uno).freed_ports.contains(&B),
            "el primero se quedo con el puerto del segundo"
        );
        assert!(
            de(pid_dos).freed_ports.contains(&B),
            "el segundo deberia liberar el {B}, y trajo {:?}",
            de(pid_dos).freed_ports
        );
        assert!(
            !de(pid_dos).freed_ports.contains(&A),
            "el segundo se quedo con el puerto del primero"
        );
    }

    /// **La prueba obligatoria de la casa, que le faltaba justo a la guardia mas importante.**
    ///
    /// `kill_one` comprueba con `classify` que el PID recibido sea de un runtime vigilado, y es lo
    /// unico que separa un comando expuesto al frontend de un "mata cualquier proceso del sistema".
    /// Hasta la revision del 2026-08-18 las pruebas solo ejercitaban `kill_many` **en positivo**:
    /// un refactor de `classify`, del orden de las comprobaciones o del refresco previo podia
    /// desactivar la guardia y dejar los 49 tests en verde.
    ///
    /// Se prueba con las dos mitades, y la segunda es la que da valor a la primera: con `cmd.exe`
    /// **sin** vigilar, `kill_many` tiene que negarse y el proceso seguir vivo; declarandolo como
    /// nombre propio, el mismo PID muere. Asi queda demostrado que lo que bloquea es la guardia y
    /// no que el proceso fuera inmatable por otro motivo (permisos, por ejemplo), que es como esta
    /// prueba podria pasar sin probar nada.
    ///
    /// El proceso lo lanza y lo recoge el propio test: la regla de que ninguna prueba toca los
    /// procesos del usuario no se rompe ni aqui.
    #[test]
    fn la_guardia_se_niega_a_matar_lo_que_no_esta_vigilado() {
        // `ping` a la direccion local: dura lo suficiente, no necesita consola ni entrada -que es
        // lo que descarta a `timeout` y a `pause`- y su padre es un cmd.exe, que NO esta vigilado.
        let Ok(mut ajeno) = std::process::Command::new("cmd")
            .args(["/c", "ping", "-n", "60", "127.0.0.1"])
            .stdout(std::process::Stdio::null())
            .spawn()
        else {
            omitir("no se pudo lanzar cmd.exe");
            return;
        };
        let pid = ajeno.id();
        let target = Pid::from_u32(pid);

        let mut sys = new_system();
        let mut visible = false;
        for _ in 0..40 {
            sys.refresh_processes_specifics(
                ProcessesToUpdate::Some(&[target]),
                true,
                ProcessRefreshKind::nothing(),
            );
            if sys.process(target).is_some() {
                visible = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        if !visible {
            let _ = ajeno.kill();
            let _ = ajeno.wait();
            omitir("el proceso de prueba no llego a verse");
            return;
        }

        // 1. Sin vigilar: la guardia tiene que cortar.
        let rechazo = kill_many(&mut sys, SIN_EXTRAS, SIN_EXTRAS, vec![pid], &HashMap::new(), crate::storage::Language::Es);

        // ¿Sigue vivo? Se mira ANTES de limpiar, que es la comprobacion que de verdad importa:
        // que la guardia no solo devolviera un error, sino que ademas no matara nada.
        sys.refresh_processes_specifics(
            ProcessesToUpdate::Some(&[target]),
            true,
            ProcessRefreshKind::nothing(),
        );
        let sigue_vivo = sys.process(target).is_some();

        // 2. Declarandolo vigilado, el mismo PID si muere.
        let permitido = vec!["cmd".to_string()];
        let aceptado = kill_many(&mut sys, &permitido, SIN_EXTRAS, vec![pid], &HashMap::new(), crate::storage::Language::Es);

        // Recoger al hijo pase lo que pase, antes de cualquier asercion.
        let _ = ajeno.kill();
        let _ = ajeno.wait();

        assert_eq!(rechazo.len(), 1);
        assert!(
            !rechazo[0].killed,
            "cmd.exe no es un runtime vigilado y no deberia haberse podido matar"
        );
        assert!(
            rechazo[0]
                .error
                .as_deref()
                .unwrap_or_default()
                .contains("vigilado"),
            "el error deberia decir que no esta vigilado, y dijo {:?}",
            rechazo[0].error
        );
        assert!(
            rechazo[0].freed_ports.is_empty(),
            "un cierre rechazado no libera ningun puerto"
        );
        assert!(
            sigue_vivo,
            "la guardia devolvio error pero el proceso murio igual"
        );
        assert!(
            aceptado[0].killed,
            "con el nombre vigilado el mismo PID tiene que morir; si no, esta prueba no demuestra \
             que lo que bloquea sea la guardia"
        );
    }

    #[test]
    fn lee_procesos_reales_del_sistema() {
        let mut sys = new_system();
        warm_up_cpu(&mut sys, SIN_EXTRAS);
        let processes = collect_processes(&mut sys, SIN_EXTRAS);

        println!("Encontrados {} procesos de desarrollo:", processes.len());
        for p in &processes {
            println!(
                "  [{:>6}] {:<14} {:>6.1}% CPU  {:>7.0} MB  puertos {:?}",
                p.pid, p.name, p.cpu, p.memory_mb, p.ports
            );
        }

        for p in &processes {
            assert!(p.pid > 0, "PID invalido");
            assert!(!p.name.is_empty(), "nombre vacio");
            assert!(p.memory_mb > 0.0, "{} sin memoria residente", p.name);
            assert!(
                p.cpu >= 0.0 && p.cpu <= 100.0,
                "CPU fuera de rango: {}",
                p.cpu
            );
        }

        for pair in processes.windows(2) {
            assert!(
                pair[0].memory_mb >= pair[1].memory_mb,
                "la lista no viene ordenada por memoria descendente"
            );
        }
    }

    /// Un `ProcessInfo` con lo justo para las cuentas del medidor.
    fn con_consumo(pid: u32, cpu: f32, memory_mb: f64) -> ProcessInfo {
        ProcessInfo {
            pid,
            name: "node.exe".into(),
            runtime: Runtime::Node,
            cpu,
            memory_mb,
            run_time_secs: 0,
            start_time: 0,
            ports: Vec::new(),
            idle_secs: 0,
            zombie: false,
            script: None,
            project: None,
            protected: false,
        }
    }

    #[test]
    fn el_total_del_entorno_suma_lo_que_consume_cada_proceso() {
        let lista = [
            con_consumo(1, 2.5, 100.0),
            con_consumo(2, 1.25, 250.5),
            con_consumo(3, 0.0, 12.0),
        ];

        let (cpu, mb) = dev_totals(&lista);

        assert!((cpu - 3.75).abs() < f32::EPSILON, "CPU sumada: {cpu}");
        assert!((mb - 362.5).abs() < f64::EPSILON, "RAM sumada: {mb}");
    }

    /// Sin procesos vigilados el medidor tiene que decir cero, no heredar la
    /// ultima cifra ni inventarse nada: es el caso de quien abre la app sin tener
    /// levantado ningun servidor.
    #[test]
    fn sin_procesos_vigilados_el_entorno_no_consume_nada() {
        assert_eq!(dev_totals(&[]), (0.0, 0.0));
    }

    #[test]
    fn mide_el_equipo_con_cifras_creibles() {
        let mut sys = new_system();
        warm_up_cpu(&mut sys, SIN_EXTRAS);
        let lista = collect_processes(&mut sys, SIN_EXTRAS);
        let uso = collect_system_usage(&mut sys, &lista);

        println!(
            "equipo: {:.1} % CPU, {:.0} de {:.0} MB | entorno: {:.1} % CPU, {:.0} MB",
            uso.cpu, uso.used_memory_mb, uso.total_memory_mb, uso.dev_cpu, uso.dev_memory_mb
        );

        assert!(
            uso.total_memory_mb > 0.0,
            "sin RAM instalada no hay contra que comparar: {}",
            uso.total_memory_mb
        );
        assert!(
            uso.used_memory_mb > 0.0 && uso.used_memory_mb <= uso.total_memory_mb,
            "RAM en uso fuera de rango: {} de {}",
            uso.used_memory_mb,
            uso.total_memory_mb
        );
        assert!(
            (0.0..=100.0).contains(&uso.cpu),
            "CPU del equipo fuera de 0-100: {}",
            uso.cpu
        );

        // La parte del entorno tiene que cuadrar con la lista que se acaba de leer,
        // que es lo unico que se puede afirmar sin depender de la maquina.
        let (cpu, mb) = dev_totals(&lista);
        assert_eq!(uso.dev_cpu, cpu);
        assert_eq!(uso.dev_memory_mb, mb);
    }

    /// Regresion del motivo por el que `warm_up_cpu` mide **tambien el equipo**.
    ///
    /// La primera lectura de un `System` recien creado no se compara contra nada, y
    /// sysinfo la resuelve devolviendo **100 %**: no falla hacia cero, que es lo que
    /// uno espera y lo que se dio por hecho al escribir esto. Medido el 2026-08-07
    /// con la maquina al 10 % real, y da igual cuanto se espere antes de preguntar
    /// —no es cuestion de dejar pasar `MINIMUM_CPU_UPDATE_INTERVAL`, es que falta la
    /// muestra anterior—.
    ///
    /// Sin el calentamiento, el sidebar se abre diciendo que el equipo esta al tope.
    /// La primera version de este test comprobaba `> 0.0` y **pasaba igual con el
    /// calentamiento quitado**, porque 100 tambien es mayor que cero.
    #[test]
    fn el_calentamiento_deja_medible_la_cpu_del_equipo() {
        let mut sys = new_system();
        warm_up_cpu(&mut sys, SIN_EXTRAS);
        let lista = collect_processes(&mut sys, SIN_EXTRAS);
        let uso = collect_system_usage(&mut sys, &lista);

        println!("CPU del equipo tras el calentamiento: {:.3} %", uso.cpu);
        assert!(
            uso.cpu < 100.0,
            "el equipo reporto {} %: es la lectura pegada al tope de un System sin \
             muestra previa, o sea que falta el calentamiento",
            uso.cpu
        );
    }

    /// Regresion de un bug real: con `System::new()` la lista de CPUs queda vacia,
    /// sysinfo multiplica por 0 nucleos y **todos** los procesos reportan 0 % de
    /// CPU. Los tests anteriores no lo cazaban porque los procesos de la maquina
    /// estaban ociosos y 0 % era una respuesta plausible.
    #[test]
    fn reporta_cpu_de_un_proceso_ocupado() {
        // 60 s y no los 4 que tenía: la prueba cierra el proceso ella misma en cuanto lo ha medido,
        // así que el plazo solo está para que no quede huérfano si la prueba muere. Con 4 s, y el
        // equipo cargado por el resto de la suite, el proceso se acababa antes de que la lista
        // llegara a leerlo, y la prueba fallaba por «no sale en la lista»: pasó en el dry run de
        // la v1.9.1. Los demás procesos de prueba de este archivo ya vivían 60 s.
        let mut child = match std::process::Command::new("node")
            .arg("-e")
            .arg("const fin=Date.now()+60000;let a=0;while(Date.now()<fin){a+=Math.sqrt(a)}")
            .spawn()
        {
            Ok(child) => child,
            Err(_) => {
                omitir("sin node instalado");
                return;
            }
        };

        let mut sys = new_system();
        warm_up_cpu(&mut sys, SIN_EXTRAS);
        let processes = collect_processes(&mut sys, SIN_EXTRAS);

        let busy = processes.iter().find(|p| p.pid == child.id()).cloned();
        let _ = child.kill();
        let _ = child.wait();

        let busy = busy.expect("el proceso node de prueba deberia salir en la lista");
        println!(
            "proceso ocupado: {:.2} % CPU ({} nucleos)",
            busy.cpu,
            sys.cpus().len()
        );

        // Un nucleo saturado son 100/nucleos: 6.25 % con 16, 1.6 % con 64. El
        // umbral de 1 % aguanta cualquier equipo razonable sin dar falsos fallos.
        assert!(
            busy.cpu > 1.0,
            "un proceso quemando un nucleo entero reporto {} %",
            busy.cpu
        );
    }
}

#[cfg(test)]
mod tests_puertos_liberados {
    use super::*;

    fn salida(pid: u32, ports: &[u16]) -> KillOutcome {
        KillOutcome {
            pid,
            killed: true,
            error: None,
            freed_ports: ports.to_vec(),
            name: "node.exe".into(),
            script: None,
            project: None,
        }
    }

    /// Dos procesos pueden soltar el mismo puerto -uno escuchando en IPv4 y otro en IPv6, o un
    /// padre y su hijo-, y anunciarlo dos veces en la misma notificacion queda a medio hacer.
    #[test]
    fn los_puertos_salen_ordenados_y_sin_repetir() {
        let outcomes = vec![
            salida(100, &[5173, 3000]),
            salida(200, &[3000]),
            salida(300, &[]),
        ];

        assert_eq!(freed_ports(&outcomes), vec![3000, 5173]);
    }

    #[test]
    fn sin_puertos_no_hay_nada_que_anunciar() {
        assert!(freed_ports(&[salida(100, &[])]).is_empty());
        assert!(freed_ports(&[]).is_empty());
    }
}

#[cfg(test)]
mod medicion {
    use super::*;
    use std::time::Instant;

    /// Cuanto cuesta un ciclo del poller, que es lo que corre cada dos segundos durante dias.
    ///
    /// **`#[ignore]` a proposito: mide e imprime, no afirma nada.** Un umbral de tiempo en una
    /// prueba es inestable por definicion —depende de la maquina, de lo que este corriendo y de si
    /// el disco esta ocupado— y acabaria ignorandose o quitandose. Lo que se busca aqui es la cifra
    /// para poder decidir con ella, no una guardia.
    ///
    /// Se ejecuta a mano:
    ///
    /// ```text
    /// cargo test --lib medicion -- --ignored --nocapture
    /// ```
    #[test]
    #[ignore = "medicion, no asercion"]
    fn cuanto_cuesta_un_ciclo() {
        const VUELTAS: u32 = 20;
        let custom: Vec<String> = Vec::new();

        let mut sys = crate::processes::new_system();

        // Primera pasada aparte: sysinfo necesita una muestra previa para el % de CPU, y ademas
        // la primera enumera el arbol entero en frio. Contarla con las demas mezclaria dos cosas.
        let t = Instant::now();
        let _ = collect_processes(&mut sys, &custom);
        let primera = t.elapsed();

        let mut total_ciclo = std::time::Duration::ZERO;
        let mut total_puertos = std::time::Duration::ZERO;
        let mut peor = std::time::Duration::ZERO;
        let mut cuantos = 0usize;

        for _ in 0..VUELTAS {
            let t = Instant::now();
            let puertos = crate::ports::listening_ports();
            total_puertos += t.elapsed();

            let t = Instant::now();
            let lista = collect_processes(&mut sys, &custom);
            let d = t.elapsed();
            total_ciclo += d;
            peor = peor.max(d);
            cuantos = lista.len();

            let _ = puertos;
        }

        let medio = total_ciclo / VUELTAS;
        let medio_puertos = total_puertos / VUELTAS;

        println!("--- coste de un ciclo del poller ---");
        println!("procesos totales del equipo : {}", sys.processes().len());
        println!("procesos vigilados en la lista: {cuantos}");
        println!("primera pasada (en frio)    : {primera:?}");
        println!("ciclo completo, media de {VUELTAS} : {medio:?}");
        println!("ciclo completo, el peor     : {peor:?}");
        println!("de eso, leer los sockets    : {medio_puertos:?}");
        println!(
            "porcentaje del intervalo de 2 s: {:.2} %",
            medio.as_secs_f64() / 2.0 * 100.0
        );
    }

    /// Lo que ocupa en memoria el `System` de sysinfo, que es la estructura que la app mantiene
    /// viva mientras esta en la bandeja. No mide el proceso entero -eso se hace desde fuera-, sino
    /// que el arbol de procesos no crezca por acumular refrescos.
    #[test]
    #[ignore = "medicion, no asercion"]
    fn el_arbol_de_procesos_no_crece_con_los_refrescos() {
        let custom: Vec<String> = Vec::new();
        let mut sys = crate::processes::new_system();

        let _ = collect_processes(&mut sys, &custom);
        let al_principio = sys.processes().len();

        for _ in 0..100 {
            let _ = collect_processes(&mut sys, &custom);
        }
        let al_final = sys.processes().len();

        println!("--- 100 refrescos seguidos ---");
        println!("procesos conocidos al principio: {al_principio}");
        println!("procesos conocidos al final    : {al_final}");
        println!(
            "diferencia: {} (lo normal es que fluctue: la maquina abre y cierra procesos)",
            al_final as i64 - al_principio as i64
        );
    }
}

#[cfg(test)]
mod tests_identidad {
    use super::*;
    use std::path::PathBuf;

    fn cmd(args: &[&str]) -> Vec<OsString> {
        args.iter().map(OsString::from).collect()
    }

    #[test]
    fn un_script_de_node_modules_se_nombra_por_su_paquete() {
        let (script, _) = describe(
            &cmd(&["node.exe", r"C:\web\node_modules\vite\bin\vite.js", "--port", "5173"]),
            None,
        );
        assert_eq!(script.as_deref(), Some("vite"));

        let (script, _) = describe(
            &cmd(&["node.exe", r"C:\app\node_modules\@tauri-apps\cli\tauri.js", "dev"]),
            None,
        );
        assert_eq!(script.as_deref(), Some("@tauri-apps/cli"));
    }

    /// Los lanzadores de npm pasan por `node_modules\.bin\..\paquete`: sin resolver el `..`, el
    /// paquete salia como `.bin`. Rutas copiadas tal cual de la verificacion en vivo.
    #[test]
    fn resuelve_los_lanzadores_de_npm() {
        let (script, _) = describe(
            &cmd(&["node", r"C:\p\node_modules\.bin\\..\vite\bin\vite.js"]),
            None,
        );
        assert_eq!(script.as_deref(), Some("vite"));

        let (script, _) = describe(
            &cmd(&["node", r"C:\p\node_modules\.bin\\..\@tauri-apps\cli\tauri.js", "dev"]),
            None,
        );
        assert_eq!(script.as_deref(), Some("@tauri-apps/cli"));

        let (script, _) = describe(&cmd(&["node", r"C:\p\node_modules\.bin\vite"]), None);
        assert_eq!(script.as_deref(), Some("vite"));
    }

    #[test]
    fn fuera_de_node_modules_sale_el_archivo_sin_la_ruta() {
        let (script, _) = describe(&cmd(&["node", "--inspect", "/srv/api/server.js"]), None);
        assert_eq!(script.as_deref(), Some("server.js"));

        let (script, _) = describe(
            &cmd(&["dotnet.exe", "exec", r"C:\bin\Microsoft.CodeAnalysis.LanguageServer.dll"]),
            None,
        );
        assert_eq!(
            script.as_deref(),
            Some("Microsoft.CodeAnalysis.LanguageServer.dll")
        );
    }

    #[test]
    fn un_modulo_de_python_se_nombra_como_modulo() {
        let (script, _) = describe(&cmd(&["python.exe", "-m", "uvicorn", "main:app"]), None);
        assert_eq!(script.as_deref(), Some("-m uvicorn"));
    }

    /// **Lo que no puede pasar**: que el codigo en linea, o cualquier argumento, acabe en la tabla.
    /// Un `-e` puede llevar una URL con credenciales; se enseña que es codigo en linea y nada mas.
    #[test]
    fn el_codigo_en_linea_no_se_muestra() {
        let (script, _) = describe(
            &cmd(&["node", "-e", "fetch('https://user:secreto@host')"]),
            None,
        );
        assert_eq!(script.as_deref(), Some("-e"));
    }

    /// Lo que promete el README en Privacidad (T12-29): una opción con `=` no se enseña nunca. La
    /// otra mitad, que con el valor aparte sí se enseña, se fija también para que el README no se
    /// quede diciendo algo que ya no pase.
    #[test]
    fn una_opcion_con_igual_no_se_muestra_y_con_espacio_si() {
        let (con_igual, _) = describe(&cmd(&["node", "--token=abc123", "server.js"]), None);
        assert_eq!(con_igual.as_deref(), Some("server.js"));

        let (con_espacio, _) = describe(&cmd(&["node", "--token", "abc123", "server.js"]), None);
        assert_eq!(con_espacio.as_deref(), Some("abc123"));
    }

    /// T12-10. El primer argumento sin guion se tomaba por el script, y con una opcion que lleva
    /// su valor aparte ese argumento es **el valor**: `node -r ts-node/register app.ts` salia como
    /// «register» y `python -X utf8 app.py` como «utf8». La etiqueta equivocada en la columna que
    /// existe para no cerrar a ciegas.
    #[test]
    fn el_valor_de_una_opcion_conocida_no_se_toma_por_el_script() {
        let script = |args: &[&str]| describe(&cmd(args), None).0;

        assert_eq!(
            script(&["node", "-r", "ts-node/register", "app.ts"]).as_deref(),
            Some("app.ts")
        );
        assert_eq!(script(&["python", "-X", "utf8", "app.py"]).as_deref(), Some("app.py"));

        // Las demas de la lista, una por runtime y forma.
        assert_eq!(
            script(&["node", "--require", "dotenv/config", "--import", "tsx", "server.mjs"])
                .as_deref(),
            Some("server.mjs")
        );
        assert_eq!(
            script(&["node", "--loader", "ts-node/esm", "--conditions", "development", "main.ts"])
                .as_deref(),
            Some("main.ts")
        );
        assert_eq!(
            script(&["python", "-W", "ignore", "-X", "dev", "manage.py", "runserver"]).as_deref(),
            Some("manage.py")
        );
        assert_eq!(
            script(&["dotnet", "exec", "--runtimeconfig", "app.runtimeconfig.json", "app.dll"])
                .as_deref(),
            Some("app.dll")
        );
    }

    /// El criterio negativo: saltar el valor no puede comerse el script cuando la opcion va pegada
    /// a su valor, ni inventar uno cuando la opcion es lo ultimo de la linea.
    #[test]
    fn saltar_el_valor_de_una_opcion_no_se_come_el_script() {
        let script = |args: &[&str]| describe(&cmd(args), None).0;

        // Con `=` o pegada, la opcion y su valor son un solo argumento: no hay nada que saltar.
        assert_eq!(
            script(&["node", "--require=dotenv/config", "app.js"]).as_deref(),
            Some("app.js")
        );
        assert_eq!(script(&["python", "-Xutf8", "app.py"]).as_deref(), Some("app.py"));
        // Una opcion sin valor, de las que no estan en la lista, tampoco salta nada.
        assert_eq!(script(&["node", "--inspect", "app.js"]).as_deref(), Some("app.js"));
        // La opcion al final, sin su valor: no hay script, y no revienta.
        assert_eq!(script(&["node", "-r"]), None);
        // `-m` sigue ganando aunque venga detras de una opcion con valor.
        assert_eq!(
            script(&["python", "-X", "dev", "-m", "uvicorn", "app:app"]).as_deref(),
            Some("-m uvicorn")
        );
    }

    /// T13-01. Lo que identifica un proceso de Java es su clase principal o su `.jar`, no el
    /// classpath: `-cp a.jar;b.jar Main` salia como `b.jar`. Las lineas son las de verdad del
    /// demonio de Gradle y de un Spring Boot, recortadas.
    #[test]
    fn de_java_sale_la_clase_principal_o_el_jar() {
        let script = |args: &[&str]| describe(&cmd(args), None).0;

        assert_eq!(
            script(&[
                r"C:\Program Files\Java\jdk-21\bin\java.exe",
                "-Xmx512m",
                "-Dfile.encoding=UTF-8",
                "-cp",
                r"C:\Users\u\.gradle\wrapper\dists\gradle-8.5\lib\gradle-launcher-8.5.jar",
                "org.gradle.launcher.daemon.bootstrap.GradleDaemon",
                "8.5",
            ])
            .as_deref(),
            Some("org.gradle.launcher.daemon.bootstrap.GradleDaemon")
        );
        assert_eq!(
            script(&["java", "-jar", r"C:\apps\api\target\api-0.0.1.jar", "--server.port=8080"])
                .as_deref(),
            Some("api-0.0.1.jar")
        );
        assert_eq!(
            script(&[
                "javaw.exe",
                "--add-opens",
                "java.base/java.lang=ALL-UNNAMED",
                "-p",
                r"C:\mods",
                "-m",
                "com.app/com.app.Main",
            ])
            .as_deref(),
            Some("-m com.app/com.app.Main")
        );
        assert_eq!(
            script(&["java", "--source", "21", "Hola.java"]).as_deref(),
            Some("Hola.java")
        );
    }

    #[test]
    fn de_deno_y_bun_sale_lo_que_va_detras_del_verbo() {
        let script = |args: &[&str]| describe(&cmd(args), None).0;

        assert_eq!(script(&["deno.exe", "run", "-A", "main.ts"]).as_deref(), Some("main.ts"));
        assert_eq!(
            script(&["deno", "serve", "--port", "8000", "server.ts"]).as_deref(),
            Some("server.ts")
        );
        assert_eq!(script(&["deno", "task", "dev"]).as_deref(), Some("dev"));
        // El servidor de lenguaje que lanza el editor: `lsp` no es un verbo que saltar.
        assert_eq!(script(&["deno.exe", "lsp"]).as_deref(), Some("lsp"));
        assert_eq!(
            script(&["deno", "run", "-c", "deno.json", "main.ts"]).as_deref(),
            Some("main.ts"),
            "en Deno, -c es el archivo de configuracion y no codigo"
        );

        assert_eq!(script(&["bun.exe", "run", "dev"]).as_deref(), Some("dev"));
        assert_eq!(script(&["bun", "index.ts"]).as_deref(), Some("index.ts"));
        assert_eq!(script(&["bun", "x", "vite"]).as_deref(), Some("vite"));
        assert_eq!(script(&["bunx.exe", "vite"]).as_deref(), Some("vite"));
        // Un script de package.json que se llama como un verbo: el verbo es solo el primero.
        assert_eq!(script(&["bun", "run", "test"]).as_deref(), Some("test"));
        assert_eq!(
            script(&["bun", "--cwd", r"C:\web", "run", "dev"]).as_deref(),
            Some("dev")
        );
    }

    /// Sin nada detras, el verbo es lo unico que dice que hace el proceso.
    #[test]
    fn un_verbo_solo_se_nombra_a_si_mismo() {
        assert_eq!(describe(&cmd(&["deno", "test"]), None).0.as_deref(), Some("test"));
        assert_eq!(describe(&cmd(&["bun", "test", "--watch"]), None).0.as_deref(), Some("test"));
    }

    /// El criterio negativo: el codigo que reciben `deno eval` y `bun exec` no acaba en la tabla,
    /// igual que el de `node -e`. Y las opciones propias de un runtime no cambian como se leen
    /// las de los demas: `-p` sigue siendo codigo en Node aunque en Java lleve una ruta.
    #[test]
    fn el_codigo_de_deno_y_bun_no_se_muestra_y_las_opciones_no_se_cruzan() {
        let script = |args: &[&str]| describe(&cmd(args), None).0;

        assert_eq!(
            script(&["deno", "eval", "fetch('https://user:secreto@host')"]).as_deref(),
            Some("eval")
        );
        assert_eq!(script(&["bun", "exec", "curl -u user:secreto host"]).as_deref(), Some("exec"));
        assert_eq!(script(&["bun", "-e", "console.log(process.env)"]).as_deref(), Some("-e"));

        assert_eq!(script(&["node", "-p", "process.env.TOKEN"]).as_deref(), Some("-p"));
        assert_eq!(script(&["python", "-c", "import os"]).as_deref(), Some("-c"));
        // Un ejecutable que no es ninguno de los tres no hereda sus verbos.
        assert_eq!(script(&["node", "run", "x.js"]).as_deref(), Some("run"));
    }

    #[test]
    fn sin_argumentos_no_hay_script() {
        assert_eq!(describe(&cmd(&["node.exe"]), None).0, None);
        assert_eq!(describe(&[], None).0, None);
    }

    #[test]
    fn de_la_carpeta_solo_el_ultimo_tramo_y_nunca_system32() {
        let (_, proyecto) = describe(&[], Some(&PathBuf::from(r"C:\dev\mi-web")));
        assert_eq!(proyecto.as_deref(), Some("mi-web"));

        let (_, proyecto) = describe(&[], Some(&PathBuf::from(r"C:\Windows\System32")));
        assert_eq!(proyecto, None);

        let (_, proyecto) = describe(&[], Some(&PathBuf::from(r"C:\")));
        assert_eq!(proyecto, None, "la raiz de una unidad no es un proyecto");
    }
}

#[cfg(test)]
mod tests_protegidos {
    use super::*;

    const NADA: &[String] = &[];

    fn fila(pid: u32, name: &str, script: Option<&str>, project: Option<&str>) -> ProcessInfo {
        ProcessInfo {
            pid,
            name: name.into(),
            runtime: Runtime::Node,
            cpu: 0.0,
            memory_mb: 9000.0,
            run_time_secs: 0,
            start_time: 0,
            ports: Vec::new(),
            idle_secs: 0,
            zombie: false,
            script: script.map(Into::into),
            project: project.map(Into::into),
            protected: false,
        }
    }

    #[test]
    fn se_protege_por_ejecutable_script_o_carpeta() {
        let p = fila(1, "node.exe", Some("vite"), Some("Mi-Web"));
        assert!(p.is_protected(&["node".into()]));
        assert!(p.is_protected(&["vite".into()]));
        assert!(p.is_protected(&["mi-web".into()]), "sin distinguir mayusculas");
        assert!(!p.is_protected(NADA));
    }

    /// Exacto y no por contenido: proteger `web` no puede salvar a `mi-web`, ni `api` a `rapid-api`.
    #[test]
    fn la_comparacion_es_exacta_y_no_por_contenido() {
        let p = fila(1, "node.exe", Some("vite"), Some("mi-web"));
        assert!(!p.is_protected(&["web".into()]));
        assert!(!p.is_protected(&["vit".into()]));
        assert!(!p.is_protected(&["nod".into()]));
    }

    /// El Auto-Kill no elige a un protegido por mucho que se pase de RAM.
    #[test]
    fn el_auto_kill_no_elige_a_un_protegido() {
        let mut lista = vec![
            fila(1, "node.exe", Some("vite"), Some("mi-web")),
            fila(2, "node.exe", Some("server.js"), Some("api")),
        ];
        mark_protected(&mut lista, &["mi-web".into()]);

        let elegidos: Vec<u32> = over_memory_limit(&lista, 2048).iter().map(|p| p.pid).collect();
        assert_eq!(elegidos, vec![2]);
    }

    /// Un proceso de verdad, lanzado por la prueba desde una carpeta con nombre propio y protegido
    /// **por esa carpeta**. Cubre las cuatro vias por las que se cierra un proceso:
    ///
    /// - la bandeja (`pids_of_runtime`) y el atajo (`unprotected_pids`) no lo eligen;
    /// - la ventana, que puede mandar el PID que quiera, choca con la guardia de `kill_many`, que
    ///   es tambien por donde pasa el Auto-Kill;
    /// - y el proceso **sigue vivo** despues de todo eso.
    ///
    /// La segunda mitad —sin protegerlo, el mismo PID muere— es la que demuestra que lo que frena
    /// es la proteccion y no otra cosa. Solo mata el proceso que lanza.
    #[test]
    fn un_protegido_no_cae_por_ninguna_via() {
        let carpeta = std::env::temp_dir().join(format!("pdk-protegido-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&carpeta);

        let Ok(hijo) = std::process::Command::new("node")
            .args(["-e", "setTimeout(()=>{},60000)"])
            .current_dir(&carpeta)
            .spawn()
        else {
            omitir("sin node instalado");
            return;
        };
        comprobar_que_no_cae(hijo, &carpeta, Runtime::Node, Some("-e"));
        let _ = std::fs::remove_dir(&carpeta);
    }

    /// La prueba negativa de T13-01. Java entra de fábrica, y lo que lo hace seguro para un
    /// programa que no es de desarrollo —un juego, una aplicación de escritorio— es protegerlo.
    /// Así que la misma comprobación que la de arriba, con un proceso que se llama `java.exe`.
    ///
    /// Una copia de `PING.EXE` con ese nombre y no un Java de verdad: así no depende de que el
    /// equipo lo tenga, y nunca puede tocar uno del usuario. La bandeja y el atajo eligen entre
    /// **todos** los `java` del equipo, pero aquí solo se mira si eligen a este, y solo se cierra él.
    #[test]
    fn un_java_protegido_no_cae_por_ninguna_via() {
        let carpeta = std::env::temp_dir().join(format!("pdk-juego-java-{}", std::process::id()));
        let copia = carpeta.join("java.exe");
        let preparado = std::fs::create_dir_all(&carpeta).is_ok()
            && std::fs::copy(r"C:\Windows\System32\PING.EXE", &copia).is_ok();
        let lanzado = preparado
            .then(|| {
                std::process::Command::new(&copia)
                    .args(["-n", "60", "127.0.0.1"])
                    .current_dir(&carpeta)
                    .stdout(std::process::Stdio::null())
                    .spawn()
                    .ok()
            })
            .flatten();
        let Some(hijo) = lanzado else {
            let _ = std::fs::remove_dir_all(&carpeta);
            omitir("no se pudo lanzar la copia de PING.EXE llamada java.exe");
            return;
        };

        comprobar_que_no_cae(hijo, &carpeta, Runtime::Java, None);
        let _ = std::fs::remove_dir_all(&carpeta);
    }

    /// Lo común de las dos de arriba: `hijo` trabaja en `carpeta`, y se protege por el nombre de
    /// esa carpeta. Cierra a `hijo` al terminar, pase lo que pase.
    fn comprobar_que_no_cae(
        mut hijo: std::process::Child,
        carpeta: &std::path::Path,
        runtime: Runtime,
        script: Option<&str>,
    ) {
        let nombre = carpeta.file_name().unwrap().to_string_lossy().to_lowercase();
        let pid = hijo.id();
        let protegidos = vec![nombre.clone()];

        let mut sys = new_system();

        // Esperar a que se vea con su carpeta: es la lectura que decide.
        let mut visto = None;
        for _ in 0..40 {
            visto = collect_processes(&mut sys, NADA)
                .into_iter()
                .find(|p| p.pid == pid && p.project.is_some());
            if visto.is_some() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        let Some(visto) = visto else {
            let _ = hijo.kill();
            let _ = hijo.wait();
            omitir("no se llego a leer la carpeta del proceso de prueba");
            return;
        };

        let bandeja = pids_of_runtime(&mut sys, NADA, &protegidos, runtime);
        let atajo = unprotected_pids(&mut sys, NADA, &protegidos);
        let ventana = kill_many(&mut sys, NADA, &protegidos, vec![pid], &HashMap::new(), crate::storage::Language::Es);

        sys.refresh_processes_specifics(
            ProcessesToUpdate::Some(&[Pid::from_u32(pid)]),
            true,
            ProcessRefreshKind::nothing(),
        );
        let sigue_vivo = sys.process(Pid::from_u32(pid)).is_some();

        let sin_proteger = kill_many(&mut sys, NADA, NADA, vec![pid], &HashMap::new(), crate::storage::Language::Es);

        let _ = hijo.kill();
        let _ = hijo.wait();

        assert_eq!(visto.runtime, runtime, "la prueba no demuestra nada si no es de {runtime:?}");
        assert_eq!(visto.project.as_deref().map(str::to_lowercase), Some(nombre));
        if script.is_some() {
            assert_eq!(visto.script.as_deref(), script);
        }
        assert!(!bandeja.contains(&pid), "la bandeja eligio a un protegido");
        assert!(!atajo.contains(&pid), "el atajo eligio a un protegido");
        assert!(!ventana[0].killed, "la guardia dejo matar a un protegido");
        assert!(
            ventana[0].error.as_deref().unwrap_or_default().contains("protegido"),
            "{:?}",
            ventana[0].error
        );
        assert!(sigue_vivo, "la guardia devolvio error pero el proceso murio igual");
        assert!(
            sin_proteger[0].killed,
            "sin protegerlo el mismo PID tiene que morir; si no, la prueba no demuestra nada"
        );
        // T14-11: el cierre trae la carpeta del proceso, que es lo que guarda el historial.
        assert_eq!(sin_proteger[0].project, visto.project, "el cierre no trajo la carpeta");
        assert_eq!(sin_proteger[0].script, visto.script);
    }
}
