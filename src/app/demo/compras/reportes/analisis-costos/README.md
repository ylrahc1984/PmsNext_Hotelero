# Análisis de Costos de Adquisición

## Reglas funcionales para las próximas fases

- El precio principal es el precio unitario neto de adquisición antes de impuestos.
- Los precios históricos no representan cotizaciones vigentes.
- Las monedas y unidades diferentes no deben mezclarse en los indicadores.
- Las variaciones extraordinarias son advertencias para revisión, no errores confirmados.
- Una tendencia `SIN_COMPARACION` no equivale a una tendencia `ESTABLE`.
- La consulta de historial se realizará bajo demanda, no al construir el componente ni por cada producto mostrado.
- Al seleccionar un proveedor, las variaciones corresponden exclusivamente a las compras realizadas a ese proveedor.
- Los registros no comparables deben conservarse en el historial.
- La última compra del análisis corresponde a la última adquisición comparable, no necesariamente al último documento registrado.

## Identidad y contratos

- La consulta general devuelve una fila por `codProducto + moneda + unidadMedida`; no deduplicar por producto.
- La futura selección y la consulta de historial deben conservar esa identidad compuesta y enviar `moneda` y `unidadMedida` cuando estén disponibles, además del código de producto en la ruta.
- Los códigos y documentos son cadenas para conservar ceros iniciales. Los importes y fechas pueden ser `null` y no deben reemplazarse por cero ni recalcularse en el frontend.
- Las fechas de entrada de los filtros usan `dd/MM/yyyy`; las fechas recibidas del backend se conservan tal como se serializan (ISO 8601).
- Los importes son números JSON; JavaScript puede perder precisión en decimales de gran magnitud.
- La consulta se ejecuta únicamente por acción explícita. Los modos de tabla son locales y no realizan solicitudes HTTP.
- El panel lateral utiliza exclusivamente el registro seleccionado de la consulta principal. No consulta historial, proveedores ni análisis adicionales.
- Evolución e Historial usan una consulta compartida bajo demanda; Cambiar perspectiva reutiliza los datos ya disponibles.
- Los contenidos de ayuda están centralizados en `analisis-costos-ayuda.ts` y no realizan consultas HTTP.
