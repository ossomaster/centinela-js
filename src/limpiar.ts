// Quita de los mensajes los datos personales y los valores de las consultas

// Nombres que las bases de datos ponen entre comillas: ayudan a corregir y no son datos
const VALORES = /(\b(?:column|table|key|field|constraint|index|database|view|parameter) )?'([^']*)'/gi

const comunes = (texto: string) =>
	texto
		.replace(/(\w+:\/\/)[^\s/@]+@/g, '$1')
		.replace(/(\w+:\/\/[^\s?]+)\?[^\s'"`)]*/g, '$1')
		.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[correo]')
		.replace(/\d{8,}(?!\d| bytes)/g, '[número]')

const baseDeDatos = (texto: string) =>
	texto
		// Un valor puede traer comillas propias: se toma hasta el texto fijo que le sigue
		.replace(/(Duplicate entry ').*(' for key)/s, '$1?$2')
		.replace(/( value: ').*(' for column)/s, '$1?$2')
		.replace(/( near ').*(' at line)/s, '$1?$2')
		.replace(/\)=\(.*\)/s, ')=(?)')
		.replace(VALORES, (completo, nombre?: string) => (nombre ? completo : "'?'"))

// Prisma imprime la llamada completa, con los datos: solo quedan la operación y la explicación final
const prisma = (texto: string) => {
	const inicio = texto.search(/Invalid `[^`]+` invocation/)
	if (inicio < 0) return texto
	const operacion = /Invalid `([^`]+)`/.exec(texto.slice(inicio))![1]!.split('.').slice(-2).join('.')
	const explicacion = texto.trimEnd().split(/\n\s*\n/).pop()!.trim()
	// Si el último bloque es la propia llamada, no hay explicación que rescatar
	const util = /invocation|→|[{}]/.test(explicacion) ? '' : `. ${explicacion}`
	return `${texto.slice(0, inicio).trim()} Falló ${operacion}${util}`.trim()
}

export const limpiarMensaje = (texto: string, deBaseDeDatos: boolean) => {
	const limpio = prisma(texto)
	return comunes(deBaseDeDatos ? baseDeDatos(limpio) : limpio)
}

// Ruta sin parámetros ni números, para las que no tienen una definida. La versión de la API (v1) se conserva
export const limpiarRuta = (ruta: string) => comunes(ruta.split('?')[0]!.replace(/((?:^|\/)v\d{1,2}(?=\/|$))|\d+/g, (_, version?: string) => version ?? '#'))
