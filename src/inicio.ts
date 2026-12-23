import { capturarCaida } from './captura'

// Va antes que cualquier otro import: los source maps solo se leen de los archivos que se cargan después
process.setSourceMapsEnabled?.(true)

// Solo observa: el proceso se cae igual que sin Centinela. Incluye las promesas rechazadas sin manejar
process.on('uncaughtExceptionMonitor', (error) => capturarCaida(error))
