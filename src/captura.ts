import { AsyncLocalStorage } from 'node:async_hooks'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { encolar, enviarAlCaer, obtenerDestino, type Reporte } from './envio'
import { limpiarMensaje, limpiarRuta } from './limpiar'
import { leerTraza } from './traza'

const LIMITE_MENSAJE = 2_000

export type Peticion = IncomingMessage & { originalUrl?: string; route?: { path?: unknown } }

type Actual = { peticion: Peticion; registrado: boolean }

const actual = new AsyncLocalStorage<Actual>()

export type Ajustes = {
	// Devuelve true para no reportar ese error
	omitir?: (reporte: Reporte) => boolean
}

let framework = ''
let omitir: Ajustes['omitir']

export const configurar = (nombre: string, ajustes: Ajustes = {}) => {
	framework = nombre
	omitir = ajustes.omitir
}

const reportar = (datos: Reporte) => {
	const reporte = { ...datos, plataforma: `${framework ? `${framework} · ` : ''}Node ${process.versions.node}` }
	if (!omitir?.(reporte)) encolar(reporte)
}

const esBaseDeDatos = (error: Error) => {
	const { code, sqlState, sqlMessage, severity } = error as Error & Record<string, unknown>
	return (
		/^(PrismaClient|DriverAdapterError|QueryFailedError|Sequelize|SqlError)/.test(error.name) ||
		sqlState !== undefined ||
		sqlMessage !== undefined ||
		severity !== undefined ||
		(typeof code === 'string' && code.startsWith('ER_'))
	)
}

const partir = (ruta: string) => ruta.split('/').filter(Boolean)

// La ruta tal como está definida, sin los valores
const origenDe = ({ method, route, originalUrl, url }: Peticion) => {
	const pedida = partir(limpiarRuta(originalUrl ?? url ?? ''))
	const definida = typeof route?.path === 'string' ? partir(route.path) : []
	// Express olvida el prefijo del router cuando hay un error: es lo que sobra al inicio de la ruta pedida
	return `${method} ${[...pedida.slice(0, Math.max(0, pedida.length - definida.length)), ...definida].join('/')}`
}

const deError = (error: Error): Reporte => {
	const baseDatos = esBaseDeDatos(error)
	const traza = leerTraza(error.stack)
	const codigo = (error as { code?: unknown }).code
	const { modelName } = (error as { meta?: { modelName?: unknown } }).meta ?? {}
	// El código de Prisma (P2002…) y el modelo dicen qué falló aunque el mensaje venga recortado
	const detalle = error.name.startsWith('PrismaClient') && typeof codigo === 'string' ? `${codigo}${typeof modelName === 'string' ? ` en ${modelName}` : ''}. ` : ''
	return {
		...traza[0],
		tipo: error.name || 'Error',
		mensaje: (detalle + limpiarMensaje(String(error.message ?? ''), baseDatos)).slice(0, LIMITE_MENSAJE) || 'Sin mensaje',
		traza,
		base_datos: baseDatos,
	}
}

const PARECE_BASE_DE_DATOS = /Prisma|SQL|Duplicate entry|ER_[A-Z]/

// `stack` es la traza que algunos pasan como segundo dato del registro; sin ella se usa la del propio registro
const deTexto = (texto: string, stack?: string): Reporte => {
	const traza = leerTraza(stack ?? new Error().stack)
	const baseDatos = PARECE_BASE_DE_DATOS.test(texto)
	// Registrar un error como texto puede pegar su traza: queda solo el mensaje
	const mensaje = limpiarMensaje(texto.split(/\n\s+at /)[0]!, baseDatos)
	return { ...traza[0], tipo: 'Error', mensaje: mensaje.trim().slice(0, LIMITE_MENSAJE) || 'Sin mensaje', traza, base_datos: baseDatos }
}

export type Opciones = { contexto?: string; stack?: string }

// Nada de lo que ocurra aquí debe afectar a la aplicación: todo fallo se descarta
export const capturar = (error: unknown, { contexto, stack }: Opciones = {}) => {
	try {
		if (!obtenerDestino()) return
		const peticion = actual.getStore()
		if (peticion) peticion.registrado = true
		const reporte = error instanceof Error || (error && typeof (error as Error).message === 'string') ? deError(error as Error) : deTexto(typeof error === 'string' ? error : 'Registro sin texto', stack)
		reportar({ ...reporte, contexto, origen: peticion ? origenDe(peticion.peticion) : contexto })
	} catch {
		// Sin registro: escribirlo podría volver a entrar aquí
	}
}

export const capturarCaida = (error: unknown) => {
	try {
		if (!obtenerDestino()) return
		const reporte = error instanceof Error ? deError(error) : deTexto(String(error), '')
		enviarAlCaer({ ...reporte, origen: 'El proceso se cayó', plataforma: `Node ${process.versions.node}` })
	} catch {
		// El proceso ya se está cayendo por el error original
	}
}

// Recuerda la petición en curso y reporta la respuesta 5xx de la que no quedó ningún registro. El 503 es mantenimiento
export const seguirPeticion = (peticion: Peticion, respuesta: ServerResponse, siguiente: () => void) => {
	const datos: Actual = { peticion, registrado: false }
	respuesta.once('finish', () => {
		const codigo = respuesta.statusCode
		if (codigo < 500 || codigo === 503) return
		// Nest responde primero y registra después
		setImmediate(() => {
			try {
				if (!datos.registrado && obtenerDestino()) reportar({ tipo: `HTTP ${codigo}`, mensaje: `Respuesta ${codigo} sin error registrado`, origen: origenDe(peticion) })
			} catch {
				// Igual que en capturar
			}
		})
	})
	actual.run(datos, siguiente)
}
