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

	"github.com/jchv/go-webview2"
)

var (
	ventanaMu      sync.Mutex
	ventanaAbierta bool
	ventanaHWND    uintptr

	procMostrarVentana = user32.NewProc("ShowWindow")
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
		w := webview2.NewWithOptions(webview2.WebViewOptions{
			DataPath:  perfil,
			AutoFocus: true,
			WindowOptions: webview2.WindowOptions{
				Title: "CloudTicket Impresión", Width: 1100, Height: 860, IconId: 1, Center: true,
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
