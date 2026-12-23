# Centinela para Node

Reporta a Centinela los errores de un backend NestJS o Express. Requiere Node 18 o superior, sirve para proyectos ESM y CommonJS y no tiene dependencias.

## Instalar

```bash
npm install @ossomaster/centinela
```

Agrega al `.env` la línea que da la app al crear el proyecto. Sin ella, el paquete no hace nada:

```
CENTINELA_URL=https://CLAVE@servidor/api/centinela/reportes
```

Comprueba que llega:

```bash
npx centinela
```

## NestJS

```ts
import '@ossomaster/centinela/inicio' // siempre la primera línea de main.ts
import { conectarNest } from '@ossomaster/centinela'

const app = await NestFactory.create(AppModule)
conectarNest(app)
```

Reporta lo que Nest escribe con `Logger.error` y `Logger.fatal`: excepciones no controladas, fallos de `@Cron` y tus propios registros.

## Express

```ts
import '@ossomaster/centinela/inicio'
import { conectarExpress, manejarErrores } from '@ossomaster/centinela'

conectarExpress(app) // antes de las rutas
// rutas
app.use(manejarErrores) // después de las rutas y antes de tu manejador de errores
```

## Archivo y línea de TypeScript

`inicio` activa los source maps y reporta las caídas del proceso. El proyecto debe compilar con `sourceMap: true` y publicar los `.map` junto al código.

En un proyecto ESM (`"type": "module"`) los archivos se cargan antes de ejecutar el primer import. Ahí se quita esa línea de `main.ts` y se carga al arrancar:

```bash
node --import @ossomaster/centinela/inicio dist/main.js
```

## Otros errores

```ts
import { capturar } from '@ossomaster/centinela'

capturar(error, { contexto: 'Importación' })
```

Para no reportar algo: `conectarNest(app, { omitir: (reporte) => reporte.contexto === 'Pruebas' })`.

También se reportan las respuestas 5xx sin ningún registro, salvo el 503. De ellas solo se sabe la ruta.

## Qué envía

Tipo y mensaje, archivo, línea y función, la ruta tal como está definida, las versiones y las líneas de la traza que son del proyecto.

Nunca envía el cuerpo, las cabeceras ni los parámetros. En los mensajes se tapan los correos, los números de 8 o más cifras, los valores de las consultas y los datos que Prisma imprime.

Las repeticiones se suman y salen juntas. Cada envío espera 2 segundos como máximo y, si Centinela no responde, no vuelve a intentarlo durante un minuto.
