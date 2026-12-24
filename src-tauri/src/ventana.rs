//! El marco de la ventana: el tema de su barra de título (T14-03) y dónde se dejó (T14-04).
//!
//! La ventana **nace oculta** (`"visible": false` en `tauri.conf.json`) y la enseña [`abrir`], ya
//! colocada y con su tema. Tauri la crea antes de llamar al `setup`, que es donde se leen los
//! ajustes: naciendo visible se la veía aparecer centrada, con la barra en el tema de Windows, y
//! saltar a su sitio un instante después.

use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowPlacement, SW_SHOWMAXIMIZED, SW_SHOWMINIMIZED, WINDOWPLACEMENT, WPF_RESTORETOMAXIMIZED,
};

use crate::storage::{Geometria, Theme};
use crate::AppState;

/// Lo que tiene que quedar a la vista de la barra de título para dar por buena una posición, en
/// píxeles lógicos: con menos no hay de dónde agarrarla para traerla de vuelta.
const ASIDERO_ANCHO: f64 = 120.0;
const ASIDERO_ALTO: f64 = 16.0;

/// Lo que se le permite a la ventana pasarse del área de trabajo. Windows 10 y 11 le ponen a cada
/// ventana un borde invisible de unos 7 px, así que una pegada a un lado mide más que su hueco: sin
/// este margen se la encogería un poco en cada arranque.
const MARGEN: f64 = 16.0;

#[derive(Clone, Copy, Debug, PartialEq)]
struct Rect {
    x: i32,
    y: i32,
    ancho: u32,
    alto: u32,
}

/// Una pantalla, por lo que aquí importa: el área de trabajo (sin la barra de tareas) y su escala.
#[derive(Clone, Copy, Debug)]
struct Pantalla {
    area: Rect,
    escala: f64,
}

impl From<&Monitor> for Pantalla {
    fn from(m: &Monitor) -> Self {
        let area = m.work_area();
        Self {
            area: Rect {
                x: area.position.x,
                y: area.position.y,
                ancho: area.size.width,
                alto: area.size.height,
            },
            escala: m.scale_factor(),
        }
    }
}

// ------------------------------------------------------------------ el tema ---

/// `None` es dejar que mande Windows, que es lo que pide «Sistema».
fn de_tauri(tema: Theme) -> Option<tauri::Theme> {
    match tema {
        Theme::System => None,
        Theme::Light => Some(tauri::Theme::Light),
        Theme::Dark => Some(tauri::Theme::Dark),
    }
}

/// Le pasa a la ventana el tema elegido en Ajustes. Al arrancar y cada vez que se guardan.
///
/// Sin esto el tema solo se aplicaba **dentro** del WebView: con Windows en oscuro y la app en
/// «Claro», la barra de título seguía negra sobre una ventana blanca. Tauri cambia también el
/// `prefers-color-scheme` de la página, y al volver a «Sistema» lo devuelve al de Windows; es lo
/// que escucha `src/theme.tsx`.
pub fn aplicar_tema(app: &AppHandle, tema: Theme) {
    let Some(ventana) = app.get_webview_window("main") else {
        return;
    };
    if let Err(e) = ventana.set_theme(de_tauri(tema)) {
        crate::avisar!("No se pudo cambiar el tema de la ventana: {e}");
    }
}

// ------------------------------------------------------------- la geometría ---

/// El tamaño guardado, en píxeles de una pantalla concreta y sin que se salga de ella.
///
/// El tope por abajo lo pone [`poner_tamano`], que es quien sabe lo que mide el marco.
fn medidas(g: &Geometria, p: &Pantalla) -> (u32, u32) {
    let margen = MARGEN * p.escala;
    let ajustar = |lado: f64, tope: u32| (lado * p.escala).min(f64::from(tope) + margen).round() as u32;
    (
        ajustar(g.width, p.area.ancho),
        ajustar(g.height, p.area.alto),
    )
}

/// Dónde poner la ventana, o `None` si lo guardado no cae en ninguna de las pantallas que hay
/// ahora: un monitor desenchufado, otra disposición, un archivo tocado a mano.
///
/// Lo que se mira es la **barra de título**, no la ventana: con ella a la vista se puede mover
/// aunque el resto quede fuera, que es como el usuario la dejó; con ella fuera, no hay manera. Si
/// cae a caballo entre dos pantallas, manda la que enseña más.
fn colocar(g: &Geometria, pantallas: &[Pantalla]) -> Option<Rect> {
    pantallas
        .iter()
        .filter_map(|p| {
            let (ancho, alto) = medidas(g, p);
            // En i64: el archivo se puede editar, y una suma desbordada sería un pánico al arrancar.
            let (x, y) = (i64::from(g.x), i64::from(g.y));
            let (izq, arr) = (i64::from(p.area.x), i64::from(p.area.y));
            let (der, aba) = (izq + i64::from(p.area.ancho), arr + i64::from(p.area.alto));

            let barra = (2.0 * ASIDERO_ALTO * p.escala) as i64;
            let a_lo_ancho = (x + i64::from(ancho)).min(der) - x.max(izq);
            let a_lo_alto = (y + barra).min(aba) - y.max(arr);

            let se_agarra = a_lo_ancho as f64 >= ASIDERO_ANCHO * p.escala
                && a_lo_alto as f64 >= ASIDERO_ALTO * p.escala;
            se_agarra.then_some((a_lo_ancho, Rect { x: g.x, y: g.y, ancho, alto }))
        })
        .max_by_key(|(visible, _)| *visible)
        .map(|(_, r)| r)
}

/// Un lado de la ventana por dentro: el de fuera menos su marco, y nunca por debajo del mínimo.
///
/// El mínimo de `tauri.conf.json` **solo lo hace cumplir Windows cuando se arrastra el borde**:
/// con `set_size` se puede pedir menos, y un `window.json` de 300×200 abría una ventana en la que
/// no cabe nada. Visto en marcha, con la prueba que lo pedía.
fn por_dentro(fuera: u32, marco: u32, minimo: Option<f64>, escala: f64) -> u32 {
    fuera
        .saturating_sub(marco)
        .max((minimo.unwrap_or_default() * escala).round() as u32)
}

/// Pone el tamaño **exterior**. Tauri solo deja poner el interior, así que se le resta el marco,
/// medido en esta misma ventana: cambia con la escala de la pantalla en la que está.
fn poner_tamano(ventana: &WebviewWindow, ancho: u32, alto: u32) -> tauri::Result<()> {
    let (fuera, dentro) = (ventana.outer_size()?, ventana.inner_size()?);
    let escala = ventana.scale_factor()?;
    let conf = ventana.app_handle().config().app.windows.first();
    ventana.set_size(PhysicalSize::new(
        por_dentro(
            ancho,
            fuera.width.saturating_sub(dentro.width),
            conf.and_then(|c| c.min_width),
            escala,
        ),
        por_dentro(
            alto,
            fuera.height.saturating_sub(dentro.height),
            conf.and_then(|c| c.min_height),
            escala,
        ),
    ))
}

fn restaurar(ventana: &WebviewWindow, g: &Geometria) -> tauri::Result<()> {
    let pantallas: Vec<Pantalla> = ventana.available_monitors()?.iter().map(Pantalla::from).collect();

    if let Some(r) = colocar(g, &pantallas) {
        // Primero el sitio y después el tamaño: al pasar a una pantalla con otra escala, Windows
        // reescala la ventana, y lo haría encima del tamaño ya puesto.
        ventana.set_position(PhysicalPosition::new(r.x, r.y))?;
        return poner_tamano(ventana, r.ancho, r.alto);
    }

    // Ya está centrada en la principal, que es como la crea `tauri.conf.json`; con otro tamaño hay
    // que volver a centrarla.
    if let Some(principal) = ventana.primary_monitor()? {
        let (ancho, alto) = medidas(g, &Pantalla::from(&principal));
        poner_tamano(ventana, ancho, alto)?;
        ventana.center()?;
    }
    Ok(())
}

/// Enseña la ventana, con su tema y donde se dejó. Sin nada guardado, como la crea
/// `tauri.conf.json`: 1000×680 y centrada.
///
/// Un fallo al colocarla se anota y se sigue: una ventana en otro sitio es una molestia, y una que
/// no se enseña es una app que no arranca.
pub fn abrir(app: &AppHandle, tema: Theme, guardada: Option<Geometria>) {
    aplicar_tema(app, tema);
    let Some(ventana) = app.get_webview_window("main") else {
        return;
    };
    if let Some(g) = &guardada {
        if let Err(e) = restaurar(&ventana, g) {
            crate::avisar!("No se pudo colocar la ventana donde se dejo: {e}");
        }
    }
    if let Err(e) = ventana.show() {
        crate::avisar!("No se pudo mostrar la ventana: {e}");
    }
    // Después de enseñarla: maximizar una ventana oculta la enseña y la vuelve a esconder.
    if guardada.is_some_and(|g| g.maximized) {
        if let Err(e) = ventana.maximize() {
            crate::avisar!("No se pudo maximizar la ventana: {e}");
        }
    }
}

/// Dónde está la ventana ahora mismo.
///
/// Maximizada o minimizada, lo que se guarda es **el sitio al que volvería**, y ese solo lo sabe
/// Windows (`GetWindowPlacement`). Con la ventana normal no se usa el suyo: para una acoplada a un
/// lado con Windows+flecha da el de antes de acoplarla, y al abrir no quedaría igual.
fn leer(ventana: &WebviewWindow) -> Result<Geometria, String> {
    let hwnd = HWND(ventana.hwnd().map_err(|e| e.to_string())?.0);
    let mut p = WINDOWPLACEMENT {
        length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
        ..Default::default()
    };
    // SAFETY: el handle es el de una ventana de este proceso, y `p` lleva puesto su tamaño, que es
    // lo que la función exige.
    unsafe { GetWindowPlacement(hwnd, &mut p) }.map_err(|e| e.to_string())?;

    let minimizada = p.showCmd == SW_SHOWMINIMIZED.0 as u32;
    let maximizada = p.showCmd == SW_SHOWMAXIMIZED.0 as u32
        || (minimizada && p.flags.contains(WPF_RESTORETOMAXIMIZED));

    let r = if maximizada || minimizada {
        let normal = p.rcNormalPosition;
        // Ese rectángulo cuenta desde el área de trabajo y no desde la pantalla: con la barra de
        // tareas arriba o a la izquierda, le falta lo que ella ocupa.
        let (dx, dy) = ventana
            .current_monitor()
            .ok()
            .flatten()
            .map(|m| {
                let area = m.work_area().position;
                (area.x - m.position().x, area.y - m.position().y)
            })
            .unwrap_or_default();
        Rect {
            x: normal.left + dx,
            y: normal.top + dy,
            ancho: (normal.right - normal.left).max(0) as u32,
            alto: (normal.bottom - normal.top).max(0) as u32,
        }
    } else {
        let sitio = ventana.outer_position().map_err(|e| e.to_string())?;
        let tamano = ventana.outer_size().map_err(|e| e.to_string())?;
        Rect {
            x: sitio.x,
            y: sitio.y,
            ancho: tamano.width,
            alto: tamano.height,
        }
    };

    let escala = ventana.scale_factor().map_err(|e| e.to_string())?;
    Ok(Geometria {
        x: r.x,
        y: r.y,
        width: f64::from(r.ancho) / escala,
        height: f64::from(r.alto) / escala,
        maximized: maximizada,
    })
}

/// Anota dónde está la ventana. Se llama al cerrarla y al salir la app por cualquier otro camino.
///
/// Cuando la app se cierra porque se cerró su ventana, la segunda llamada ya no la encuentra y no
/// hace nada: lo bueno es lo que anotó la primera.
pub fn guardar(app: &AppHandle) {
    let Some(ventana) = app.get_webview_window("main") else {
        return;
    };
    match leer(&ventana) {
        Ok(g) => {
            if let Err(f) = app.state::<AppState>().storage.save_window(&g) {
                crate::avisar!("La ventana no recordara su sitio: {f}");
            }
        }
        Err(e) => crate::avisar!("No se pudo leer el sitio de la ventana: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pantalla(x: i32, y: i32, ancho: u32, alto: u32, escala: f64) -> Pantalla {
        Pantalla {
            area: Rect { x, y, ancho, alto },
            escala,
        }
    }

    fn geometria(x: i32, y: i32, width: f64, height: f64) -> Geometria {
        Geometria { x, y, width, height, maximized: false }
    }

    #[test]
    fn sistema_no_fuerza_ningun_tema() {
        assert_eq!(de_tauri(Theme::System), None);
        assert_eq!(de_tauri(Theme::Light), Some(tauri::Theme::Light));
        assert_eq!(de_tauri(Theme::Dark), Some(tauri::Theme::Dark));
    }

    #[test]
    fn lo_guardado_vuelve_igual_a_su_pantalla() {
        let una = [pantalla(0, 0, 1920, 1040, 1.0)];
        let r = colocar(&geometria(513, 133, 1400.0, 900.0), &una);
        assert_eq!(r, Some(Rect { x: 513, y: 133, ancho: 1400, alto: 900 }));
    }

    /// Acoplada a la izquierda: el borde invisible la saca 7 px por la izquierda y por abajo.
    #[test]
    fn una_ventana_acoplada_a_un_lado_no_se_encoge() {
        let una = [pantalla(0, 0, 1920, 1040, 1.0)];
        let r = colocar(&geometria(-7, 0, 974.0, 1047.0), &una);
        assert_eq!(r, Some(Rect { x: -7, y: 0, ancho: 974, alto: 1047 }));
    }

    #[test]
    fn en_un_monitor_desenchufado_no_se_coloca() {
        let una = [pantalla(0, 0, 1920, 1040, 1.0)];
        assert_eq!(colocar(&geometria(2200, 100, 1000.0, 700.0), &una), None);
        assert_eq!(colocar(&geometria(-1500, 100, 1000.0, 700.0), &una), None);
        // Y sin ninguna pantalla que preguntar, tampoco.
        assert_eq!(colocar(&geometria(0, 0, 1000.0, 700.0), &[]), None);
    }

    /// La ventana asoma, pero no por donde se agarra.
    #[test]
    fn con_la_barra_de_titulo_fuera_no_se_coloca() {
        let una = [pantalla(0, 0, 1920, 1040, 1.0)];
        // Por encima de la pantalla: se ve la mitad de abajo y no hay barra que arrastrar.
        assert_eq!(colocar(&geometria(200, -300, 1000.0, 700.0), &una), None);
        // Debajo de la barra de tareas.
        assert_eq!(colocar(&geometria(200, 1035, 1000.0, 700.0), &una), None);
        // Por la derecha, con 60 px a la vista.
        assert_eq!(colocar(&geometria(1860, 100, 1000.0, 700.0), &una), None);
        // Con 300, en cambio, es como el usuario la dejó.
        assert!(colocar(&geometria(1620, 100, 1000.0, 700.0), &una).is_some());
    }

    #[test]
    fn el_tamano_se_guarda_en_logicos_y_vuelve_con_la_escala_de_su_pantalla() {
        let dos = [pantalla(0, 0, 1920, 1040, 1.0), pantalla(1920, 0, 2880, 1740, 1.5)];
        let r = colocar(&geometria(2000, 50, 1000.0, 700.0), &dos);
        assert_eq!(r, Some(Rect { x: 2000, y: 50, ancho: 1500, alto: 1050 }));
    }

    #[test]
    fn a_caballo_entre_dos_pantallas_manda_la_que_ensena_mas() {
        let dos = [pantalla(0, 0, 1920, 1040, 1.0), pantalla(1920, 0, 2880, 1740, 2.0)];
        // 220 px en la primera y el resto en la segunda.
        let r = colocar(&geometria(1700, 50, 1000.0, 700.0), &dos).expect("cabe en las dos");
        assert_eq!((r.ancho, r.alto), (2000, 1400));
    }

    #[test]
    fn una_ventana_mas_grande_que_la_pantalla_se_ajusta_a_ella() {
        let una = [pantalla(0, 0, 1366, 728, 1.0)];
        let r = colocar(&geometria(0, 0, 2400.0, 1300.0), &una);
        assert_eq!(r, Some(Rect { x: 0, y: 0, ancho: 1382, alto: 744 }));
    }

    #[test]
    fn por_dentro_no_baja_del_minimo() {
        assert_eq!(por_dentro(1416, 16, Some(900.0), 1.0), 1400);
        assert_eq!(por_dentro(300, 16, Some(900.0), 1.0), 900);
        assert_eq!(por_dentro(300, 24, Some(900.0), 1.5), 1350);
        assert_eq!(por_dentro(0, 16, Some(900.0), 1.0), 900);
        assert_eq!(por_dentro(300, 16, None, 1.0), 284);
    }

    /// El archivo se puede editar a mano: ningún número tumba el arranque.
    #[test]
    fn unos_numeros_imposibles_no_dan_panico() {
        let una = [pantalla(0, 0, 1920, 1040, 1.0)];
        for (x, y, w, h) in [
            (i32::MAX, i32::MAX, 1e300, 1e300),
            (i32::MIN, i32::MIN, 1000.0, 700.0),
            (100, 100, -5.0, -5.0),
            (100, 100, 0.0, 0.0),
        ] {
            assert_eq!(colocar(&geometria(x, y, w, h), &una), None, "{x},{y} {w}x{h}");
        }
    }
}
