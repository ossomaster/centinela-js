#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { enviarReporte, obtenerDestino } from './envio'

// npx centinela: envía un error de prueba con la dirección del entorno o del .env de la carpeta actual
const main = async () => {
	if (!process.env.CENTINELA_URL) {
		try {
			const linea = /^\s*CENTINELA_URL\s*=\s*(.+)$/m.exec(readFileSync('.env', 'utf8'))
			if (linea) process.env.CENTINELA_URL = linea[1]!.trim().replace(/^(['"])(.*)\1$/, '$2')
		} catch {
			// Sin .env solo cuenta el entorno
		}
	}
	const destino = obtenerDestino()
	const fallo = destino
		? await enviarReporte(destino, { tipo: 'Prueba', mensaje: 'Error de prueba de Centinela', origen: 'npx centinela', plataforma: `Node ${process.versions.node}` })
		: { motivo: 'falta CENTINELA_URL en el .env o no es válida' }
	if (fallo) {
		console.error(`No llegó: ${fallo.motivo}`)
		process.exitCode = 1
	} else console.log('Llegó. Ya aparece en la app.')
}

void main()
