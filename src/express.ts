import type { ServerResponse } from 'node:http'
import { capturar, configurar, seguirPeticion, type Ajustes, type Peticion } from './captura'

type AppExpress = { use: (...manejadores: any[]) => unknown }

// Va antes de las rutas
export const conectarExpress = (app: AppExpress, ajustes?: Ajustes) => {
	configurar('Express', ajustes)
	app.use((peticion: Peticion, respuesta: ServerResponse, siguiente: () => void) => seguirPeticion(peticion, respuesta, siguiente))
}

// Va después de las rutas y antes del manejador de errores de la aplicación. Los errores 4xx no se reportan
export const manejarErrores = (error: unknown, _peticion: unknown, _respuesta: unknown, siguiente: (error: unknown) => void) => {
	const { status, statusCode } = (error ?? {}) as { status?: unknown; statusCode?: unknown }
	const codigo = Number(status ?? statusCode ?? 500)
	if (!(codigo >= 400 && codigo < 500)) capturar(error)
	siguiente(error)
}
