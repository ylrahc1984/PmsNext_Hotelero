# Propuesta de persistencia para Control de Asistencia

**Destinatarios:** desarrollo de base de datos, API y RRHH.  
**Estado:** propuesta de contrato; este repositorio contiene el frontend y no define el motor ni el esquema actual de empleados.  
**Objetivo:** conservar la evidencia del reloj, los ajustes humanos, la interpretación de cada jornada y futuros conceptos como vacaciones, feriados, incapacidades y descansos.

## 1. Principios que no deben perderse

1. Una autenticación facial **no declara** si fue ingreso, salida o descanso. La asignación de sentido es una interpretación o decisión humana.
2. El CSV original y cada una de sus filas son evidencia inmutable. Excluir una marca significa no usarla en el cálculo; nunca borrarla de la auditoría.
3. `fecha_laboral` no siempre coincide con la fecha calendario de cada marca. Un turno nocturno puede comenzar un día y terminar el siguiente.
4. `segundos_transcurridos` (primera a última marca) y `segundos_trabajados` son magnitudes diferentes. En horario partido se resta el intervalo no trabajado.
5. Un día sin marcas es **sin datos**, no automáticamente ausencia. Debe poder crearse una jornada por una anotación de RRHH, incluso sin CSV.
6. Tiempo trabajado, tiempo reconocido por vacaciones/feriado y tiempo pagable deben permanecer separados. La equivalencia monetaria u horaria corresponde a reglas de nómina y contrato todavía no definidas.
7. Toda decisión se vincula a la versión exacta de las marcas y reglas que revisó el usuario. Si cambia una marca, una aprobación que dependía de ella queda invalidada y la jornada vuelve a revisión.

## 2. Modelo relacional propuesto

Los nombres son sugeridos. `unidad` corresponde al contexto `MA04_Unidad`; su tipo y longitud deben coincidir con el esquema existente. La identidad de asistencia debe poder existir antes de vincularse al maestro de RRHH, porque un CSV puede contener códigos aún no identificados. El código del reloj se conserva por separado.

### 2.1 `asis_importacion`

Una fila por archivo recibido, incluso si algunas filas son inválidas o ignoradas.

| Campo | Tipo lógico | Uso |
| --- | --- | --- |
| `importacion_id` | UUID o BIGINT PK | Identidad estable del lote. |
| `unidad` | FK/código de empresa | Aislamiento por hotel/empresa. |
| `nombre_archivo` | texto | Nombre informativo, nunca clave única. |
| `sha256_archivo` | binario(32) o hex(64) | Detección de importación idéntica. |
| `tamano_bytes`, `filas_totales` | entero | Controles de integridad. |
| `formato_origen`, `version_parser`, `version_reglas` | texto/código | Reproducibilidad. |
| `zona_horaria_dispositivo` | texto, nullable | Zona conocida del dispositivo o unidad. No inventar UTC si se desconoce. |
| `estado` | catálogo | `RECIBIDA`, `PROCESADA`, `CON_ERRORES`, `ANULADA`. |
| `creada_utc`, `creada_por` | instante UTC, usuario | Trazabilidad. |

Guardar el archivo binario en almacenamiento de objetos con referencia y hash, o definir una política explícita de retención. El nombre del archivo no identifica por sí solo una carga. Una reimportación idéntica debe ser idempotente o solicitar reemplazo explícito; jamás duplicar jornadas silenciosamente.

### 2.2 `asis_importacion_fila`

Una fila por registro físico del CSV, incluidos eventos ignorados, fechas inválidas y duplicados exactos.

| Campo | Tipo lógico | Uso |
| --- | --- | --- |
| `fila_id` | PK | Identidad interna. |
| `importacion_id`, `numero_fila` | FK, entero | `UNIQUE(importacion_id, numero_fila)`. |
| `fecha_hora_texto`, `usuario_texto`, `grupo_texto`, `evento_texto`, `dispositivo_texto`, `puerta_texto` | texto | Valores originales sin corrección. |
| `estado_parseo` | catálogo | `ACEPTADA`, `IGNORADA`, `INVALIDA`, `DUPLICADA`. |
| `codigo_error`, `mensaje_error` | texto, nullable | Diagnóstico del archivo. |
| `hash_fila` | binario/texto | Apoyo a conciliación de cargas. |

Esta tabla evita que la auditoría dependa de que el archivo siga disponible y permite explicar por qué una fila no produjo una marca.

### 2.3 `asis_sujeto` y `asis_empleado_reloj`

`asis_sujeto` representa de forma estable a la persona observada en asistencia dentro de una unidad. Tiene `sujeto_id` PK, `unidad`, `empleado_id` FK **nullable** al maestro de RRHH, `estado_identificacion` y fechas de vigencia. Así pueden almacenarse y revisarse jornadas aun cuando el código del reloj no esté mapeado. Una conciliación posterior enlaza el sujeto al empleado sin cambiar las filas originales.

`asis_empleado_reloj` mapea el código del dispositivo a ese sujeto; es necesario si el código se reutiliza o el nombre del CSV cambia.

| Campo | Tipo lógico | Uso |
| --- | --- | --- |
| `unidad`, `codigo_reloj` | clave de origen | El código debe conservar ceros iniciales. |
| `sujeto_id` | FK `asis_sujeto` | Identidad operativa de asistencia. |
| `vigente_desde`, `vigente_hasta` | fecha | Mapeo histórico sin sobrescribir el pasado. |
| `estado_revision`, `revisado_por`, `revisado_utc` | datos de control | Códigos aún no identificados. |

Impedir rangos de vigencia superpuestos para el mismo `(unidad, codigo_reloj)` que apunten a sujetos distintos. No tomar el último nombre o departamento visto en el CSV como identidad definitiva. Mantener esos valores como instantánea de origen en la marca.

### 2.4 `asis_jornada`

Registro central por **unidad + sujeto + fecha laboral**. Se crea al recibir marcas o cuando RRHH clasifica un día vacío. El calendario puede proyectar días sin registro; no es necesario precargar todos los días de todos los empleados.

| Campo | Tipo lógico | Uso |
| --- | --- | --- |
| `jornada_id` | PK | Identidad. |
| `unidad`, `sujeto_id`, `fecha_laboral` | FK, fecha | `UNIQUE(unidad, sujeto_id, fecha_laboral)`. |
| `codigo_reloj_snapshot`, `nombre_snapshot`, `departamento_id_snapshot` | texto/FK nullable | Evidencia y agrupación histórica. |
| `estado_analisis` | catálogo | `SIN_MARCAS`, `INCOMPLETA`, `POR_REVISAR`, `INTERPRETABLE`. |
| `estado_revision` | catálogo | `PENDIENTE`, `CONFIRMADA`, `REABIERTA`, `CERRADA`. Independiente del análisis. |
| `segundos_transcurridos` | entero nullable | Primera a última marca; nunca asumir que es tiempo trabajado. |
| `segundos_trabajados_computados` | entero nullable | Solo tramos aceptados; `NULL` significa que no hay cálculo computable. |
| `segundos_reconocidos_no_trabajados` | entero nullable | Vacaciones, feriados u otros conceptos, sujeto a política. |
| `version_reglas`, `hash_base_calculo` | texto/hash | Qué algoritmo y marcas sustentaron el resultado. |
| `revision` | rowversion/entero | Control de concurrencia optimista. |
| `actualizada_utc`, `actualizada_por` | instante, usuario | Trazabilidad operativa. |

El total semanal, quincenal o mensual es una consulta `SUM(segundos_trabajados_computados)` de las jornadas aplicables. No guardar tres totales redundantes. `NULL` debe excluirse del total y contarse como pendiente; cero representa un valor explícito y distinto.

### 2.5 `asis_marcacion`

Una fila por marca aceptada del dispositivo o creada manualmente. Se conserva tanto el dato original como el estado aplicado.

| Campo | Tipo lógico | Uso |
| --- | --- | --- |
| `marcacion_id` | PK | Identidad que no cambia al editar la hora. |
| `unidad`, `sujeto_id`, `jornada_id` | FK | Propietario y fecha laboral atribuida. |
| `origen` | catálogo | `DISPOSITIVO` o `MANUAL`. |
| `fila_id` | FK nullable | Obligatoria para dispositivo; nula para manual. `UNIQUE(fila_id)` cuando exista. |
| `fecha_hora_original_local` | datetime sin conversión, nullable | Inmutable para dispositivo; nula para manual. |
| `fecha_hora_aplicada_local` | datetime | Hora utilizada actualmente. |
| `zona_horaria_id`, `utc_resuelto` | texto/instante nullable | UTC solo cuando se conozca la zona u offset real. |
| `activa` | booleano | Exclusión reversible; no implica borrado. |
| `sentido_declarado` | catálogo nullable | `INGRESO`, `SALIDA`, `DESCONOCIDO`; el CSV facial inicia como desconocido. |
| `codigo_reloj_snapshot`, `nombre_snapshot`, `grupo_snapshot`, `dispositivo_snapshot`, `evento_snapshot` | texto | Contexto original. |
| `creada_utc`, `creada_por`, `motivo` | datos de control | Especialmente obligatorios para marcas manuales. |
| `revision` | rowversion/entero | Edición concurrente. |

Restricciones: una marca de dispositivo requiere `fila_id` y hora original; una manual requiere usuario, motivo y hora aplicada. Una marca excluida mantiene su hora original y su historial. La reasignación de `jornada_id` para turnos nocturnos debe ser una operación auditada.

### 2.6 `asis_tramo`

Intervalo trabajado que sustenta las horas computadas. Permite uno o varios tramos por jornada.

| Campo | Tipo lógico | Uso |
| --- | --- | --- |
| `tramo_id`, `jornada_id`, `orden` | PK/FK/entero | `UNIQUE(jornada_id, orden)`. |
| `marcacion_inicio_id`, `marcacion_fin_id` | FK nullable | Evidencia de entrada y salida. |
| `inicio_local`, `fin_local` | datetime | `fin > inicio`; pueden estar en fechas calendario distintas. |
| `segundos_trabajados` | entero | Diferencia exacta, sin redondear por tramo. |
| `tipo_interpretacion` | catálogo | `DOS_MARCAS`, `PARTIDO`, `NOCTURNO`, `MANUAL`, futuro. |
| `estado` | catálogo | `PROPUESTO`, `CONFIRMADO`, `INVALIDADO`. |
| `confirmado_por`, `confirmado_utc`, `hash_base_calculo` | control | Vincula la decisión a las marcas revisadas. |

Una jornada continua tiene un tramo; el horario partido de Jessica tiene dos. Su total es la suma de esos tramos, no el intervalo entre primera y última marca. El backend debe impedir tramos confirmados superpuestos para la misma jornada.

### 2.7 `asis_incidencia`

Proyección de las alertas detectadas y su resolución. Los códigos actuales incluyen marca única, cantidad impar, posible duplicado, intervalo corto/largo, posible turno nocturno, conflicto de identidad/departamento y departamento faltante.

| Campo | Tipo lógico | Uso |
| --- | --- | --- |
| `incidencia_id`, `jornada_id`, `codigo` | PK/FK/catálogo | Tipo de alerta. |
| `severidad`, `mensaje`, `marcas_relacionadas` | código/texto/referencia | Evidencia. Si son varias marcas, usar tabla puente en vez de texto como relación principal. |
| `estado` | catálogo | `ABIERTA`, `RESUELTA`, `DESCARTADA`. |
| `resolucion_id` | FK nullable | Decisión que la resolvió. |
| `version_reglas`, `hash_base_calculo` | texto/hash | Evita confundir alertas de distintas corridas. |

Las incidencias pueden recalcularse. Su historial de resolución se conserva en decisiones/auditoría aunque desaparezcan de la proyección actual.

### 2.8 `asis_decision`

Registro explícito de aprobaciones y revocaciones de RRHH, separado del estado calculado.

| Campo | Tipo lógico | Uso |
| --- | --- | --- |
| `decision_id`, `jornada_id` | PK/FK | Jornada afectada. |
| `tipo` | catálogo | `CONFIRMAR_PARTIDO`, `VALIDAR_JORNADA_EXTENSA`, `CONFIRMAR_TURNO_NOCTURNO`, `REABRIR`, futuro. |
| `estado` | catálogo | `VIGENTE`, `REVOCADA`, `INVALIDADA_POR_CAMBIO`. |
| `hash_base_calculo`, `version_reglas` | hash/texto | Evidencia exacta aprobada. |
| `motivo`, `decidida_por`, `decidida_utc` | texto/usuario/instante | Justificación y autor. |

Al corregir, excluir o agregar una marca, las decisiones vigentes basadas en un hash anterior se invalidan en la misma transacción. No trasladar una confirmación antigua por coincidencia de duración.

### 2.9 `asis_concepto_catalogo` y `asis_jornada_concepto`

Permiten clasificar días sin marcas y situaciones que coexisten con trabajo efectivo.

| Tabla/campo | Uso |
| --- | --- |
| `asis_concepto_catalogo.codigo` | `VACACIONES`, `FERIADO`, `INCAPACIDAD`, `DESCANSO`, `PERMISO`, `AUSENCIA`, etc. Catálogo extensible; no crear una columna booleana por concepto. |
| `categoria`, `requiere_aprobacion`, `permite_trabajo_simultaneo`, `vigencia` | Metadatos del concepto; las reglas finales pueden vivir en un servicio de políticas. |
| `asis_jornada_concepto`: `jornada_id`, `codigo`, `fraccion_dia` o `inicio/fin`, `segundos_reconocidos`, `estado`, `referencia_solicitud`, `aprobado_por/utc`, `motivo` | Asignación concreta. Una vacaciones de medio día no exige inventar marcaciones. |

No asumir que vacaciones o feriados equivalen a ocho horas: los segundos reconocidos requieren horario contratado y política. Un feriado puede coincidir con trabajo; ambas dimensiones se registran sin mezclarlas. Para feriados generales conviene además un `calendario_feriados` por país/región/unidad y vigencia; la jornada individual refleja la aplicación o excepción correspondiente.

### 2.10 `asis_auditoria`

Bitácora **append-only** de cada comando que cambia datos: importación, corrección de hora, exclusión/restauración, marca manual, asignación de concepto, validación y revocación.

Campos mínimos: `evento_id`, `unidad`, `entidad`, `entidad_id`, `accion`, `antes_json`, `despues_json`, `motivo`, `usuario_id`, `ocurrido_utc`, `request_id`, `revision_anterior`, `revision_nueva`. JSON sirve para evidencia de cambios, no como sustituto de las columnas relacionales consultables. Restringir UPDATE/DELETE a la bitácora mediante permisos y definir retención legal con RRHH.

### 2.11 `asis_corte` y `asis_corte_jornada` (cuando se integre con nómina)

Un corte es una **instantánea inmutable** de un período aprobado, no otra forma de calcular semanas o meses. `asis_corte` guarda unidad, fecha inicial/final, tipo de período, estado, versión de reglas, usuario y fecha de cierre. `asis_corte_jornada` guarda `corte_id`, `jornada_id`, revisión de jornada, segundos trabajados y reconocidos al cierre. La clave `(corte_id, jornada_id)` es única. Un ajuste posterior exige reapertura o un corte rectificativo; no altera silenciosamente un Excel o una nómina ya cerrados.

## 3. Reglas transaccionales e índices

- Cada comando de ajuste verifica `unidad`, permisos del usuario y `revision` esperada; actualiza marca/decisión, recalcula jornada/tramos/incidencias, incrementa revisión y escribe auditoría en **una transacción**. Si la revisión cambió, responder conflicto para que el usuario recargue.
- Claves e índices mínimos: jornada `(unidad, sujeto_id, fecha_laboral)` única; consulta calendario `(unidad, fecha_laboral, departamento_id_snapshot)`; marcas `(jornada_id, activa, fecha_hora_aplicada_local)`; fila `(importacion_id, numero_fila)` única; auditoría `(entidad, entidad_id, ocurrido_utc DESC)`.
- Todas las FK entre tablas operativas deben validar también el ámbito de `unidad` o garantizarlo en el servicio. Ninguna consulta debe poder mezclar hoteles por recibir un ID ajeno.
- `segundos_trabajados_computados` debe reconciliar con `SUM(asis_tramo.segundos_trabajados)` de tramos vigentes. Puede guardarse como proyección materializada para rendimiento, pero el recálculo central es la fuente de verdad. Nunca sumar tiempos redondeados a minutos.
- Si una jornada se cierra para nómina, registrar versión/corte y exigir reapertura autorizada antes de modificarla. La exportación de RRHH debe indicar si representa un borrador o un corte cerrado.
- Mantener instantáneas de nombre/departamento para auditar el CSV, pero consultar el maestro de empleados cuando el sujeto esté vinculado para identidad y vigencia laboral. No generar automáticamente una ausencia fuera del período de contratación.
- Si dos códigos del reloj se descubren como la misma persona, fusionar sujetos mediante un proceso auditado que resuelva el posible choque de jornadas `(unidad, sujeto, fecha)`; no cambiar `sujeto_id` masivamente sin conciliación.

### Tipos físicos orientativos

| Dato | SQL Server | PostgreSQL/equivalente | Motivo |
| --- | --- | --- | --- |
| Fecha laboral | `date` | `date` | Calendario civil, sin hora. |
| Hora local del dispositivo | `datetime2(0)` | `timestamp(0) without time zone` | Preservar exactamente los segundos del CSV. |
| Instante de auditoría | `datetimeoffset(3)` en UTC | `timestamptz` | Orden global de eventos. |
| Duración | `int` segundos, nullable | `integer` segundos, nullable | Sumar sin redondeos; `NULL` distinto de cero. |
| Concurrencia | `rowversion` | contador de revisión | Evitar pérdida de cambios. |
| Identificador | `bigint` o `uniqueidentifier` | `bigint` o UUID | Elegir según convenciones actuales, de forma consistente. |

La zona horaria **no está presente en cada fila del CSV actual**. Guardar la hora local tal como llegó y el identificador de zona de la unidad/dispositivo cuando se conozca. Si el backend no puede resolver un instante UTC con certeza, dejarlo nulo en vez de convertirlo usando la zona del servidor.

## 4. Contrato de API sugerido

El servidor debe ser dueño del parser validado, las reglas de cálculo y la persistencia. El frontend enviará **comandos**, no totales calculados como verdad definitiva.

| Operación | Resultado esperado |
| --- | --- |
| `POST /asistencia/importaciones` | Carga o conciliación idempotente del CSV; devuelve lote, resumen y errores por fila. |
| `GET /asistencia/jornadas?desde=&hasta=&...` | Calendario con estado, horas computadas, conceptos, incidencias, revisión y totales. Semana, quincena y mes son filtros de fecha sobre el mismo modelo. Una unidad solicitada explícitamente solo se permite a usuarios con acceso a ella. |
| `GET /asistencia/jornadas/{id}` | Marcas originales/aplicadas, tramos, decisiones y auditoría pertinente. |
| `POST /asistencia/jornadas/{id}/marcaciones` | Agrega marca manual con sentido, hora, motivo y revisión esperada. |
| `PATCH /asistencia/marcaciones/{id}` | Corrige hora o excluye/restaura; conserva el valor original. |
| `POST /asistencia/jornadas/{id}/decisiones` | Confirma partido/jornada extensa/nocturna o revoca decisión, con motivo y revisión. |
| `POST/PATCH /asistencia/jornadas/{id}/conceptos` | Asigna o revoca vacaciones, feriado, etc. |
| `GET /asistencia/exportaciones?desde=&hasta=&filtros...` | Excel generado desde la misma revisión persistida que se muestra en pantalla. |

El usuario y la unidad se obtienen de la sesión autenticada; no aceptar `decidida_por` enviado libremente por el navegador. Respuestas de edición deben traer la jornada recalculada y su nueva revisión. Un choque de revisión devuelve `409 Conflict` con el estado vigente. Los comandos de creación deben aceptar una clave de idempotencia para que un reintento de red no cree dos marcas manuales.

## 5. Casos de aceptación para la implementación

1. **Duplicado cercano:** se importan tres marcas; RRHH excluye una. La fila CSV permanece, la jornada pasa a dos marcas y el total cambia. Restaurarla revierte el cálculo.
2. **Hora corregida:** la hora original y la aplicada son visibles; corregir cualquiera de los extremos invalida validaciones anteriores.
3. **Marca faltante:** un día con una sola marca admite ingreso o salida manual; ambas fuentes quedan diferenciadas y auditadas.
4. **Horario partido:** cuatro marcas producen una propuesta de dos tramos. Antes de confirmar no se computa; después se suman solo ambos tramos. La confirmación está ligada al conjunto de marcas vigente.
5. **Jornada extensa:** dos marcas separadas por más de 16 horas quedan para revisión; RRHH valida el intervalo completo con motivo y puede revocarlo.
6. **Día vacío:** se asigna vacaciones o feriado sin crear marcas falsas. Trabajo y tiempo reconocido permanecen separados.
7. **Turno nocturno:** entrada y salida pueden tener fechas calendario distintas, pero pertenecer a una fecha laboral definida y a un tramo validado.
8. **Concurrencia:** dos revisores intentan editar la misma versión; el segundo recibe conflicto y no pisa la primera decisión.
9. **Reimportación:** el mismo archivo no duplica marcas; un archivo actualizado no borra ajustes ni decisiones sin una conciliación explícita.
10. **Exportación:** el total del Excel para cualquier período coincide exactamente, en segundos, con la consulta persistida de las mismas jornadas y revisión.

## 6. Decisiones que requieren confirmación antes del DDL definitivo

- Motor y esquema real de base de datos; nombres/tipos de la PK del empleado, unidad y usuario autenticado.
- Zona horaria y origen de la hora de cada reloj; política para cambios de hora del dispositivo.
- Regla de atribución de turnos nocturnos a la fecha laboral.
- Catálogo y aprobación de vacaciones, feriados, incapacidades y días parciales; interacción con horarios contractuales y nómina.
- Política de duplicados/reimportaciones, conservación del CSV y período de retención de auditoría.
- Qué estados pueden aprobarse, quién puede aprobarlos y cuándo una jornada queda bloqueada por cierre de nómina.

La implementación actual del frontend es una referencia funcional, no un contrato definitivo de cálculo: usa segundos locales sin conversión de zona, umbral de posible duplicado de 60 segundos, intervalo corto menor de una hora e intervalo largo mayor de 16 horas. Estas reglas deben versionarse y ejecutarse en el backend para que pantalla, base de datos y Excel siempre coincidan.

## 7. Orden sugerido de implementación

1. Acordar claves reales de unidad, usuario y empleado; crear sujeto/mapeo, importación/fila, jornada/marcación y auditoría. Implementar importación idempotente y lectura del calendario.
2. Mover al backend el análisis versionado, tramos, incidencias y decisiones. Conectar corrección, exclusión, marcas manuales y validaciones existentes del frontend.
3. Incorporar catálogo de conceptos, anotaciones de jornadas vacías y calendario de feriados con reglas aprobadas por RRHH.
4. Hacer que el Excel lea una revisión persistida; añadir cortes inmutables cuando se conecte nómina.

En cada fase, comparar casos de referencia en segundos exactos con las pruebas del frontend: marca duplicada, horario partido, jornada extensa, día vacío y reimportación. No cambiar la fuente del total en pantalla hasta que el backend reproduzca esos resultados y devuelva la revisión de cada jornada.
