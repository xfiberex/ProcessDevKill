<#
.SYNOPSIS
    Lo que CDP no alcanza de la copia de prueba: sus ventanas de Windows y las teclas de verdad.

.DESCRIPTION
    Lo llama tools/envivo.mjs. Este archivo va SIN TILDES a proposito: PowerShell 5.1 lee un .ps1
    sin BOM como ANSI, y una tilde en UTF-8 rompe el analisis.

    -Accion ventanas  Lista las ventanas visibles de nivel superior del proceso y de sus hijos
                      (WebView2 corre en procesos hijos). El menu de clic derecho del navegador es
                      una de esas ventanas: asi se ve si ha salido (T14-02).
    -Accion teclas    Pone delante la ventana de la copia y pulsa una combinacion con keybd_event.
                      Un atajo del navegador (F5, Ctrl+R) no se dispara con un evento de CDP ni con
                      un mensaje a la ventana: hace falta entrada real.

    -Accion marco     Donde esta la ventana de la copia, si va maximizada, si su barra de titulo va
                      en oscuro, y el area de trabajo de su pantalla (T14-03 y T14-04).
    -Accion mover     La pone en -Rect "x,y,ancho,alto". Los de fuera, con el marco.
    -Accion maximizar, restaurar, cerrar
                      Lo mismo que sus tres botones. "cerrar" manda WM_CLOSE, que es lo que manda
                      la X: matar el proceso no pasaria por el codigo que guarda el sitio.

    LAS TECLAS SOLO SALEN SI LA VENTANA DE DELANTE ES LA DE LA COPIA. Se comprueba justo antes de
    cada pulsacion; si no lo es, no se pulsa nada y se contesta ok=false. Una tecla real va a quien
    tenga el foco, y ese puede ser un programa del usuario: es la regla que no se rompe.

    Contesta siempre una linea de JSON.
#>
param(
    [Parameter(Mandatory)][int]$IdProceso,
    [Parameter(Mandatory)][ValidateSet("ventanas", "teclas", "marco", "mover", "maximizar", "restaurar", "cerrar")][string]$Accion,
    # Codigos de tecla virtual separados por comas, en el orden en que se pulsan: "17,82" es Ctrl+R.
    [string]$Teclas = "",
    [string]$Rect = ""
)

$ErrorActionPreference = "Stop"

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class PdkVentana {
    delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc fn, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out RECT r);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int Tam; public RECT Pantalla, Area; public uint Flags; }
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr hwnd, out RECT r);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr tras, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int como);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr contexto);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int cual, out int valor, int tam);

    // Sin esto PowerShell ve las medidas de una pantalla al 100 %, y no las que hay.
    static void VerPixelesReales() { SetThreadDpiAwarenessContext(new IntPtr(-4)); }

    // x, y, ancho y alto de fuera; ancho y alto de dentro; el area de trabajo; dpi; maximizada;
    // y la barra en oscuro (DWMWA_USE_IMMERSIVE_DARK_MODE): 1, 0, o -1 si Windows no lo dice.
    public static int[] Marco(IntPtr hwnd) {
        VerPixelesReales();
        RECT r, c;
        GetWindowRect(hwnd, out r);
        GetClientRect(hwnd, out c);
        var m = new MONITORINFO { Tam = Marshal.SizeOf(typeof(MONITORINFO)) };
        GetMonitorInfo(MonitorFromWindow(hwnd, 2), ref m);
        int oscuro;
        if (DwmGetWindowAttribute(hwnd, 20, out oscuro, 4) != 0) oscuro = -1;
        return new[] { r.L, r.T, r.R - r.L, r.B - r.T, c.R, c.B, m.Area.L, m.Area.T, m.Area.R - m.Area.L,
                       m.Area.B - m.Area.T, (int)GetDpiForWindow(hwnd), IsZoomed(hwnd) ? 1 : 0, oscuro };
    }

    // SWP_NOZORDER | SWP_NOACTIVATE: ni la trae delante ni le da el foco.
    public static bool Mover(IntPtr hwnd, int[] r) {
        VerPixelesReales();
        return SetWindowPos(hwnd, IntPtr.Zero, r[0], r[1], r[2], r[3], 0x14);
    }
    public static bool Maximizar(IntPtr hwnd) { return ShowWindowAsync(hwnd, 3); }
    public static bool Restaurar(IntPtr hwnd) { return ShowWindowAsync(hwnd, 9); }
    public static bool Cerrar(IntPtr hwnd) { return PostMessage(hwnd, 0x10, IntPtr.Zero, IntPtr.Zero); }

    public class Ventana { public long Hwnd; public string Clase; public uint Pid; public int Ancho; public int Alto; }

    public static List<Ventana> Ventanas(HashSet<uint> pids) {
        var lista = new List<Ventana>();
        EnumWindows((hwnd, l) => {
            uint pid;
            GetWindowThreadProcessId(hwnd, out pid);
            if (!pids.Contains(pid) || !IsWindowVisible(hwnd)) return true;
            var clase = new StringBuilder(256);
            GetClassName(hwnd, clase, 256);
            RECT r;
            GetWindowRect(hwnd, out r);
            lista.Add(new Ventana { Hwnd = hwnd.ToInt64(), Clase = clase.ToString(), Pid = pid, Ancho = r.R - r.L, Alto = r.B - r.T });
            return true;
        }, IntPtr.Zero);
        return lista;
    }

    static bool EsDeLaCopia(HashSet<uint> pids) {
        uint pid;
        GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        return pids.Contains(pid);
    }

    // Las flechas, Inicio, Fin, RePag, AvPag, Insert y Supr son teclas extendidas: sin la marca,
    // Windows las toma por las del teclado numerico, que con BloqNum escriben cifras.
    static uint Extendida(byte vk) { return (vk >= 0x21 && vk <= 0x28) || vk == 0x2D || vk == 0x2E ? 1u : 0u; }

    // Devuelve "" si pulso, o el motivo por el que no.
    public static string Pulsar(IntPtr hwnd, HashSet<uint> pids, byte[] teclas) {
        IntPtr antes = GetForegroundWindow();
        if (!EsDeLaCopia(pids)) {
            // Windows solo deja traer una ventana delante a quien ya tiene la entrada: se comparte
            // la cola de entrada con la ventana de delante el instante que dura la llamada.
            uint otroPid;
            uint hiloDelante = GetWindowThreadProcessId(antes, out otroPid);
            uint yo = GetCurrentThreadId();
            AttachThreadInput(yo, hiloDelante, true);
            BringWindowToTop(hwnd);
            SetForegroundWindow(hwnd);
            AttachThreadInput(yo, hiloDelante, false);
            Thread.Sleep(300);
        }
        if (!EsDeLaCopia(pids)) return "Windows no dejo poner delante la ventana de la copia";

        int pulsadas = 0;
        try {
            foreach (byte vk in teclas) {
                if (!EsDeLaCopia(pids)) return "la ventana de la copia dejo de estar delante";
                keybd_event(vk, 0, Extendida(vk), UIntPtr.Zero);
                pulsadas++;
                Thread.Sleep(30);
            }
        } finally {
            // Se sueltan siempre, y en orden inverso: una tecla que se queda pulsada es de todos.
            for (int i = pulsadas - 1; i >= 0; i--) keybd_event(teclas[i], 0, 2 | Extendida(teclas[i]), UIntPtr.Zero);
        }
        return "";
    }
}
"@

# El proceso y todos sus descendientes.
$todos = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId
$pids = New-Object 'System.Collections.Generic.HashSet[uint32]'
[void]$pids.Add([uint32]$IdProceso)
do {
    $nuevos = 0
    foreach ($p in $todos) {
        if ($pids.Contains([uint32]$p.ParentProcessId) -and $pids.Add([uint32]$p.ProcessId)) { $nuevos++ }
    }
} while ($nuevos -gt 0)

$ventanas = [PdkVentana]::Ventanas($pids)

if ($Accion -eq "ventanas") {
    $salida = @($ventanas | ForEach-Object {
        @{ hwnd = $_.Hwnd; clase = $_.Clase; pid = $_.Pid; ancho = $_.Ancho; alto = $_.Alto }
    })
    ConvertTo-Json -Compress -InputObject $salida
    exit 0
}

# La ventana de la app: la mas grande de las del proceso principal.
$principal = $ventanas | Where-Object { $_.Pid -eq $IdProceso } |
    Sort-Object { $_.Ancho * $_.Alto } -Descending | Select-Object -First 1
if (-not $principal) {
    ConvertTo-Json -Compress -InputObject @{ ok = $false; motivo = "la copia no tiene ninguna ventana visible" }
    exit 0
}

$hwnd = [IntPtr]$principal.Hwnd
if ($Accion -eq "marco") {
    $m = [PdkVentana]::Marco($hwnd)
    ConvertTo-Json -Compress -InputObject @{
        ok = $true; x = $m[0]; y = $m[1]; ancho = $m[2]; alto = $m[3]; dentro = @($m[4], $m[5])
        area = @{ x = $m[6]; y = $m[7]; ancho = $m[8]; alto = $m[9] }
        escala = $m[10] / 96; maximizada = ($m[11] -eq 1); oscuro = $m[12]
    }
    exit 0
}
if ($Accion -ne "teclas") {
    $hecho = switch ($Accion) {
        "mover"     { [PdkVentana]::Mover($hwnd, [int[]]($Rect -split ",")) }
        "maximizar" { [PdkVentana]::Maximizar($hwnd) }
        "restaurar" { [PdkVentana]::Restaurar($hwnd) }
        "cerrar"    { [PdkVentana]::Cerrar($hwnd) }
    }
    ConvertTo-Json -Compress -InputObject @{ ok = [bool]$hecho; motivo = "Windows no acepto $Accion" }
    exit 0
}

$codigos = [byte[]]@($Teclas -split "," | Where-Object { $_ -ne "" } | ForEach-Object { [byte]$_ })
$motivo = [PdkVentana]::Pulsar([IntPtr]$principal.Hwnd, $pids, $codigos)
ConvertTo-Json -Compress -InputObject @{ ok = ($motivo -eq ""); motivo = $motivo }
