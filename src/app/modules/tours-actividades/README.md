# Tours y Actividades V1.0

## Objetivo y alcance

Este módulo administra servicios y horarios de actividades, genera y gestiona sesiones, registra y administra reservas de huéspedes, muestra la agenda operativa y ofrece consultas administrativas con detalle e historial. Las rutas usan los `AuthGuard` existentes del proyecto. La interfaz obtiene la fecha operativa mediante `OperationalDateService`.

## Organización y rutas

| Ubicación | Responsabilidad |
| --- | --- |
| `tours-actividades.component.*` | Agenda operativa de tres paneles: hospedajes, sesiones y reservas. |
| `pages/configuracion-servicios/` | Catálogo de servicios. |
| `pages/configuracion-horarios/` | Horarios recurrentes. |
| `pages/consulta-reservas/` | Filtros, indicadores y tabla administrativa. |
| `dialogs/` | Formularios de servicio, horario, sesión y reserva; detalle e historial reutilizable. |
| `services/actividad-*.service.ts` | Acceso HTTP por responsabilidad. |
| `models/actividad-*.models.ts` | Contratos separados de servicios, horarios, sesiones, reservas, consultas y agenda. |

| Ruta | Pantalla |
| --- | --- |
| `/tours-actividades/operacion` | Agenda operativa |
| `/tours-actividades/configuracion/servicios` | Servicios |
| `/tours-actividades/configuracion/horarios` | Horarios |
| `/tours-actividades/consultas/reservas` | Consulta de reservas |

## Arquitectura y flujo operativo

Los seis servicios HTTP definitivos son `ActividadServicioService`, `ActividadHorarioService`, `ActividadSesionService`, `ActividadReservaService`, `ActividadReservaConsultaService` y `ActividadAgendaService`. `ActividadAgendaService` consulta `CONACT_AGENDA` mediante la API y es la fuente consolidada para sesiones, hospedajes, reservas e indicadores de la pantalla operativa. `ActividadReservaConsultaService` consulta `CONACT_RESERVAS` para la pantalla administrativa, detalle e historial. Los otros servicios se encargan de cada operación de catálogo o escritura. No existe un segundo servicio de simulación ni un adaptador directo a Room Rack o In House Guests dentro del módulo.

Los modelos de agenda, reserva individual y consulta enriquecida se mantienen separados porque sus DTO no tienen la misma nulabilidad ni los mismos campos. `idDesglose` es `string` y conserva ceros iniciales. La identidad de un hospedaje es `codReserva` junto con `idDesglose`; una sesión se identifica por `idSesion` y una reserva de actividad por `idReserva`.

### Generación y administración de sesiones

La configuración de servicios y horarios se lee de sus catálogos. Desde la agenda se solicita la generación de sesiones para la fecha seleccionada mediante `ActividadSesionService.generar`. También se puede consultar una sesión, modificar su capacidad y observaciones, cambiar su estado o cancelarla según las validaciones visuales y las reglas definitivas del servidor. Una escritura confirmada provoca una nueva consulta completa de `CONACT_AGENDA`.

### Registro y administración de reservas

Un hospedaje elegible puede arrastrarse a una sesión o seleccionarse mediante **Agregar reserva**. El formulario valida participantes, disponibilidad y duplicidad visual antes de llamar a `ActividadReservaService.crear`. Una reserva confirmada puede consultarse individualmente antes de modificar participantes y observaciones. Para reprogramar, se arrastra la reserva a otra sesión compatible o se elige el destino en el selector; ambos caminos comparten una confirmación y llaman a `reprogramar`. La interfaz limita los destinos a otra sesión del mismo servicio y fecha consultada, con cupos suficientes y sin una reserva confirmada duplicada para ese hospedaje. La cancelación solicita un motivo y llama a `cancelar`.

El flujo de escritura es **validación y confirmación visual → respuesta HTTP → recarga completa de `CONACT_AGENDA`**. No se modifican localmente los cupos, indicadores, estados ni colecciones para simular un resultado. SQL Server conserva la autoridad sobre elegibilidad y reglas de negocio. Un control central impide escrituras simultáneas y dobles envíos, bloquea cambios de fecha durante operaciones y descarta respuestas obsoletas. Si el resultado de una escritura es incierto, se exige actualizar el contexto antes de reintentar. Si la escritura tuvo éxito y falla la recarga, la interfaz distingue ambos resultados y bloquea nuevas escrituras hasta recuperar la agenda. La selección de sesión se conserva cuando sigue siendo válida; tras reprogramar se intenta seleccionar el destino.

### Consulta administrativa e historial

La pantalla de consultas permite filtrar por rango de fechas, servicio, estado, búsqueda general y campos avanzados. Los filtros editados se mantienen separados de los aplicados. Los indicadores se calculan sobre toda la colección devuelta; la tabla ofrece ordenamiento y paginación **local** de 20, 50 o 100 filas. El detalle se solicita al abrir el panel y muestra actividad, hospedaje, observaciones, auditoría y alertas de conciliación. El historial se solicita al abrir su componente reutilizable desde la consulta o la agenda; muestra creación, modificación, reprogramación y cancelación, sin fabricar eventos si no existen. La consulta administrativa no realiza escrituras.

## Inventario de endpoints Angular

Todas las rutas siguientes tienen el prefijo de `environment.apiUrl` (habitualmente `/api`). La tabla se basa en los métodos de los seis servicios Angular.

| Método | Ruta relativa | Servicio | Finalidad | Tipo |
| --- | --- | --- | --- | --- |
| GET | `/actividades/servicios` | `ActividadServicioService` | Listar servicios | Lectura |
| GET | `/actividades/servicios/{id}` | `ActividadServicioService` | Consultar servicio | Lectura |
| POST | `/actividades/servicios` | `ActividadServicioService` | Crear servicio | Escritura |
| PUT | `/actividades/servicios/{id}` | `ActividadServicioService` | Modificar servicio | Escritura |
| PATCH | `/actividades/servicios/{id}/estado` | `ActividadServicioService` | Cambiar estado | Escritura |
| GET | `/actividades/horarios` | `ActividadHorarioService` | Listar horarios | Lectura |
| GET | `/actividades/horarios/{id}` | `ActividadHorarioService` | Consultar horario | Lectura |
| POST | `/actividades/horarios` | `ActividadHorarioService` | Crear horario | Escritura |
| PUT | `/actividades/horarios/{id}` | `ActividadHorarioService` | Modificar horario | Escritura |
| PATCH | `/actividades/horarios/{id}/estado` | `ActividadHorarioService` | Cambiar estado | Escritura |
| GET | `/actividades/sesiones` | `ActividadSesionService` | Listar sesiones | Lectura |
| GET | `/actividades/sesiones/{id}` | `ActividadSesionService` | Consultar sesión | Lectura |
| POST | `/actividades/sesiones/generar` | `ActividadSesionService` | Generar sesiones | Escritura |
| PUT | `/actividades/sesiones/{id}` | `ActividadSesionService` | Modificar sesión | Escritura |
| PATCH | `/actividades/sesiones/{id}/estado` | `ActividadSesionService` | Cambiar estado | Escritura |
| PATCH | `/actividades/sesiones/{id}/cancelar` | `ActividadSesionService` | Cancelar sesión | Escritura |
| GET | `/actividades/reservas/{id}` | `ActividadReservaService` | Consultar reserva individual | Lectura |
| GET | `/actividades/sesiones/{idSesion}/reservas` | `ActividadReservaService` | Listar reservas de sesión | Lectura |
| POST | `/actividades/reservas` | `ActividadReservaService` | Registrar reserva | Escritura |
| PUT | `/actividades/reservas/{id}` | `ActividadReservaService` | Modificar reserva | Escritura |
| PATCH | `/actividades/reservas/{id}/reprogramar` | `ActividadReservaService` | Reprogramar reserva | Escritura |
| PATCH | `/actividades/reservas/{id}/cancelar` | `ActividadReservaService` | Cancelar reserva | Escritura |
| GET | `/actividades/reservas` | `ActividadReservaConsultaService` | Consulta enriquecida con filtros | Lectura |
| GET | `/actividades/reservas/{id}/detalle` | `ActividadReservaConsultaService` | Detalle enriquecido | Lectura |
| GET | `/actividades/reservas/hospedaje/{codReserva}` | `ActividadReservaConsultaService` | Consulta por hospedaje, disponible para integración futura | Lectura |
| GET | `/actividades/sesiones/{idSesion}/reservas/detalle` | `ActividadReservaConsultaService` | Consulta enriquecida por sesión, disponible para integración futura | Lectura |
| GET | `/actividades/reservas/{id}/historial` | `ActividadReservaConsultaService` | Historial de movimientos | Lectura |
| GET | `/actividades/agenda` | `ActividadAgendaService` | Agenda consolidada | Lectura |

## Persistencia SQL asociada

La implementación backend consultada vincula los repositorios con `dbo.PROACT_SERVICIOS`, `dbo.PROACT_HORARIOS`, `dbo.PROACT_SESIONES`, `dbo.PROACT_RESERVAS`, `dbo.CONACT_AGENDA` y `dbo.CONACT_RESERVAS`. Los scripts SQL del proyecto definen `dbo.ACT01Servicios`, `dbo.ACT02Horarios`, `dbo.ACT03Sesiones`, `dbo.ACT04Reservas` y `dbo.ACT05HistorialReservas`. Este frontend no accede directamente a tablas ni procedimientos; utiliza la API.

## Limitaciones y verificaciones

- Los identificadores SQL `BIGINT` se representan como `number` en JavaScript. Los filtros numéricos rechazan valores superiores a `Number.MAX_SAFE_INTEGER`; no se ha cambiado el contrato global.
- La paginación administrativa ocurre en el navegador. El endpoint devuelve la colección completa y no proporciona paginación de servidor; cambiar de página no reduce el volumen transferido.
- La reprogramación visual solo propone sesiones de la fecha consultada. No hay selector de otras fechas.
- El historial no garantiza snapshots inmutables de todos los campos. Algunas referencias de servicio u horario pueden reflejar entidades relacionadas actuales; el historial tampoco conserva necesariamente versiones anteriores de observaciones.
- Varias escrituras devuelven `unknown` en los servicios Angular. La interfaz distingue rechazos explícitos y resultados inciertos, pero el contrato de respuesta requiere validación integral con una API en ejecución.
- Las pruebas aisladas y la compilación frontend verifican el comportamiento en este repositorio. No se ha ejecutado una verificación integral contra una API y base de datos en funcionamiento.
- La antigua simulación utilizaba la clave de navegador `pmsnext.tours-actividades.demo.v1`. El módulo actual no la lee ni escribe y no borra datos históricos del navegador automáticamente.
- La compilación global de pruebas presenta errores ajenos a este módulo en `document-print.service.spec.ts`, `Reservas/consulta-reservas.component.spec.ts` y `reserva-hospedaje-detalle.mapper.spec.ts`. Las pruebas aisladas de Tours y Actividades se ejecutan por separado.

Fuera de V1.0 quedan tarifas de actividades, facturación, cargos a habitaciones, asignación de guías, suplidores, recursos operativos, clientes externos, reprogramación visual entre fechas, exportaciones Excel, reportes PDF, manifiestos de participantes, integración con Guest Portal, notificaciones y dashboards gerenciales.
