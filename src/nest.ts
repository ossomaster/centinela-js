import type { ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import { capturar, configurar, seguirPeticion, type Ajustes, type Peticion } from './captura'

type AppNest = { use: (...manejadores: any[]) => unknown }
type Registro = (this: { context?: string } | undefined, mensaje: unknown, ...resto: unknown[]) => unknown
type LoggerNest = { prototype: Record<string, Registro> } & Record<string, Registro>

const CONECTADO = Symbol.for('@ossomaster/centinela')

// Nest registra con su Logger las excepciones no controladas y los fallos de @Cron: basta con escuchar `error` y `fatal`
export const conectarNest = (app: AppNest, ajustes?: Ajustes) => {
	try {
		// Desde la aplicación y no desde este paquete, para dar con el mismo Logger que ella usa
		const requerir = createRequire(path.resolve(process.argv[1] ?? 'index.js'))
		const { Logger } = requerir('@nestjs/common') as { Logger: LoggerNest & { [CONECTADO]?: boolean } }
		const { version } = requerir('@nestjs/common/package.json') as { version: string }
		configurar(`NestJS ${version}`, ajustes)
		if (!Logger[CONECTADO]) {
			Logger[CONECTADO] = true
			for (const nivel of ['error', 'fatal']) {
				escuchar(Logger.prototype, nivel)
				escuchar(Logger, nivel)
			}
		}
		app.use((peticion: Peticion, respuesta: ServerResponse, siguiente: () => void) => seguirPeticion(peticion, respuesta, siguiente))
	} catch (error) {
		console.warn(`Centinela no pudo conectarse a Nest: ${String(error)}`)
	}
}

const escuchar = (objeto: Record<string, Registro>, nivel: string) => {
	const original = objeto[nivel]
	if (!original) return
	objeto[nivel] = function (mensaje, ...resto) {
		// logger.error(mensaje, traza?, contexto?)
		const textos = resto.filter((dato): dato is string => typeof dato === 'string')
		const stack = textos.find((texto) => /\n\s+at /.test(texto))
		const error = resto.find((dato) => dato instanceof Error)
		capturar(mensaje instanceof Error || !error ? mensaje : error, { stack, contexto: this?.context ?? textos.filter((texto) => texto !== stack).pop() })
		return original.call(this, mensaje, ...resto)
	}
}
