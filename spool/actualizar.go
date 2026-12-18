package main

// Actualización automática: el programa se fija cada unas horas si en la web hay una versión
// nueva (descargas/version.json). Si la hay, la baja, controla que llegó entera (SHA-256),
// reemplaza su propio .exe y arranca la nueva, que cierra a esta. La configuración no se toca.

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type infoVersion struct {
	Version string `json:"version"`
	Sha256  string `json:"sha256"`
	URL     string `json:"url"`
}

var (
	actMu     sync.Mutex
	actEstado = map[string]any{"disponible": "", "estado": "", "error": ""}
)

func estadoActualizacion() map[string]any {
	actMu.Lock()
	defer actMu.Unlock()
	c := map[string]any{}
	for k, v := range actEstado {
		c[k] = v
	}
	c["auto"] = !copiaConfig().NoActualizarSolo
	return c
}

func marcarAct(k string, v any) {
	actMu.Lock()
	actEstado[k] = v
	actMu.Unlock()
}

// versionMayor: ¿a es más nueva que b? ("1.7.11" > "1.7.9")
func versionMayor(a, b string) bool {
	pa, pb := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(pa) || i < len(pb); i++ {
		var x, y int
		if i < len(pa) {
			x, _ = strconv.Atoi(pa[i])
		}
		if i < len(pb) {
			y, _ = strconv.Atoi(pb[i])
		}
		if x != y {
			return x > y
		}
	}
	return false
}

func consultarVersion() (*infoVersion, error) {
	c := copiaConfig()
	base := strings.TrimRight(c.Servidor, "/")
	if base == "" {
		base = servidorPorDefecto
	}
	cli := &http.Client{Timeout: 20 * time.Second}
	r, err := cli.Get(base + "/descargas/version.json?v=" + strconv.FormatInt(time.Now().Unix(), 10))
	if err != nil {
		return nil, err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return nil, fmt.Errorf("la web respondió %d", r.StatusCode)
	}
	var v infoVersion
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&v); err != nil {
		return nil, err
	}
	if v.URL != "" && !strings.HasPrefix(v.URL, "http") {
		v.URL = base + "/" + strings.TrimLeft(v.URL, "/")
	}
	return &v, nil
}

// vigilarActualizaciones corre en segundo plano todo el tiempo
func vigilarActualizaciones() {
	limpiarActualizacionVieja()
	time.Sleep(2 * time.Minute)
	for {
		if v, err := consultarVersion(); err == nil && versionMayor(v.Version, version) {
			marcarAct("disponible", v.Version)
			if !copiaConfig().NoActualizarSolo {
				if err := aplicarActualizacion(v); err != nil {
					registrar("error", "No se pudo actualizar a la v%s: %v", v.Version, err)
				}
			}
		}
		time.Sleep(3 * time.Hour)
	}
}

// actualizarAhora: desde el botón del panel
func actualizarAhora() error {
	v, err := consultarVersion()
	if err != nil {
		return fmt.Errorf("no se pudo consultar la web: %w", err)
	}
	if !versionMayor(v.Version, version) {
		marcarAct("disponible", "")
		return errors.New("ya tenés la última versión")
	}
	return aplicarActualizacion(v)
}

func aplicarActualizacion(v *infoVersion) error {
	if v.URL == "" || len(v.Sha256) != 64 {
		return errors.New("información de versión incompleta")
	}
	marcarAct("estado", "Bajando la versión "+v.Version+"…")
	cli := &http.Client{Timeout: 10 * time.Minute}
	r, err := cli.Get(v.URL)
	if err != nil {
		marcarAct("estado", "")
		return err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		marcarAct("estado", "")
		return fmt.Errorf("la descarga respondió %d", r.StatusCode)
	}
	datos, err := io.ReadAll(io.LimitReader(r.Body, 100<<20))
	if err != nil {
		marcarAct("estado", "")
		return err
	}
	suma := sha256.Sum256(datos)
	if hex.EncodeToString(suma[:]) != strings.ToLower(v.Sha256) || len(datos) < 1<<20 || string(datos[:2]) != "MZ" {
		marcarAct("estado", "")
		return errors.New("el archivo bajado no coincide con el publicado (se descartó)")
	}
	marcarAct("estado", "Instalando la versión "+v.Version+"…")
	registrar("info", "Actualizando de la v%s a la v%s", version, v.Version)
	if err := reemplazarYReiniciar(datos); err != nil {
		marcarAct("estado", "")
		return err
	}
	return nil
}

func limpiarActualizacionVieja() {
	if exe, err := os.Executable(); err == nil {
		_ = os.Remove(exe + ".viejo")
		_ = os.Remove(exe + ".nuevo")
	}
}
