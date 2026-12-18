#!/bin/sh
# Compila el programa de Windows y lo deja en la web para descargar.
# Requiere Go 1.22+ (usa go-webview2 para la ventana del panel) y Node (solo para ponerle el ícono al .exe).
set -e
cd "$(dirname "$0")"
VERSION=$(sed -n 's/^\tversion *= "\(.*\)"/\1/p' main.go)
go test ./...
SALIDA=../public/descargas/CloudTicketImpresion.exe
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-H=windowsgui -s -w" -o "$SALIDA" .
( cd icono && [ -d node_modules ] || npm install --silent )
node icono/poner-icono.mjs "$SALIDA" icono/cloudticket.ico "$VERSION"
echo "Listo: public/descargas/CloudTicketImpresion.exe (v$VERSION)"
# Versión publicada: los programas instalados la consultan y se actualizan solos
SUMA=$(sha256sum "$SALIDA" | cut -d' ' -f1)
printf '{"version":"%s","sha256":"%s","url":"/descargas/CloudTicketImpresion.exe"}\n' "$VERSION" "$SUMA" > ../public/descargas/version.json
echo "Publicada: public/descargas/version.json (v$VERSION)"
