# Registro de cambios

Qué cambió en cada versión de ProcessDevKill, contado para quien la usa. El **porqué** de cada
decisión está en [CONTEXT.md](CONTEXT.md); lo que falta por hacer, en [ROADMAP.md](ROADMAP.md).

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones siguen
[Versionado Semántico](https://semver.org/lang/es/). Las fechas son las de publicación, en hora de
la República Dominicana (UTC−4). Entre paréntesis, la fase del [ROADMAP](ROADMAP.md) o la tarea de
[la revisión del 2026-08-18](docs/REVISION-2026-08-18.md) de la que salió cada cambio: `Tier 11 · A1`
es la tarea A1 del Tier 11; `T1-01`, la tarea T1-01 de aquella revisión.

> **Reconstrucción aproximada.** Este archivo se creó el 2026-09-25, en la re-auditoría del Tier 12,
> a partir de las notas de los 15 releases publicados en GitHub y de lo que cuentan el ROADMAP y la
> bitácora. Las notas de cada release siguen siendo la versión larga; aquí queda el resumen. Desde la
> próxima versión, este archivo se escribe al cortarla y no después.

## [Sin publicar]

## [1.13.0] — 2026-12-24

La ventana, más de Windows: se abre donde la dejaste, su barra de título sigue al tema de la app y
las barras de scroll son finas y sin flechas.

### Añadido
- **La ventana se abre donde la dejaste**: con su tamaño, en su sitio y maximizada si lo estaba. Si
  estaba en un monitor que ya no tienes, sale centrada. Hasta ahora, cada arranque era a 1000×680 y
  en el centro. (T14-04)

### Cambiado
- **Las barras de scroll son finas y sin flechas**, como en el resto de Windows 11. Con un tema de
  contraste siguen siendo las de Windows. (T14-05)

### Corregido
- **La barra de título sigue al tema que elijas en Ajustes**: con Windows en oscuro y la app en
  «Claro», se quedaba negra sobre una ventana blanca. (T14-03)
- El README decía que el script y la carpeta de un proceso no van al historial. Desde la v1.12.0 sí
  se guardan ahí, en tu equipo, y ahora lo dice.

## [1.12.0] — 2026-12-24

Encontrar y cerrar sin dudar: el diálogo de un lote dice qué cierra, el menú de cada fila abre el
puerto y la carpeta del proyecto, y el Historial recuerda de qué proyecto era cada proceso.

### Seguridad
- Suben `cookie`, `serde_json` y `url`, dependencias que viajan en la app, a las versiones que
  corrigen sus avisos de seguridad (RUSTSEC-2026-0592, 0594, 0649, 0650 y 0659), y `tokio`, por
  RUSTSEC-2026-0386.

### Añadido
- **El menú de cada fila abre el puerto en el navegador**: «Abrir http://localhost:3000» es su
  primera entrada, encima de las de copiar. (T14-09)
- **Y abre la carpeta del proyecto en el Explorador**: «Abrir la carpeta “tienda-api”». Si Windows
  no deja leerla —un proceso que corre como administrador, con la app sin elevar—, la entrada sale
  apagada y lo dice. (T14-10)
- **Un botón «⋯» junto a Kill abre ese mismo menú**, que hasta ahora solo salía con clic derecho o
  Mayús+F10 y nada decía que existiera. Con mucho zoom se esconde, para dejarle el sitio al
  nombre; ahí el menú sigue en el clic derecho. (T14-09)
- **Buscar `:3000`, con los dos puntos, encuentra solo el puerto 3000**: sin ellos, «3000» encuentra
  también el puerto 30001 y el PID 13000, como hasta ahora. (T14-08)
- **El Historial dice de qué proyecto era cada proceso**: debajo de «node.exe» salen su carpeta y
  su script, como en Procesos, y el resumen de una tanda nombra las carpetas («tienda-api ×3 ·
  mi-web»). Lo cerrado antes de esta versión se sigue viendo como siempre. (T14-11)

### Cambiado
- **El diálogo de cerrar varios procesos dice cuáles**: cada uno con su carpeta, su script y sus
  puertos, hasta seis y «y 20 más» detrás. Con uno solo, lo nombra en la frase; con un filtro que
  dejaba uno, decía «Se cerrará todos los procesos de la lista filtrada». (T14-07)

### Corregido
- **Con mucho zoom y el sidebar escondido tras ☰, la página se quedaba sin título principal** para
  el lector de pantalla, que lo usa para orientarse. Venía de la v1.11.0.

## [1.11.0] — 2026-11-17

La vista de Procesos, más de Windows: arranca por puerto, dice quién tiene un puerto, se maneja con
clic, F6 y zoom, usa la letra del sistema, y vuelve a enseñar los puertos en Windows 11 Insider.

### Seguridad
- Sube `quinn-udp`, una dependencia de la conexión del actualizador, a la versión con el arreglo
  de RUSTSEC-2026-0538 (un bucle de recepción que podía quedarse girando).

### Añadido
- **El aviso de «Sin modo administrador» del sidebar se puede ocultar** con la equis de su esquina,
  y no vuelve al reiniciar la app. Para verlo otra vez, *Ajustes → Sistema → Avisar en el sidebar
  cuando corre sin permisos*. (T14-28)
- **Buscar un puerto que no tiene ningún proceso vigilado dice quién lo tiene**: «El puerto 3000 lo
  tiene wslrelay.exe (PID 4120), que la app no vigila», con un botón para vigilarlo. Si lo tiene un
  proceso vigilado que el filtro deja fuera, también lo dice. (T14-34)
- **Un clic en una fila la selecciona**, como en el Administrador de tareas: Ctrl+clic suma o
  quita otra, y Mayús+clic marca el rango. Seleccionar no cierra nada; la casilla de cada fila
  sigue ahí. (T14-37)
- **F6 y Mayús+F6 saltan entre el sidebar, la cabecera de la vista y la tabla.** (T14-37)
- **Con mucho zoom, el sidebar se esconde tras un botón ☰** en la cabecera de cada vista y se abre
  encima, como en la Configuración de Windows 11; Escape o un clic fuera lo cierran. Al 200 %, la
  tabla tiene todo el ancho y una sola barra de scroll. (T14-37)
- **Las cabeceras de las tablas van en su caja normal** («Proceso», «Puerto»), como en las listas
  de Windows, y no en mayúsculas. (T14-36)
- **La app usa la letra de Windows 11, Segoe UI Variable**, la del Administrador de tareas y la
  Configuración, en vez de Geist. En Windows 10 usa Segoe UI. (T14-36)

### Cambiado
- **La tabla de procesos arranca ordenada por puerto**, de menor a mayor, con los que no escuchan
  en ninguno al final: la fila que tiene el 3000 se ve sin buscarla. Hasta ahora arrancaba por RAM;
  ese orden sigue a un clic, en la cabecera «RAM». (T14-33)
- **Desde el buscador, la flecha abajo o Intro llevan a la primera fila** de la tabla, en vez de
  diez pulsaciones de tabulador que pasaban por Nuke All. (T14-33)
- **Debajo de cada proceso, la carpeta del proyecto va delante del script** (`mi-web · vite`): en
  una ventana estrecha o con zoom, lo que se recorta es el script y no lo que distingue la fila.
  La confirmación de Supr y el aviso de cierre también la nombran: «node.exe de mi-web». (T14-32)
- **Con la ventana maximizada, el puerto queda junto a su proceso**: la columna del nombre ya no
  se estira hasta el borde, y el sitio que sobra queda en blanco a la derecha. A 1920 px había más
  de mil píxeles vacíos entre los dos. (T14-19)
- **La vista de Procesos, más tranquila en reposo**: un proceso sin CPU enseña su «0.0%» sin la
  barra vacía debajo; el número junto al buscador solo sale con la lista filtrada, y dice de cuántos
  («3 de 17»); y «Cerrar proceso», en el menú de la fila, lleva un círculo con una equis en vez de
  una calavera. (T14-35)

### Corregido
- **En las compilaciones recientes de Windows 11 Insider, la app no enseñaba ningún puerto.**
  Windows informa del estado de las conexiones de una forma que la app no reconocía, y las
  descartaba todas. Ahora le pide a Windows directamente la lista de los puertos en escucha.
- **Con el teclado, la fila de la tabla en la que estás se ve**: lleva su contorno y se ilumina
  como bajo el puntero. Hasta ahora el contorno no se pintaba, en claro ni en oscuro, y la única
  pista era que el Kill de esa fila se ponía rojo. (T14-31)

## [1.10.7] — 2026-10-26

Arreglos de seguridad en la conexión del actualizador.

### Seguridad
- La conexión con la que la app busca y descarga actualizaciones usa una versión de rustls con
  los arreglos de octubre: entre ellos, que ya no da por buenos certificados intermedios que se
  habían retirado de la confianza (RUSTSEC-2026-0346 a 0349, 0382 y 0383).

## [1.10.6] — 2026-10-05

La tabla de procesos, con el teclado: flechas para moverse y Supr para cerrar.

### Añadido
- **La tabla de procesos se maneja con el teclado como una lista de Windows.** Las flechas, Inicio
  y Fin mueven la fila activa, Espacio marca su casilla y **Supr cierra el proceso, preguntando
  antes**. Sobre una fila protegida, Supr no hace nada. El botón Kill sigue cerrando sin preguntar.
  Mientras se recorre con el teclado, las filas no cambian de sitio. (T14-14)

### Cambiado
- **El tabulador entra en la tabla una sola vez**, a la fila activa, en vez de pararse en la
  casilla y en el Kill de cada fila: una vuelta por la vista de Procesos pasa de 74 paradas a 24.
  Tras cerrar un proceso, el foco va a la fila siguiente. (T14-14)

## [1.10.5] — 2026-10-05

Ajustes, partido en secciones: ya no es una página de cuatro pantallas.

### Cambiado
- **Ajustes se divide en seis secciones**, cada una con su botón bajo «Ajustes» en el sidebar:
  General, Sistema, Vigilancia, Automatismos, Actualizaciones y Acerca de. Antes era una sola
  página larga, y para llegar a «Actualizaciones» había que desplazarse cuatro pantallas. Con la
  ventana en su tamaño de fábrica, ninguna sección necesita scroll. El atajo global y los permisos
  de administrador pasan a «Sistema». Los avisos de versión nueva y de administrador llevan a su
  sección, y al volver a Ajustes se abre la última que se estaba viendo. (T14-24)

### Corregido
- Con la app en español, el subtítulo del sidebar ya no dice «Process Manager»: dice «Gestor de
  procesos». (T14-27)

## [1.10.4] — 2026-10-05

La tabla de procesos: filas del mismo alto, Kill siempre a la vista con zoom y el foco en su sitio
después de cerrar con el teclado.

### Corregido
- **Un proceso con varios puertos ya no triplica el alto de su fila.** Se ve el primero y cuántos
  más hay («3000 +5»); la lista entera sale al pasar el puntero y en «Copiar puertos», y el
  buscador sigue encontrando el proceso por cualquiera de ellos. (T14-06)
- **Con zoom, Kill ya no se queda detrás del scroll.** Cuando la tabla no cabe se esconden primero
  las columnas «Activo» y «PID» —los dos datos están en el menú de la fila—, y si aun así hay que
  desplazarla, Kill se queda fijo a la derecha. (T14-17)
- **Tras cerrar un proceso con el teclado, el foco ya no se pierde**: pasa al Kill de la fila
  siguiente; tras cerrar varios a la vez, a la primera fila que queda; y si no queda ninguna, al
  buscador. (T14-13)

## [1.10.3] — 2026-10-05

La ventana deja de comportarse como una página web: sin el menú del navegador y sin recargas. Y
cinco arreglos más en los avisos, el sidebar, el zoom y Servicios.

### Corregido
- **El clic derecho ya no saca el menú del navegador**, con «Atrás», «Actualizar» e «Imprimir» en
  el idioma de Windows. Sigue saliendo en el buscador y en los campos de texto, donde hace falta
  para copiar y pegar, y el menú de cada fila es el de siempre. **F5 y Ctrl+R refrescan la lista**
  en vez de recargar la ventana, que perdía la búsqueda, el filtro, el orden y la selección; Ctrl+P,
  Ctrl+G, Ctrl+U, F3 y F7 ya no hacen nada. (T14-02)
- **El aviso de versión nueva lleva a «Actualizaciones»**, con «Descargar e instalar» a la vista:
  antes dejaba al principio de Ajustes, a tres pantallas del botón. Y «Ajustes» lleva una marca en
  el sidebar mientras haya una versión esperando. (T14-12)
- **Un aviso de error se queda hasta que lo cierras**, con su botón. Antes se iba a los cuatro
  segundos, aunque trajera la ruta de un archivo y el error de Windows. Los de éxito siguen
  yéndose solos. Con la app en español, la zona de los avisos ya no se anuncia en inglés. (T14-15)
- **«Ajustes» ya no queda detrás del scroll del sidebar** cuando hay procesos de cinco runtimes o
  más: las cuatro vistas se ven siempre, y lo que se desplaza es la lista de filtros. (T14-16)
- Con zoom, la pista «Ctrl F» ya no tapa el texto del buscador, y cuando la cabecera se queda
  estrecha el buscador baja a una segunda fila en vez de quedar inservible. (T14-18)
- En Servicios, con la ventana pequeña, el nombre del servicio se lee entero —«postgresql-x64-17»
  y no «postgre…»—: la columna de «Arranque» ocupa menos y el botón de arrancar o detener se queda
  en su icono. (T14-20)

### Interno
- Las pruebas con la app en marcha pulsan teclas de verdad y cuentan las ventanas de la app, para
  ver lo que pasa fuera de la página. (T14-02)

## [1.10.2] — 2026-10-05

La app, con un tema de contraste de Windows: vuelve a decir qué está encendido, qué está elegido y
dónde está el foco.

### Corregido
- **Con un tema de contraste de Windows, la app se podía leer pero no decía en qué estado estaba
  cada cosa.** Los interruptores de Ajustes salían vacíos, encendidos o no —también el del
  Auto-Kill y el del atajo global—; la opción elegida de Idioma y de Tema, la vista activa, el
  filtro activo y la fila marcada no se distinguían de las demás; y no se veía dónde estaba el
  foco del teclado. Ahora todo eso usa los colores del tema. (T14-22)
- Con un tema de contraste, las barras de CPU y de RAM y el punto de estado de cada servicio no se
  pintaban. (T14-23)

### Interno
- La auditoría de diseño se puede repetir: un guion recorre la app y deja las capturas y las
  medidas. (T14-01)

## [1.10.1] — 2026-10-03

Los filtros del sidebar, a elegir, y tres comprobaciones más antes de publicar cada versión.

### Añadido
- **Los filtros del sidebar se pueden enseñar todos.** Desde la v1.10.0 solo salen los runtimes
  que tienen algún proceso. Con el interruptor nuevo de Ajustes → General, «Mostrar siempre todos
  los runtimes», salen siempre los siete, con su recuento a cero. Viene apagado. (T13-07)

### Interno
- Las pruebas con la app en marcha comprueban tres cosas que hasta ahora solo tenían pruebas
  sueltas: que un instalador cambiado después de descargarlo no se instala y se borra, que un
  fallo interno deja su línea en el registro y que «protegido» no se dice si el ajuste no se
  pudo guardar. (T13-05, T13-06)

## [1.10.0] — 2026-10-03

Java, Deno y Bun, vigilados de fábrica, y las notas de cada versión también en inglés.

### Añadido
- **Java, Deno y Bun se vigilan de fábrica**, cada uno con su icono, su filtro y su entrada en el
  menú de la bandeja. La fila de un Java dice su clase principal o su `.jar`, y la de Deno o Bun,
  el script o la tarea (`bun run dev` → `dev`). Si usas un programa en Java que no es de
  desarrollo, protégelo en Ajustes: Nuke All, la bandeja, el atajo y el Auto-Kill lo cerrarían.
  (T13-01)
- **Las notas de cada versión, también en inglés.** Con la app en inglés, Ajustes enseña en inglés
  lo que trae una versión nueva. Las versiones publicadas antes de esta solo tienen notas en
  español. (T13-04)

### Cambiado
- El sidebar solo enseña los filtros de los runtimes que tienen procesos, más el que esté
  pulsado. Con seis runtimes de fábrica, enseñarlos todos no cabía. (T13-01)

### Interno
- Ocho dependencias de desarrollo suben por avisos de seguridad (`undici`, `hono`,
  `brace-expansion`, `ip-address`, `fast-uri`, `js-yaml`, `vitest` y `qs`). Ninguna viaja en el
  instalador. (T13-02)
- El script de publicación escribe la versión también en `package-lock.json`, que se había quedado
  en la v1.5.3.
- Las pruebas con la app en marcha se pueden lanzar también en GitHub, a mano: el runner las
  aguanta, en unos 10 minutos. Siguen sin correr en cada push. (T13-03)

## [1.9.1] — 2026-10-02

Los avisos legales de lo que viaja en el instalador, completos.

### Cambiado
- El archivo «Avisos de terceros» que se abre desde Ajustes → Acerca de reproduce ahora la
  licencia y el aviso de copyright de cada componente que viaja en el instalador: 29 de npm y 326
  crates de Rust. Antes los listaba con el nombre de su licencia y enlazaba varios de los textos.
  El propio archivo dice lo que sigue sin cubrir. (T12-30)

### Interno
- Ese archivo lo genera un guion, y el script de publicación y la CI se paran si no corresponde a
  las dependencias de ahora. Antes el aviso comparaba fechas y saltaba en todos los cortes.
  (T12-25, T12-30)
- La CI fija sus acciones por el SHA del commit y el compilador de Rust queda declarado en
  `rust-toolchain.toml`. (T12-26)

## [1.9.0] — 2026-10-02

Idioma, y una consulta a la red que ahora se puede apagar.

### Añadido
- Un interruptor en Ajustes → Actualizaciones para que la app **no pregunte a GitHub por
  versiones nuevas al arrancar**. Viene encendido, como hasta ahora. Apagado, la app no hace
  ninguna consulta a la red por su cuenta: solo busca cuando pulsas «Buscar actualizaciones».
  (T12-31)

### Cambiado
- El inglés de la interfaz, repasado entero: una sola variante (en-US), la puntuación del inglés
  en vez de la del español y varias frases que se leían traducidas, como «closes recorded» o
  «neither Kill, Nuke All, the tray, the shortcut nor Auto-Kill». (T12-35)
- En inglés, el menú de la bandeja dice qué cierra: «Close all Node processes», no «Close all
  Node». (T12-35)

### Corregido
- La hora exacta de cada cierre del Historial —la que sale al dejar el ratón encima— aparecía en
  el idioma de Windows y no en el de la app: con la app en inglés sobre un Windows en español, la
  misma celda decía «5 minutes ago» y «1/10/2026, 19:12:43». (T12-39)
- La comprobación de actualizaciones del arranque salía antes de leer los ajustes guardados.
  (T12-31)

### Interno
- El script que saca las capturas del README usa una copia aparte de la app, con sus propios
  ajustes: ya no cambia el tema de quien lo lanza ni depende de su idioma. (T12-28)
- Los comentarios nuevos del código se escriben con tildes; la regla está escrita. (T12-33)

## [1.8.3] — 2026-10-01

Robustez al cerrar: Kill no puede cerrar un proceso distinto del que se veía, la actualización
funciona en conexiones lentas y un fallo interno deja rastro.

### Cambiado
- La vista de Servicios se lee más rápido: la app ya no pregunta el tipo de arranque de los ~300
  servicios de Windows para quedarse con los de desarrollo. (T12-11)
- Si la app falla por dentro —al arrancar, o el hilo que refresca la lista—, el motivo queda
  escrito en el log, que se abre desde Ajustes → Acerca de. Antes no dejaba rastro. (T12-14)

### Corregido
- Kill ya no puede cerrar un proceso distinto del que se veía en la lista. Si el proceso de una
  fila había muerto y Windows le había dado su número a otro `node.exe`, el Kill de esa fila
  cerraba al nuevo; ahora contesta que el proceso ya no existe. Importaba sobre todo con el
  auto-refresco en «Off». (T12-09)
- La columna del script ya no enseña el valor de una opción en lugar del script: `node -r
  ts-node/register app.ts` sale como `app.ts`, no como «register», y `python -X utf8 app.py` como
  `app.py`. (T12-10)
- La actualización ya no falla siempre en conexiones lentas. La descarga se cortaba a los 30
  segundos aunque siguiera avanzando; ahora solo se corta si deja de llegar nada. (T12-17)

### Interno
- El camino de la lista y del cierre sale de `lib.rs` a su módulo. (T12-16)
- Las pruebas que no pueden lanzar su `node` fallan en la CI y en el corte, en vez de saltarse
  dándose por superadas. (T12-18)
- La entrada del proceso elevado de los servicios tiene una prueba por rama. (T12-19)
- Cada versión se prueba también con la app en marcha antes de publicarse: el script de publicación
  arranca una copia aparte y comprueba que lista, cierra, protege y descarga como dice.
- El script de publicación se niega a cortar si la configuración lleva un puerto de depuración.

## [1.8.2] — 2026-10-01

Arreglos: lo que podía perder datos o decir una cosa por otra. Y las novedades de cada versión, que
ahora se leen bien dentro de la app.

### Cambiado
- Las novedades de una versión nueva se leen en Ajustes con sus títulos y sus listas. Antes salían
  con las marcas de Markdown a la vista —`###`, `**`, `<kbd>`— y con la tabla de descarga, que a
  quien ya tiene la app instalada no le dice nada. (T12-36)

### Corregido
- Si `settings.json` no se puede leer —una errata al editarlo a mano basta—, la app sigue
  arrancando con los valores de fábrica, pero ahora guarda antes una copia del original en la misma
  carpeta (`settings.json.ilegible-…`). Antes, el primer cambio en Ajustes lo sobrescribía y se
  perdían los procesos vigilados y los protegidos. Lo mismo para el historial. (T12-12)
- Un cierre del Auto-Kill y uno manual a la vez ya no pueden hacer que el Historial pierda uno de
  los dos. (T12-13)
- Al proteger un proceso desde su menú, el aviso «protegido» espera a que se haya guardado. Antes
  salía aunque el guardado fallara, con el proceso sin proteger. (T12-08)
- Con la app en inglés, el aviso de que no se pudieron leer los servicios salía en español.
  (T12-15)
- Si un cierre fallaba sin que la app pudiera ni mirar los procesos, el aviso enseñaba un error
  interno en vez de decir que no se pudo cerrar. (T12-20)

### Interno
- Las notas de cada release salen de este archivo: el script de publicación toma la sección de la
  versión y le añade la tabla de descarga, y se niega a cortar si la sección no existe. Hasta la
  v1.8.1 se escribían a mano, aparte. (T12-23)
- El script de publicación comprueba al terminar lo que ha publicado —los cuatro archivos, la
  versión que ve la app y el hash del instalador descargado—, y falla si algo no cuadra. (T12-24)
- `App.tsx` se parte en cuatro hooks y un componente: de 927 líneas a 367. (T12-15)
- La cobertura de las pruebas del frontend sube del 85 % al 96 %, con la ventana probada entera en
  inglés. (T12-20)

## [1.8.1] — 2026-09-30

Arreglos y seguridad, salidos de la re-auditoría del Tier 12. No añade nada nuevo; lo que cambia es
lo que la app se niega a hacer y lo que dice cuando algo falla.

### Cambiado
- Los procesos críticos de Windows —`svchost`, `csrss`, `lsass`, `winlogon`, `explorer` y
  compañía— ya no se pueden vigilar aunque se añadan en Ajustes, que ahora explica por qué al
  intentarlo. Antes, Nuke All o el atajo global los habrían cerrado con los demás; con la app como
  administrador, eso podía colgar el equipo o cerrar la sesión. (T12-01)
- Arrancar o detener un servicio y cambiar su tipo de arranque ya no congelan la ventana mientras
  se espera al aviso de Windows. (T12-06)
- Con la app como administrador, la RAM que falta de un servicio ya no dice que hacen falta
  permisos de administrador: dice que no se pudo leer. (T12-07)
- El Historial rotula los cierres del atajo global como «Atajo» y no como «Ctrl+Alt+K», que ya no
  tiene por qué ser la combinación elegida. (T12-34)
- Si Detener un servicio falla porque otros dependen de él, la frase ya concuerda con uno o con
  varios: «siguen corriendo A y B». (T12-34)
- Los lectores de pantalla leen la interfaz en inglés con voz inglesa, y encuentran por su nombre
  los campos para añadir procesos y servicios vigilados. (T12-37, T12-38)
- Con la app en inglés, los errores que llegan de dentro —un Kill que falla, la actualización,
  guardar los ajustes— también salen en inglés. Antes salían siempre en español. (T12-05)

### Seguridad
- El instalador de una actualización se vuelve a comprobar justo antes de ejecutarlo, y queda
  bloqueado hasta entonces para que nada pueda cambiarlo. Importa con la app como administrador,
  porque el instalador hereda esos permisos. Y solo se instala exactamente lo que se descargó y
  verificó. (T12-02)
- La ventana pierde dos permisos que no usaba, los de notificaciones y atajos globales: los usa
  Rust, no la ventana. (T12-03)
- Un servicio con `\` o `/` en el nombre ya no se puede arrancar ni detener desde la app. Windows
  no admite esos caracteres, y una barra al final podía alterar la orden que recibe el proceso
  elevado. (T12-04)

### Documentación
- README reescrito y ordenado por lo que hace la app, con capturas nuevas —las anteriores eran de
  la v1.2.0— y una de la vista de Servicios. Lo que aún no está publicado lo dice. (T12-32)
- La sección de privacidad del README decía que la app no lee la línea de comandos, y la lee desde
  la v1.6.0 para mostrar el script y el proyecto. Ahora cuenta qué lee y qué enseña. (T12-29)

### Interno
- Re-auditoría completa del repositorio sobre la v1.8.0, con la app en marcha: abre el **Tier 12**
  del ROADMAP (39 tareas, ninguna crítica ni alta). Nada cambia en la app.
- Nace este registro de cambios.
- El script de publicación ya no se detiene si falta `cargo-audit` o clippy (avisa y sigue), y se
  niega a publicar cambios sin commitear o que el dry run no llegó a comprobar. (T12-21, T12-22)

## [1.8.0] — 2026-09-25

Pulido: cosas pequeñas que se notan cada día. No cambia ningún permiso ni lo que la app cierra.

### Añadido
- <kbd>Ctrl</kbd>+<kbd>F</kbd> lleva al buscador desde cualquier vista, con una × para borrarlo
  (<kbd>Esc</kbd> también borra). Antes había doce paradas de tabulador por delante. (Tier 11 · E)
- «Quitar filtro» cuando ningún proceso coincide: quita la búsqueda y el filtro de runtime a la vez.
  (Tier 11 · E)
- El Historial se agrupa por acción: un Nuke All de quince procesos es una fila que dice cuántos
  eran, de qué tipo y qué puertos liberaron, y se despliega. La hora va en relativo —«hace 5
  minutos», «ayer»— con la exacta al pasar el ratón. (Tier 11 · E)
- Zoom de la ventana con <kbd>Ctrl</kbd>+<kbd>+</kbd>, <kbd>Ctrl</kbd>+<kbd>-</kbd> y
  <kbd>Ctrl</kbd>+<kbd>0</kbd>. Si la tabla no cabe, hace scroll en vez de esconder el nombre del
  proceso. (Tier 11 · E)

### Cambiado
- El texto de las tablas y el error de la pantalla de fallo se pueden seleccionar y copiar.
  (Tier 11 · E)
- Refrescar es un icono mientras la lista se refresca sola, y recupera su texto con el auto-refresco
  en «Off». (Tier 11 · E)
- La tabla deja sitio debajo para que un aviso no tape el Kill de la última fila, y los textos del
  medidor pasan de 11 a 12 px. (Tier 11 · E)

### Corregido
- La documentación decía que el menú de cada fila solo se abría con el ratón: se abre también con
  <kbd>Shift</kbd>+<kbd>F10</kbd> o la tecla Menú desde la casilla o el Kill de la fila. (Tier 11 · F1)
- Tildes y erratas en textos que solo leen los lectores de pantalla. (Tier 11 · E)

## [1.7.0] — 2026-09-25

La app dice lo que no puede ver sin ser administrador, y las cuatro vistas pasan a tener la misma forma.

### Añadido
- Un aviso en el sidebar cuando la app corre sin permisos de administrador, que explica qué se pierde
  —la RAM de los servicios, el script, la carpeta y el cierre de los procesos abiertos como
  administrador— y lleva a Ajustes.
- En Ajustes → Permisos de administrador: **Reiniciar como administrador**, una vez, e **Iniciar
  siempre como administrador**, apagado de fábrica porque supone un aviso de UAC en cada arranque.
- Si un Kill falla con la app sin elevar, el aviso sugiere el motivo más probable.
- Una barra flotante al marcar filas: «3 seleccionados · Cerrar · Quitar selección». (Tier 11 · D7)

### Cambiado
- Cada vista empieza igual: título, una línea y sus acciones, fijos arriba. (Tier 11 · D1)
- Ajustes, por grupos: General, Vigilancia, Automatismos, Actualizaciones y, al final, Acerca de.
  (Tier 11 · D2)
- Un solo verbo para cerrar: «Kill» y «Nuke All» en inglés, y todo lo demás dice «cerrar». Con un
  filtro puesto, el botón se llama **«Nuke filtrados»**, porque cierra solo la lista filtrada.
  (Tier 11 · D3)
- El Kill de cada fila es gris y se tiñe de rojo al pasar por la fila; el rojo lleno queda para Nuke
  All. (Tier 11 · D5)
- La barra de CPU ya no sale llena en reposo: su escala empieza en un núcleo entero. (Tier 11 · D6)

### Corregido
- Los servicios parados explicaban su «—» con permisos o con TCP; ahora dicen que están parados.
  (Tier 11 · D4)

## [1.6.2] — 2026-09-24

Maquetación. No cambia nada de lo que hace la app.

### Corregido
- Las columnas de la tabla de procesos se movían hasta 13 px en cada refresco; ahora tienen ancho
  fijo. Un nombre largo se recorta en vez de sacar de la ventana las columnas Activo y Kill, y a 900
  px la tabla cabe entera: la barra de CPU y RAM pasa debajo de la cifra. (Tier 11 · C1)
- Los encabezados numéricos se alinean con sus cifras. (Tier 11 · C2)
- A 480 px de alto el sidebar cabe entero, auto-refresco incluido, que antes quedaba fuera sin forma
  de alcanzarlo. (Tier 11 · C3)
- El diálogo de cambiar el arranque de un servicio tiene partes y se lee: el aviso de que el cambio
  sobrevive al reinicio va en su recuadro, el nombre del servicio no se parte, y solo va en rojo lo
  que puede romper algo. (Tier 11 · C4)

## [1.6.1] — 2026-09-24

Accesibilidad. No cambia nada de lo que hace la app. La auditoría automática (axe) pasa a cero
violaciones en las cuatro vistas y los dos temas.

### Corregido
- Casillas, interruptores y campos tienen un borde que se ve, y el anillo del foco del teclado es
  sólido: los dos pasan de 3:1 de contraste. (Tier 11 · B1)
- El rojo de Kill y de Nuke All se lee bien en los dos temas. (Tier 11 · B2)
- Se ve lo que está elegido: la vista activa del sidebar lleva barra y seminegrita, e Idioma, Tema,
  la combinación del atajo y el Auto-refresco son controles segmentados que se recorren con flechas.
  (Tier 11 · B4)
- El botón Kill se anuncia «Kill node.exe, PID …», con la palabra que se ve, y el recuento del
  buscador se anuncia entero. (Tier 11 · B5, B6)

## [1.6.0] — 2026-09-23

Que no se cierre lo que no querías cerrar.

### Añadido
- Debajo de cada `node.exe`, **el script y la carpeta del proyecto** —`vite · mi-web`—, para saber
  cuál es cuál antes de pulsar Kill. Nunca la línea de comandos entera. El buscador también los
  encuentra. (Tier 11 · A2)
- **Procesos protegidos**: los que marques —por ejecutable, script o carpeta, en Ajustes o desde el
  menú de la fila— no los cierra nada de la app. Nuke All los deja fuera y lo dice. (Tier 11 · A3)
- Se puede elegir la combinación del atajo global: Ctrl+Alt+K, Ctrl+Alt+Shift+K o Ctrl+Alt+F12.
  (Tier 11 · A1)

### Cambiado
- **El atajo global viene apagado de fábrica** y, encendido, **pide dos pulsaciones**: la primera
  avisa de cuántos procesos caerían. Si ya lo tenías encendido, se queda encendido, pero la doble
  pulsación sí te llega. (Tier 11 · A1)
- Con el puntero sobre la tabla, las filas no cambian de sitio: el Kill que tienes debajo sigue siendo
  el del mismo proceso. (Tier 11 · A5)
- La entrada que cierra el proceso va al final del menú contextual, tras un separador. (Tier 11 · A6)

### Corregido
- El tipo de arranque de un servicio cambiaba con cada flecha del teclado, y un Enter confirmaba lo
  que no se quería. Ahora solo cambia al elegir una entrada. (Tier 11 · A4)

## [1.5.3] — 2026-08-23

### Añadido
- **Apoyar el proyecto**, en Ajustes → Acerca de. La app es gratis y lo seguirá siendo: apoyarla no
  desbloquea nada.

## [1.5.2] — 2026-08-23

### Corregido
- En el tema oscuro, la lista desplegable del tipo de arranque salía blanca con el texto casi
  blanco encima.
- La flecha del desplegable iba pegada al borde, y un texto decía que el tipo de arranque «todavía
  no se puede cambiar desde aquí», con la columna que lo cambia debajo.

## [1.5.1] — 2026-08-23

### Corregido
- El panel de servicios no cabía en la ventana y el scroll lateral se llevaba la columna del nombre.
  Ahora las columnas tienen anchos medidos y lo largo se recorta.
- La RAM ya no parte en dos líneas y el desplegable enseña «Automático (retrasado)» entero.
- Manual y Deshabilitado ya no parecen desactivados, y el motivo de los «—» lo anuncian también los
  lectores de pantalla.

## [1.5.0] — 2026-08-23

### Añadido
- **Panel de servicios de desarrollo** —SQL Server, PostgreSQL, MySQL, MongoDB, Redis, Docker e
  IIS— con su estado, su tipo de arranque y el puerto que ocupan. Se pueden **arrancar, detener y
  cambiar de tipo de arranque**, y lo que cambia la app queda anotado para **deshacerlo**. Windows
  pide permiso de administrador solo para esa acción. (Tier 10)
- **La app en español y en inglés**, sin reiniciar: la ventana, el menú de la bandeja y las
  notificaciones de Windows. (T4-01)

## [1.4.0] — 2026-08-20

Refuerzo: 33 de las 37 tareas de la revisión del 2026-08-18.

### Añadido
- **Registro de avisos**: lo que falla por dentro queda en un archivo local, con su fecha, que no se
  envía a ninguna parte. La ruta está en Ajustes → Acerca de. (T2-03)
- **Pantalla de error** en vez de una ventana en blanco, que dice que no se ha cerrado ningún
  proceso. (T2-06)

### Cambiado
- Un solo aviso por acción desde la bandeja y el atajo: antes salían dos notificaciones por clic.
  (T3-12)
- Se respeta «Efectos de animación» de Windows. (T2-07)

### Corregido
- Si los ajustes no se podían guardar, la ventana seguía enseñando el valor nuevo. (T3-03)
- Vaciar el historial ya avisa si falla. (T3-04)
- Un corte de luz a mitad de guardar podía devolver los ajustes a los de fábrica en silencio: ahora
  se escriben de forma atómica. (T2-04)
- «1 procesos Node cerrados» y dos tildes en los avisos del Auto-Kill. (T3-14, T3-15)

### Seguridad
- La descarga de una actualización solo se acepta desde un release de este repositorio, y tiene
  techo de tamaño. (T1-01, T3-02)
- Actualizada una dependencia con una vulnerabilidad conocida (`h2`, RUSTSEC-2026-0258). (T2-02)

## [1.3.2] — 2026-08-18

### Seguridad
- El actualizador comprueba que el instalador y su `.sha256` vengan de un release de este
  repositorio, sobre la URL ya interpretada: antes se fiaba de lo que le pasaba la ventana. (T1-01)
- Techo de tamaño en la descarga del instalador. (T3-02)

### Interno
- La guardia que impide cerrar procesos no vigilados tiene su prueba, validada quitándola a propósito.
  (T1-02)

## [1.3.1] — 2026-08-14

### Corregido
- **La actualización es silenciosa**: al instalar salían dos ventanas seguidas que había que
  responder. Ahora la app se cierra, se actualiza y vuelve a abrirse sola. Lo estrena quien actualiza
  **desde** la v1.3.1. (Tier 9)

## [1.3.0] — 2026-08-07

### Añadido
- **Medidor del entorno** en el sidebar: cuánta CPU y cuánta RAM del equipo se lleva el entorno de
  desarrollo, sobre el total de la máquina. Con el auto-refresco en «Off» dice «En pausa». (Tier 8)

## [1.2.0] — 2026-07-28

### Añadido
- Instancia única: lanzar la app estando abierta trae al frente la que ya hay. (Tier 7 · 4a)
- La tabla se ordena por columna. (Tier 7 · 8)
- Sidebar vertical, con los filtros por runtime colgando de «Procesos». (Tier 7 · 9)
- Un estado vacío que explica qué se vigila y cómo añadir más. (Tier 7 · 8)

### Cambiado
- **El botón ✕ cierra la app.** Antes la escondía siempre en la bandeja y se acumulaban instancias
  invisibles; esconderla es ahora un ajuste. (Tier 7 · 4a)
- **La ventana no baja de 900 px de ancho** (antes 720), el mínimo en el que la tabla cabe. (Tier 7 · 8)

### Seguridad
- La guardia de rutas del actualizador se saltaba con un `..`: ahora se normaliza antes de comparar.
  (Tier 7 · 1)
- Política de seguridad de contenido (CSP) en la ventana, que estaba sin definir. (Tier 7 · 1)

### Corregido
- Nueve textos de la interfaz sin tilde, y cada Kill dice a qué proceso cierra para los lectores de
  pantalla. (Tier 7 · 3, 4b)

## [1.1.1] — 2026-07-26

Primera versión pública que sigue disponible.

### Cambiado
- **Las actualizaciones se verifican con el `.sha256`** que acompaña a cada instalador. Detecta una
  descarga corrupta o manipulada en tránsito; no demuestra quién publicó el archivo. (Tier 6)
- Quien tenga la v1.1.0 o anterior tiene que instalar esta a mano una vez: el mecanismo de
  actualización se rehízo.

## [1.1.0] y [1.0.0] — julio de 2026, retiradas

Se publicaron con un actualizador basado en firmas minisign que se abandonó el 2026-07-26 (ver
CONTEXT §4). Se retiraron para que nadie instalara una versión que ya no podía actualizarse. Sus
fechas exactas no se conservan en los releases.

[Sin publicar]: https://github.com/xfiberex/ProcessDevKill/compare/v1.13.0...HEAD
[1.13.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.13.0
[1.12.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.12.0
[1.11.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.11.0
[1.10.7]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.7
[1.10.6]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.6
[1.10.5]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.5
[1.10.4]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.4
[1.10.3]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.3
[1.10.2]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.2
[1.10.1]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.1
[1.10.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.0
[1.9.1]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.9.1
[1.9.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.9.0
[1.8.3]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.8.3
[1.8.2]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.8.2
[1.8.1]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.8.1
[1.8.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.8.0
[1.7.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.7.0
[1.6.2]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.6.2
[1.6.1]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.6.1
[1.6.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.6.0
[1.5.3]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.5.3
[1.5.2]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.5.2
[1.5.1]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.5.1
[1.5.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.5.0
[1.4.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.4.0
[1.3.2]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.3.2
[1.3.1]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.3.1
[1.3.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.3.0
[1.2.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.2.0
[1.1.1]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.1.1
