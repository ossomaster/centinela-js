import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export type LineaTraza = { archivo: string; linea: number | null; funcion: string | null }

const MAXIMO = 15

const buscarRaiz = () => {
	let carpeta = path.dirname(path.resolve(process.argv[1] ?? '.'))
	while (!existsSync(path.join(carpeta, 'package.json'))) {
		const superior = path.dirname(carpeta)
		if (superior === carpeta) return process.cwd()
		carpeta = superior
	}
	return carpeta
}

let raiz: string | undefined

// Solo las líneas del código propio, con la ruta relativa al proyecto
export const leerTraza = (stack: string | undefined): LineaTraza[] => {
	raiz ??= buscarRaiz()
	const lineas: LineaTraza[] = []
	for (const texto of stack?.split('\n') ?? []) {
		const partes = /^\s*at (?:(.+?) \()?(.+?):(\d+):\d+\)?$/.exec(texto)
		if (!partes) continue
		const [, funcion, donde, linea] = partes
		const origen = donde!.replace(/^async /, '')
		const absoluto = origen.startsWith('file://') ? fileURLToPath(origen) : origen
		if (!path.isAbsolute(absoluto)) continue
		const archivo = path.relative(raiz, absoluto).replace(/\\/g, '/')
		if (archivo.startsWith('..') || path.isAbsolute(archivo) || archivo.split('/').includes('node_modules')) continue
		lineas.push({ archivo, linea: Number(linea), funcion: nombre(funcion) })
		if (lineas.length === MAXIMO) break
	}
	return lineas
}

const nombre = (funcion: string | undefined) => {
	const limpio = funcion?.replace(/^(async|new) /, '').replace(/ \[as .+\]$/, '')
	return !limpio || limpio.includes('<anonymous>') ? null : limpio
}
