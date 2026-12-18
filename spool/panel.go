package main

import (
	_ "embed"
	"encoding/json"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
)

//go:embed panel.html
var panelHTML []byte

//go:embed icono/icono-128.png
var iconoPNG []byte

const puertoPanel = 7317

func normalizarToken(t string) string {
	t = strings.ToUpper(strings.TrimSpace(t))
	var b strings.Builder
	for _, r := range t {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func responder(w http.ResponseWriter, v any, err error) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if err != nil {
		w.WriteHeader(400)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
		return
	}
	_ = json.NewEncoder(w).Encode(v)
}

type vinculoVista struct {
	Indice    int           `json:"indice"`
	Token     string        `json:"token"`
	Impresora string        `json:"impresora"`
	CodePage  int           `json:"codepage"`
	Nombre    string        `json:"nombre"`
	Local     string        `json:"local"`
	Ancho     int           `json:"ancho"`
	Pausado   bool          `json:"pausado"`
	Archivos  bool          `json:"archivos"` // impresora de archivos (PDF…): solo se ve en pantalla
	Estado    EstadoVinculo `json:"estado"`
}

func estadoPanel() map[string]any {
	c := copiaConfig()
	imps, pred, err := ListarImpresoras()
	errImps := ""
	if err != nil {
		errImps = err.Error()
	}
	var vs []vinculoVista
	for i, v := range c.Vinculos {
		vs = append(vs, vinculoVista{i, tokenCorto(v.Token), v.Impresora, v.CodePage, v.Nombre, v.Local, v.Ancho, v.Desactivar, EsImpresoraDeArchivos(v.Impresora), copiaEstado(v.Token)})
	}
	capMu.Lock()
	ce := capEstado
	ut := ultimoTexto
	capMu.Unlock()
	capCfg := c.Captura
	capCfg.Token = tokenCorto(capCfg.Token)
	return map[string]any{
		"version": version, "pc": nombrePC(), "servidor": c.Servidor, "servidorListo": c.SupabaseURL != "",
		"impresoras": imps, "predeterminada": pred, "errorImpresoras": errImps,
		"vinculos": vs, "captura": capCfg, "capturaEstado": ce, "ultimoTexto": ut,
		"capturaIndice": indiceDeToken(c, c.Captura.Token),
		"inicio":        inicioConWindows(), "eventos": ultimosEventos(),
		"actualizacion": estadoActualizacion(),
	}
}

func indiceDeToken(c Config, t string) int {
	for i, v := range c.Vinculos {
		if v.Token == t {
			return i
		}
	}
	return -1
}

func iniciarPanel() (net.Listener, error) {
	l, err := net.Listen("tcp", "127.0.0.1:"+strconv.Itoa(puertoPanel))
	if err != nil {
		return nil, err
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/icono.png", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "max-age=86400")
		_, _ = w.Write(iconoPNG)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(panelHTML)
	})
	api := func(ruta string, f func(r *http.Request) (any, error)) {
		mux.HandleFunc(ruta, func(w http.ResponseWriter, r *http.Request) {
			// Solo desde el propio panel: evita que una página web cualquiera le hable al programa
			host := strings.Split(r.Host, ":")[0]
			if (host != "127.0.0.1" && host != "localhost") || (r.Method == "POST" && r.Header.Get("X-CloudTicket") != "1") {
				http.Error(w, "no permitido", http.StatusForbidden)
				return
			}
			v, err := f(r)
			responder(w, v, err)
		})
	}
	leer := func(r *http.Request, v any) error {
		return json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1<<20)).Decode(v)
	}

	api("/api/estado", func(r *http.Request) (any, error) { return estadoPanel(), nil })
	api("/api/salir", func(r *http.Request) (any, error) {
		registrar("info", "Programa cerrado desde el panel")
		go func() { time.Sleep(300 * time.Millisecond); salir() }()
		return map[string]bool{"ok": true}, nil
	})
	// Otra copia del programa pide mostrar la ventana del panel
	api("/api/mostrar", func(r *http.Request) (any, error) {
		go abrirNavegador("http://127.0.0.1:" + strconv.Itoa(puertoPanel) + "/")
		return map[string]bool{"ok": true}, nil
	})
	api("/api/vistas", func(r *http.Request) (any, error) { return ultimasVistas(), nil })
	api("/api/vistas/limpiar", func(r *http.Request) (any, error) { limpiarVistas(); return map[string]bool{"ok": true}, nil })

	api("/api/vincular", func(r *http.Request) (any, error) {
		var p struct {
			Token     string `json:"token"`
			Impresora string `json:"impresora"`
			CodePage  int    `json:"codepage"`
		}
		if err := leer(r, &p); err != nil {
			return nil, err
		}
		tok := normalizarToken(p.Token)
		if len(strings.ReplaceAll(tok, "-", "")) < 10 {
			return nil, errorServidor{"Pegá el token completo (empieza con CT-)."}
		}
		if p.Impresora == "" {
			return nil, errorServidor{"Elegí la impresora de esta PC."}
		}
		if EsImpresoraVirtual(p.Impresora) {
			return nil, errImpresoraVirtual
		}
		if p.CodePage == 0 {
			p.CodePage = 2
		}
		info, err := apiPing(tok, p.Impresora)
		if err != nil {
			return nil, err
		}
		cfgMu.Lock()
		nuevo := Vinculo{Token: tok, Impresora: p.Impresora, CodePage: p.CodePage, Nombre: info.Nombre, Local: info.Local, Ancho: info.Ancho}
		reemplazado := false
		for i := range cfg.Vinculos {
			if cfg.Vinculos[i].Token == tok {
				cfg.Vinculos[i] = nuevo
				reemplazado = true
			}
		}
		if !reemplazado {
			cfg.Vinculos = append(cfg.Vinculos, nuevo)
		}
		if cfg.Captura.Token == "" {
			cfg.Captura.Token = tok
		}
		err = guardarConfig()
		cfgMu.Unlock()
		reiniciarTrabajadores()
		registrar("ok", "Vinculada %s (%s) a la impresora %s", info.Nombre, info.Local, p.Impresora)
		return info, err
	})

	api("/api/vinculo", func(r *http.Request) (any, error) {
		var p struct {
			Indice    int    `json:"indice"`
			Accion    string `json:"accion"` // guardar | eliminar | prueba | pausar | reanudar
			Impresora string `json:"impresora"`
			CodePage  int    `json:"codepage"`
		}
		if err := leer(r, &p); err != nil {
			return nil, err
		}
		cfgMu.Lock()
		if p.Indice < 0 || p.Indice >= len(cfg.Vinculos) {
			cfgMu.Unlock()
			return nil, errorServidor{"No existe esa comandera"}
		}
		v := cfg.Vinculos[p.Indice]
		switch p.Accion {
		case "eliminar":
			cfg.Vinculos = append(cfg.Vinculos[:p.Indice], cfg.Vinculos[p.Indice+1:]...)
			if cfg.Captura.Token == v.Token {
				cfg.Captura.Token = ""
				if len(cfg.Vinculos) > 0 {
					cfg.Captura.Token = cfg.Vinculos[0].Token
				}
			}
		case "guardar":
			if EsImpresoraVirtual(p.Impresora) {
				cfgMu.Unlock()
				return nil, errImpresoraVirtual
			}
			if p.Impresora != "" {
				cfg.Vinculos[p.Indice].Impresora = p.Impresora
			}
			cfg.Vinculos[p.Indice].CodePage = p.CodePage
		case "pausar":
			cfg.Vinculos[p.Indice].Desactivar = true
		case "reanudar":
			cfg.Vinculos[p.Indice].Desactivar = false
		case "prueba":
			cfgMu.Unlock()
			err := ImprimirRAW(v.Impresora, "CloudTicket prueba", TicketPrueba(v.Nombre, v.Local, v.Impresora, v.CodePage))
			if err != nil {
				registrar("error", "Prueba en %s: %v", v.Impresora, err)
				return nil, err
			}
			registrar("ok", "Prueba enviada a %s", v.Impresora)
			return map[string]bool{"ok": true}, nil
		}
		err := guardarConfig()
		cfgMu.Unlock()
		reiniciarTrabajadores()
		return map[string]bool{"ok": true}, err
	})

	api("/api/captura", func(r *http.Request) (any, error) {
		var p struct {
			Activa       bool   `json:"activa"`
			Puerto       int    `json:"puerto"`
			DesdeLaRed   bool   `json:"desdeLaRed"`
			Reenviar     string `json:"reenviar"`
			Indice       int    `json:"indice"`
			AgregarCorte bool   `json:"agregarCorte"`
		}
		if err := leer(r, &p); err != nil {
			return nil, err
		}
		if p.Puerto <= 0 || p.Puerto > 65535 || p.Puerto == puertoPanel {
			return nil, errorServidor{"Puerto inválido"}
		}
		if EsImpresoraVirtual(p.Reenviar) {
			return nil, errorServidor{"En \"Imprimir igual en\" elegí la impresora real (por ejemplo la TP85K), no la virtual: si no, el ticket da vueltas sin parar."}
		}
		cfgMu.Lock()
		cfg.Captura.Activa, cfg.Captura.Puerto, cfg.Captura.DesdeLaRed = p.Activa, p.Puerto, p.DesdeLaRed
		cfg.Captura.Reenviar, cfg.Captura.AgregarCorte = p.Reenviar, p.AgregarCorte
		if p.Indice >= 0 && p.Indice < len(cfg.Vinculos) {
			cfg.Captura.Token = cfg.Vinculos[p.Indice].Token
		}
		err := guardarConfig()
		cfgMu.Unlock()
		reiniciarCaptura()
		return map[string]bool{"ok": true}, err
	})

	api("/api/actualizar", func(r *http.Request) (any, error) {
		if err := actualizarAhora(); err != nil {
			return nil, err
		}
		return map[string]bool{"ok": true}, nil
	})
	api("/api/actualizar-solo", func(r *http.Request) (any, error) {
		var p struct {
			Activo bool `json:"activo"`
		}
		if err := leer(r, &p); err != nil {
			return nil, err
		}
		cfgMu.Lock()
		cfg.NoActualizarSolo = !p.Activo
		cfgMu.Unlock()
		return map[string]bool{"ok": true}, guardarConfig()
	})
	api("/api/inicio", func(r *http.Request) (any, error) {
		var p struct {
			Activo bool `json:"activo"`
		}
		if err := leer(r, &p); err != nil {
			return nil, err
		}
		cfgMu.Lock()
		cfg.InicioDecidido = true
		_ = guardarConfig()
		cfgMu.Unlock()
		return map[string]bool{"ok": true}, setInicioConWindows(p.Activo)
	})

	api("/api/servidor", func(r *http.Request) (any, error) {
		var p struct {
			Servidor string `json:"servidor"`
		}
		if err := leer(r, &p); err != nil {
			return nil, err
		}
		s := strings.TrimRight(strings.TrimSpace(p.Servidor), "/")
		if !strings.HasPrefix(s, "http") {
			s = "https://" + s
		}
		url, key, err := bajarConfigServidor(s)
		if err != nil {
			return nil, err
		}
		cfgMu.Lock()
		cfg.Servidor, cfg.SupabaseURL, cfg.AnonKey = s, url, key
		err = guardarConfig()
		cfgMu.Unlock()
		reiniciarTrabajadores()
		return map[string]bool{"ok": true}, err
	})

	api("/api/impresora-virtual", func(r *http.Request) (any, error) {
		c := copiaConfig().Captura
		if err := crearImpresoraVirtual(c.Puerto); err != nil {
			return nil, err
		}
		registrar("ok", "Impresora virtual \"PedidosYa (CloudTicket)\" creada")
		return map[string]bool{"ok": true}, nil
	})

	go func() { _ = http.Serve(l, mux) }()
	return l, nil
}
