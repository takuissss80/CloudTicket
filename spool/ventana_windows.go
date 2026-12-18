//go:build windows

package main

// Ventana propia del panel: usa WebView2 (el motor web que trae Windows 10 y 11), así el
// panel no depende de qué navegador tenga la PC ni de cómo esté configurado.
// Si la PC no tiene WebView2, se abre como antes en Chrome o Edge.

import (
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"unsafe"

	"github.com/jchv/go-webview2"
)

var (
	ventanaMu      sync.Mutex
	ventanaAbierta bool
	ventanaHWND    uintptr

	procMostrarVentana    = user32.NewProc("ShowWindow")
	procSetWindowPos      = user32.NewProc("SetWindowPos")
	procSystemParamsInfoW = user32.NewProc("SystemParametersInfoW")
)

// abrirVentanaPanel abre (o trae al frente) la ventana del panel. Devuelve false si no se pudo.
func abrirVentanaPanel(url string) bool {
	ventanaMu.Lock()
	if ventanaAbierta {
		h := ventanaHWND
		ventanaMu.Unlock()
		if h != 0 {
			procMostrarVentana.Call(h, 9 /*SW_RESTORE*/)
			procSetForegroundWindow.Call(h)
		}
		return true
	}
	ventanaAbierta = true
	ventanaMu.Unlock()

	listo := make(chan bool, 1)
	go func() {
		// La ventana vive siempre en el mismo hilo de Windows
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		perfil := filepath.Join(os.Getenv("LOCALAPPDATA"), "CloudTicketImpresion", "webview")
		_ = os.MkdirAll(perfil, 0o755)
		// Tamaño según la pantalla: en monitores chicos (ej. 1366×768) una ventana más alta que
		// la pantalla quedaba con la barra de título afuera y no se podía mover ni minimizar
		x, y, ancho, alto := lugarVentana(1100, 860)
		w := webview2.NewWithOptions(webview2.WebViewOptions{
			DataPath:  perfil,
			AutoFocus: true,
			WindowOptions: webview2.WindowOptions{
				Title: "CloudTicket Impresión", Width: uint(ancho), Height: uint(alto), IconId: 1,
			},
		})
		if w == nil {
			ventanaMu.Lock()
			ventanaAbierta = false
			ventanaMu.Unlock()
			listo <- false
			return
		}
		ventanaMu.Lock()
		ventanaHWND = uintptr(w.Window())
		ventanaMu.Unlock()
		procSetWindowPos.Call(ventanaHWND, 0, uintptr(x), uintptr(y), uintptr(ancho), uintptr(alto), 0x0004 /*SWP_NOZORDER*/)
		w.Navigate(url)
		listo <- true
		w.Run() // hasta que se cierre la ventana; el programa sigue en la bandeja
		w.Destroy()
		ventanaMu.Lock()
		ventanaAbierta, ventanaHWND = false, 0
		ventanaMu.Unlock()
	}()
	return <-listo
}

// lugarVentana centra la ventana dentro del área útil de la pantalla (sin la barra de tareas),
// achicándola si no entra, para que la barra de título quede siempre visible.
func lugarVentana(anchoQuiero, altoQuiero int32) (x, y, ancho, alto int32) {
	var r struct{ Left, Top, Right, Bottom int32 }
	if ok, _, _ := procSystemParamsInfoW.Call(0x0030 /*SPI_GETWORKAREA*/, 0, uintptr(unsafe.Pointer(&r)), 0); ok == 0 || r.Right <= r.Left {
		r.Left, r.Top, r.Right, r.Bottom = 0, 0, 1366, 728
	}
	libreAncho, libreAlto := r.Right-r.Left, r.Bottom-r.Top
	ancho, alto = anchoQuiero, altoQuiero
	if ancho > libreAncho-20 {
		ancho = libreAncho - 20
	}
	if alto > libreAlto-10 {
		alto = libreAlto - 10
	}
	x = r.Left + (libreAncho-ancho)/2
	y = r.Top + (libreAlto-alto)/2
	if y < r.Top {
		y = r.Top
	}
	return
}
