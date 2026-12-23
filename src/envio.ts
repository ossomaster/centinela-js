import { spawnSync } from 'node:child_process'
import type { LineaTraza } from './traza'

export type Reporte = {
	tipo: string
	mensaje: string
	archivo?: string | null
	linea?: number | null
	funcion?: string | null
	origen?: string | null
	contexto?: string | null
	plataforma?: string
	traza?: LineaTraza[]
	base_datos?: boolean
	veces?: number
}

const ESPERA_MS = 2_000
const PAUSA_MS = 60_000
const PRIMER_ENVIO_MS = 1_000
const ENTRE_ENVIOS_MS = 10_000
const MAXIMO_DISTINTOS = 20

type Destino = { url: string; clave: string }

let leida: { texto: string; destino: Destino | null } | undefined

// Se lee al usarla: ConfigModule y dotenv cargan el .env después de los imports.
// La clave va en una cabecera: fetch rechaza las direcciones con usuario y así no queda en los registros del servidor web
export const obtenerDestino = (): Destino | null => {
	const texto = process.env.CENTINELA_URL?.trim() ?? ''
	if (leida?.texto === texto) return leida.destino
	let destino: Destino | null = null
	try {
		const url = new URL(texto)
		const clave = decodeURIComponent(url.username)
		url.username = ''
		url.password = ''
		if (clave && /^https?:$/.test(url.protocol)) destino = { url: url.href, clave }
	} catch {
		// Sin dirección válida no se reporta nada
	}
	leida = { texto, destino }
	return destino
}

const cabeceras = (clave: string) => ({ 'content-type': 'application/json', accept: 'application/json', 'x-centinela-clave': clave })

// Devuelve null si se recibió o el motivo del fallo
export const enviarReporte = async ({ url, clave }: Destino, reporte: Reporte): Promise<{ estado: number; motivo: string } | null> => {
	try {
		const respuesta = await fetch(url, { method: 'POST', headers: cabeceras(clave), body: JSON.stringify(reporte), signal: AbortSignal.timeout(ESPERA_MS) })
		await respuesta.body?.cancel()
		return respuesta.ok ? null : { estado: respuesta.status, motivo: `El servidor respondió ${respuesta.status}` }
	} catch (error) {
		const { message, cause } = error as Error & { cause?: { message?: string; code?: string } }
		return { estado: 0, motivo: cause?.message || cause?.code || message }
	}
}

const pendientes = new Map<string, Reporte & { veces: number }>()
let temporizador: NodeJS.Timeout | undefined
let ultimoEnvio = 0
let pausadoHasta = 0

const enviarPendientes = async () => {
	temporizador = undefined
	ultimoEnvio = Date.now()
	const reportes = [...pendientes.values()]
	pendientes.clear()
	const destino = obtenerDestino()
	if (!destino) return
	for (const reporte of reportes) {
		if (Date.now() < pausadoHasta) return
		const fallo = await enviarReporte(destino, reporte)
		// Si Centinela no responde se deja de intentar un minuto. Uno rechazado por su contenido no impide los demás
		if (fallo && fallo.estado !== 422) pausadoHasta = Date.now() + PAUSA_MS
	}
}

// Las repeticiones se suman y salen juntas
export const encolar = (reporte: Reporte) => {
	const clave = JSON.stringify([reporte.tipo, reporte.mensaje, reporte.archivo, reporte.linea, reporte.contexto])
	const previo = pendientes.get(clave)
	if (previo) previo.veces++
	else if (pendientes.size < MAXIMO_DISTINTOS) pendientes.set(clave, { ...reporte, veces: 1 })
	temporizador ??= setTimeout(() => void enviarPendientes(), Math.max(PRIMER_ENVIO_MS, ultimoEnvio + ENTRE_ENVIOS_MS - Date.now()))
}

// Lo ejecuta otro proceso: el que se está cayendo ya no puede esperar una respuesta
const ENVIO_AL_CAER = `
let texto = ''
process.stdin.on('data', (parte) => (texto += parte)).on('end', async () => {
	const { url, headers, reportes } = JSON.parse(texto)
	const signal = AbortSignal.timeout(${ESPERA_MS})
	await Promise.allSettled(reportes.map((reporte) => fetch(url, { method: 'POST', headers, body: JSON.stringify(reporte), signal })))
	process.exit()
})`

export const enviarAlCaer = (reporte: Reporte) => {
	const destino = obtenerDestino()
	if (!destino || Date.now() < pausadoHasta) return
	const reportes = [reporte, ...pendientes.values()]
	pendientes.clear()
	// Sin NODE_OPTIONS, que podría volver a cargar este paquete o limitar la memoria
	const { NODE_OPTIONS: _, ...env } = process.env
	spawnSync(process.execPath, ['-e', ENVIO_AL_CAER], {
		input: JSON.stringify({ url: destino.url, headers: cabeceras(destino.clave), reportes }),
		stdio: ['pipe', 'ignore', 'ignore'],
		timeout: ESPERA_MS + 1_000,
		windowsHide: true,
		env,
	})
}
