//go:build windows

package main

import (
	"os"
	"os/exec"
)

// reemplazarYReiniciar: Windows no deja sobrescribir un .exe que está corriendo, pero sí
// renombrarlo. Se aparta el actual (.viejo), se pone el nuevo en su lugar y se lo arranca:
// el nuevo ve que corre otra versión y le pide que se cierre.
func reemplazarYReiniciar(datos []byte) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	nuevo, viejo := exe+".nuevo", exe+".viejo"
	if err := os.WriteFile(nuevo, datos, 0o755); err != nil {
		return err
	}
	_ = os.Remove(viejo)
	if err := os.Rename(exe, viejo); err != nil {
		_ = os.Remove(nuevo)
		return err
	}
	if err := os.Rename(nuevo, exe); err != nil {
		_ = os.Rename(viejo, exe)
		return err
	}
	if err := exec.Command(exe, "-segundo-plano").Start(); err != nil {
		// No arrancó: se vuelve a dejar la versión anterior
		_ = os.Remove(exe)
		_ = os.Rename(viejo, exe)
		return err
	}
	return nil
}
