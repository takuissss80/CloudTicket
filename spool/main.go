// CloudTicket Impresión: recibe las comandas de la web y las imprime en la
// comandera de esta PC. También puede capturar los tickets que imprime otro
// programa (p. ej. PedidosYa) para importarlos como pedidos.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"time"
)

var (
	version            = "1.8.1"
	servidorPorDefecto = "https://www.cloudticket.com.ar"
	// Datos públicos de conexión (los mismos que publica la web en /spool-config.json).
	// Se usan si no se puede bajar la configuración: en algunas redes la web no responde al programa.
	supabaseIncluida = "https://pamtiheprrgqmbwqzydt.supabase.co"
	anonKeyIncluida  = "sb_publishable_PKR_VRFL4dEX5Nv90akhxA_dsKL4DD4"
)

func main() {
	segundoPlano := flag.Bool("segundo-plano", false, "no abrir el panel al iniciar (inicio con Windows)")
	flag.Parse()

	url := "http://127.0.0.1:" + strconv.Itoa(puertoPanel) + "/"
	if _, err := iniciarPanel(); err != nil && cerrarVersionVieja(url) {
		// Había otra versión corriendo (ej.: se instaló una nueva encima): se cerró y arranca esta
		time.Sleep(1500 * time.Millisecond)
		_, err = iniciarPanel()
		if err != nil {
			fmt.Fprintln(os.Stderr, "No se pudo abrir el panel:", err)
			os.Exit(1)
		}
	} else if err != nil {
		// Ya está abierto: se le pide al programa que ya corre que muestre su ventana
		if r, e := http.Get(url + "api/estado"); e == nil {
			r.Body.Close()
			pedido, _ := http.NewRequest("POST", url+"api/mostrar", nil)
			pedido.Header.Set("X-CloudTicket", "1")
			if r2, e2 := http.DefaultClient.Do(pedido); e2 == nil && r2.StatusCode == http.StatusOK {
				r2.Body.Close()
				return
			}
			abrirEnNavegador(url) // versión vieja corriendo: se abre como antes
			return
		}
		fmt.Fprintln(os.Stderr, "No se pudo abrir el panel:", err)
		os.Exit(1)
	}

	cargarConfig()
	registrar("info", "CloudTicket Impresión v%s iniciado en %s", version, nombrePC())
	asegurarInicioConWindows()
	go func() {
		if err := asegurarServidor(); err != nil {
			registrar("error", "Servidor: %v", err)
		}
	}()
	reiniciarTrabajadores()
	reiniciarCaptura()
	go vigilarActualizaciones()
	iniciarBandeja(url)

	if !*segundoPlano {
		time.Sleep(300 * time.Millisecond)
		abrirNavegador(url)
	}
	select {}
}

// asegurarInicioConWindows: el inicio con Windows viene activado. La primera vez se activa solo;
// si después lo desactivan desde el panel, se respeta. Si está activo, se actualiza la ruta del
// programa (por si se descargó una versión nueva en otra carpeta).
func asegurarInicioConWindows() {
	cfgMu.Lock()
	decidido := cfg.InicioDecidido
	if !decidido {
		cfg.InicioDecidido = true
		_ = guardarConfig()
	}
	cfgMu.Unlock()
	if decidido && !inicioConWindows() {
		return
	}
	if err := setInicioConWindows(true); err != nil {
		registrar("error", "No se pudo activar el inicio con Windows: %v", err)
	} else if !decidido {
		registrar("info", "Inicio con Windows activado: el programa arranca solo al prender la PC")
	}
}

// cerrarVersionVieja: si el programa que ya corre es de otra versión, le pide que se cierre
// para que quede la nueva. Devuelve true si lo cerró.
func cerrarVersionVieja(url string) bool {
	r, err := http.Get(url + "api/estado")
	if err != nil {
		return false
	}
	var est struct {
		Version string `json:"version"`
	}
	_ = json.NewDecoder(r.Body).Decode(&est)
	r.Body.Close()
	if est.Version == "" || est.Version == version {
		return false
	}
	pedido, _ := http.NewRequest("POST", url+"api/salir", nil)
	pedido.Header.Set("X-CloudTicket", "1")
	if r2, e := http.DefaultClient.Do(pedido); e == nil {
		r2.Body.Close()
		return true
	}
	return false
}
