# REPORTES — Documentación técnica

## 1. Objetivo y alcance

Este documento describe la capa de reportes del sistema de gestión de Pollería La Nena: los repositorios especializados, los tipos que estructuran sus resultados, los filtros temporales compartidos, la fachada `ReportesRepository` y el trabajo pendiente para completar `alertasService`.

La capa de reportes consulta información persistida por los módulos operativos. Su responsabilidad es transformar ventas, compras, recepciones, pagos y movimientos de stock en indicadores agregados, rankings, evoluciones y estimaciones.

**Importante sobre el estado de esta documentación:** La descripción de `EstadisticasRepository` y `ReportesRepository` incorpora el código y las decisiones que se trabajaron posteriormente en esta conversación. No significa que se haya ejecutado una prueba integral ni que la compilación final esté certificada. El código de `alertasService` no esta incluido, por lo que su apartado distingue el trabajo pendiente de los comportamientos que todavía deben verificarse en el archivo real.

---

## 2. Organización de la capa

La organización funcional trabajada es:

```text
database/
└── src/
    ├── types/
    │   └── reportes.types.ts
    └── repositories/
        ├── reportesRepository.ts
        └── reportes/
            ├── ventasReportesRepository.ts
            ├── rentabilidadReportesRepository.ts
            ├── comprasReportesRepository.ts
            ├── proveedoresReportesRepository.ts
            ├── stockReportesRepositories.ts
            ├── estadisticasRepository.ts
            └── utils/
                └── filtrosReportes.ts
```

Los nombres y las rutas deben respetarse tal como están en el repositorio. En particular, el archivo de stock figura como `stockReportesRepositories.ts` (plural en `Repositories`), mientras que la clase exportada es `StockReportesRepository`.

### Responsabilidades

- **Repositorios especializados:** consultan los repositorios operativos y calculan indicadores de un área.
- **Tipos de reportes:** describen filtros y estructuras de respuesta para evitar contratos ambiguos entre la capa de datos y sus consumidores.
- **Utilidad de filtros:** transforma los filtros temporales en rangos de fechas coherentes.
- **Estadísticas:** reúne cálculos transversales que no pertenecen exclusivamente a una de las áreas anteriores.
- **Repositorio central:** ofrece un único punto de acceso a los repositorios especializados.
- **Servicio de alertas:** queda como trabajo pendiente de revisión e integración; no debe confundirse con la generación de estadísticas.

---

## 3. Tipos y filtros compartidos

### 3.1 `FiltrosPeriodo`

Los reportes temporales reciben el tipo compartido `FiltrosPeriodo`, definido en:

```text
database/src/types/reportes.types.ts
```

En los repositorios inspeccionados se utiliza para representar:

- Un período calendario (`periodo`).
- Una fecha inicial explícita (`desde`).
- Una fecha final explícita (`hasta`).
- Una modalidad de comparación (`compararCon`).

Los períodos calendario contemplados por la lógica de desplazamiento de fechas son día, semana, mes, trimestre y año. La comparación admite el período anterior y el mismo período del año anterior.

> Para conocer las uniones literales y si alguna propiedad es opcional u obligatoria, debe consultarse la definición vigente de `reportes.types.ts` que permite verificar el uso de estos campos, pero no sustituye el archivo de tipos fuente. Este documento no inventa una firma TypeScript completa que no esté visible en esa fuente.

### 3.2 `obtenerRangoFechas`

La función compartida:

```typescript
obtenerRangoFechas(filtros)
```

se importa desde:

```text
./utils/filtrosReportes.js
```

Su contrato de uso en los reportes es un rango con:

- `desde?: Date`
- `hastaExclusivo?: Date`

El límite superior es **exclusivo**: una fecha/hora exactamente igual a `hastaExclusivo` queda fuera del período. Esto permite trabajar con intervalos contiguos sin solapamientos.

Los reportes que reutilizan esta función son, entre otros, ventas, rentabilidad, compras, proveedores y stock.

### 3.3 Adaptación de límites entre repositorios

Los repositorios operativos no necesariamente comparten la misma convención temporal:

- La lógica de reportes trabaja con `hastaExclusivo`.
- `VentaRepository.findAllVentas` y los filtros de compras utilizados en el código reciben un límite superior inclusivo.

Por eso, cuando se pasa un rango a esos métodos, el repositorio de reportes adapta el extremo superior restando un milisegundo:

```typescript
hasta = new Date(hastaExclusivo.getTime() - 1);
```

En proveedores y stock, en cambio, hay filtros en memoria que comparan directamente contra `hastaExclusivo` y excluyen las fechas cuyo instante sea mayor o igual al límite.

Esta diferencia es deliberada y debe preservarse al modificar consultas. No se debe aplicar la conversión dos veces ni tratar un límite exclusivo como inclusivo.

### 3.4 Comparación de períodos

En ventas se contempla:

- **Período anterior:** para un período calendario, desplaza el rango a la unidad calendario inmediatamente anterior; para fechas personalizadas, construye un intervalo anterior de igual duración.
- **Año anterior:** compara las mismas fechas del año previo.
- **Sin comparación:** devuelve `comparacion: null`.

Si se pide una comparación sin un rango completo con inicio y final, la lógica de ventas genera un error explicativo antes de ejecutar la consulta comparativa.

La variación porcentual se calcula como:

```text
((valorActual - valorAnterior) / valorAnterior) * 100
```

Cuando el valor anterior es cero, se devuelve `0` si ambos valores son cero y `null` si el actual es distinto de cero, porque no existe una variación porcentual calculable con denominador cero.

---

## 4. `ventasReportesRepository.ts`

### Responsabilidad

Centraliza los indicadores construidos a partir de `Venta` y sus `DetalleVenta`. Utiliza `VentaRepository.findAllVentas(...)` para recuperar ventas con detalles, pagina los resultados y realiza los cálculos agregados en memoria.

La consulta centralizada utiliza un tamaño de página de 500 registros y normaliza la respuesta a una estructura `VentaConDetalles`.

### Indicadores implementados

#### Resumen de ventas

`obtenerResumenVentas(filtros)` devuelve:

- Cantidad de ventas.
- Facturación total.
- Ticket promedio.
- Unidades de productos vendidas.
- Cantidad de ofertas vendidas.
- Cantidad de líneas de productos y de ofertas.
- Promedios de unidades de productos y ofertas por venta.

Los detalles de productos y ofertas se distinguen por `productoId` y `ofertaId`. Se mantienen campos de compatibilidad como `unidadesVendidas`, `lineasVendidas` y `promedioUnidadesPorVenta`; `unidadesVendidas` representa exclusivamente productos, no ofertas.

#### Facturación diaria

`obtenerFacturacionDiaria(filtros)` agrupa por fecha local y devuelve:

- Fecha.
- Cantidad de ventas.
- Facturación.
- Unidades de productos vendidas.
- Ofertas vendidas.

La fecha se calcula usando la zona horaria `America/Argentina/Cordoba`.

#### Mejor y peor día

`obtenerMejorYPeorDiaVentas(filtros)` calcula el día calendario de mayor y menor facturación dentro de los días que tuvieron ventas. Si no hay registros, ambos resultados son `null`.

Esto no equivale a una distribución semanal completa: no genera necesariamente los siete días de la semana ni incluye días sin ventas.

#### Facturación por hora

`obtenerFacturacionPorHora(filtros)` agrupa cantidad de ventas y facturación por hora local.

#### Rankings

- `obtenerRankingProductos(filtros, limite)`.
- `obtenerRankingOfertas(filtros, limite)`.

Los rankings acumulan cantidad vendida y facturación por identificador. Se ordenan por cantidad descendente, luego facturación descendente y finalmente nombre. El límite debe ser un entero mayor que cero; de lo contrario se lanza un error.

#### Comparaciones e indicadores consolidados

`obtenerIndicadoresVentas(filtros, limiteRanking)` devuelve en una sola respuesta:

- Resumen.
- Facturación diaria.
- Mejor y peor día.
- Facturación por hora.
- Ranking de productos.
- Ranking de ofertas.
- Comparación, si fue solicitada.

La carga del período actual se realiza una vez y los indicadores se calculan sobre esos registros en memoria. Si se solicita comparación, se ejecuta una consulta adicional para el período comparado.

### Tipos principales de salida

El repositorio define/exporta tipos como:

- `ResumenVentas`
- `FacturacionDiaria`
- `FacturacionPorHora`
- `RankingVenta`
- `ComparacionVentas`
- `IndicadoresVentas`

Estos tipos expresan las métricas descritas y mantienen explícita la distinción entre productos y ofertas.

### Alcances que no deben darse por implementados

Este repositorio no implementa por sí solo:

- Distribución agregada por lunes, martes, etc.
- Estacionalidad formal.
- Elasticidad de demanda.
- Efectividad causal de ofertas.
- Predicción de demanda.

La comparación interperíodo es una herramienta para analizar variaciones, pero no reemplaza esos análisis.

---

## 5. `rentabilidadReportesRepository.ts`

### Responsabilidad

Calcula rentabilidad bruta utilizando las ventas y el costo histórico de adquisición de los productos. No debe reconstruir el costo histórico a partir de `Producto.costoActual`: ese campo representa el costo vigente del producto y no necesariamente el costo al momento de una venta pasada.

El repositorio trabaja con ventas, detalles de venta, compras, detalles de compra, productos y composición de ofertas. Reutiliza repositorios operativos para consultar esos datos.

### Costo histórico de productos

La lógica busca el costo de adquisición histórico correspondiente al producto y a la fecha de la venta. La rentabilidad se calcula a partir de:

- Ingresos de la línea: importe/subtotal vendido.
- Costo histórico de la cantidad vendida.
- Margen bruto: ingresos menos costo.
- Margen porcentual: margen bruto dividido por ingresos, multiplicado por 100.

Si no se puede determinar un costo histórico confiable, la línea se marca como costo no disponible. No se debe inventar un margen con costo cero.

### Ofertas

Para las ofertas se obtiene el costo de sus componentes y sus cantidades. La composición vigente de una oferta no debe confundirse con la composición histórica de una venta. El repositorio inspeccionado utiliza `OfertaProductoRepository` para obtener la composición consultada por su lógica actual; la consistencia histórica debe seguir verificándose frente a los datos persistidos y al despacho histórico de `DetalleVenta`.

Cuando el costo de una oferta no está disponible, la línea queda marcada sin costo histórico. Cuando está disponible, se calcula el costo total de los componentes por la cantidad de ofertas vendidas.

### Indicadores implementados

- `obtenerResumenRentabilidad(filtros)`: ingresos, costo, margen bruto, margen porcentual, cantidad de ventas, productos, ofertas y líneas sin costo histórico.
- `obtenerRentabilidadPorProducto(filtros)`: cantidad vendida, ingresos, costo, margen bruto, margen porcentual y líneas sin costo por producto.
- El repositorio también define estructuras para rentabilidad por oferta, por tipo de producto y evolución temporal.

El resumen evita presentar un margen global como confiable cuando hay líneas sin costo histórico: si existen líneas sin costo, el margen bruto agregado se devuelve como cero y se informa cuántas líneas carecen de costo. Esto debe interpretarse como indicador no disponible/incompleto, no como margen económico real igual a cero.

### Tipos internos relevantes

- `RegistroVenta`
- `CompraHistorica`
- `CostoUnitarioHistorico`
- `LineaRentabilidad`
- `ResumenRentabilidad`
- `RentabilidadProducto`
- `RentabilidadOferta`
- `RentabilidadTipoProducto`
- `EvolucionRentabilidad`

### Precaución funcional

La rentabilidad depende de que existan costos históricos comparables y de que las ofertas puedan reconstruirse correctamente. Deben probarse ventas de productos, ofertas, cambios de composición, compras en distintas unidades, falta de costo histórico y períodos sin ventas.

---

## 6. `comprasReportesRepository.ts`

### Responsabilidad

Consolida información de `Compra`, `DetalleCompra`, `Pedido`, `Recepcion` y proveedor. Reutiliza `CompraRepository`, `DetalleCompraRepository` y `PedidoRepository`.

Para cada compra, utiliza `listarConFiltros(...)` con paginación y luego `buscarDetalleCompleto(...)` para recuperar proveedor, detalles y recepción.

El filtro `proveedorId` permite restringir los resultados a un proveedor.

### Indicadores implementados

#### Resumen de compras

`obtenerResumenCompras(filtros)` devuelve:

- Cantidad de compras.
- Importe total.
- Promedio por compra.
- Compras pendientes de recepción.
- Compras recibidas.
- Compras pagadas.
- Compras a cuenta.

#### Evolución de compras

`obtenerEvolucionCompras(filtros)` agrupa por fecha local:

- Cantidad de compras.
- Importe total.

#### Compras por proveedor

`obtenerComprasPorProveedor(filtros)` agrupa cantidad e importe por proveedor y calcula el porcentaje de gasto que representa cada uno sobre el importe general del período.

#### Productos más comprados

`obtenerProductosMasComprados(filtros)` agrupa por producto y unidad de compra. No suma cantidades de unidades incompatibles: por ejemplo, no mezcla kilos con cajones. Devuelve cantidad total, importe total y cantidad de compras en las que aparece el producto.

#### Evolución de costos de adquisición

`obtenerEvolucionCostosAdquisicion(filtros)` recorre los detalles históricos de compra y devuelve por producto y unidad:

- Fecha.
- Importe unitario.
- Variación porcentual frente al costo anterior comparable.

La primera observación de cada producto/unidad no tiene variación (`null`). No utiliza `Producto.costoActual` para reconstruir costos pasados.

#### Cumplimiento de pedidos

`obtenerCumplimientoPedidos(filtros)` compara las cantidades solicitadas en `DetallePedido` con las cantidades aceptadas registradas en `DetalleRecepcion`.

Se compara `DetalleRecepcion.cantidadBase` con `DetallePedido.cantidad`, que ya está en unidad base. Por producto se limita el cumplimiento al 100 % para que una entrega excedente no compense un faltante de otro producto. El porcentaje del pedido es el promedio de sus productos comparables.

El servicio de compras agrupa los pedidos vinculados a compras del período por proveedor y promedia los porcentajes de los pedidos evaluables. Informa cuántos pedidos se incluyeron y cuántos pudieron evaluarse. Sin recepción, el pedido no participa del promedio.

### Tipos internos relevantes

- `FiltrosComprasReporte`
- `CompraCompletaReporte`
- `PedidoCompletoReporte`
- `RangoCompras`
- `ResumenComprasReporte`
- `EvolucionComprasReporte`
- `ComprasPorProveedorReporte`
- `ProductoCompradoReporte`
- `EvolucionCostoAdquisicionReporte`
- `DetalleCumplimientoPedidoReporte`
- `CumplimientoPedidoReporte`

### Consideraciones

- El límite superior se adapta porque `CompraRepository` utiliza una fecha final inclusiva, mientras que el filtro compartido trabaja con `hastaExclusivo`.
- La paginación de compras usa 500 registros por página.
- La comparación de cantidades solo es válida si se pueden llevar ambos lados a la misma unidad base.
- El volumen comprado se presenta por unidad de compra; no se deben sumar cantidades heterogéneas.

---

## 7. `proveedoresReportesRepository.ts`

### Responsabilidad

Analiza proveedores, cuentas corrientes, pagos, aplicaciones de pagos y compras. Reutiliza:

- `ProveedorRepository`
- `PagoRepository`
- `PagoPorCuentaRepository`

Acepta `FiltrosPeriodo` y agrega el filtro opcional `proveedorId`.

### Indicadores implementados

#### Resumen de proveedores

`obtenerResumenProveedores(filtros)` devuelve:

- Cantidad de proveedores.
- Cantidad con cuenta corriente.
- Cantidad con deuda.
- Deuda total actual.
- Cantidad de pagos registrados.
- Importe total registrado en pagos.
- Importe aplicado a deudas.
- Importe pendiente de aplicación.

El cálculo de deuda se apoya en las cuentas de proveedor y su importe pendiente. Los pagos y sus aplicaciones se contabilizan por separado.

#### Deuda por proveedor

`obtenerDeudaPorProveedor(filtros)` devuelve por proveedor con cuenta corriente:

- Cantidad de cuentas pendientes.
- Deuda pendiente.

Se ordena por deuda descendente.

#### Pagos por proveedor

`obtenerPagosPorProveedor(filtros)` agrupa por proveedor:

- Cantidad de pagos.
- Importe registrado.
- Importe aplicado.
- Importe pendiente de aplicación.

Los pagos y las aplicaciones se filtran por fecha dentro del período solicitado.

#### Evolución de pagos

`obtenerEvolucionPagos(filtros)` agrupa por fecha local:

- Cantidad de pagos.
- Importe registrado.
- Importe aplicado.

El registro del pago y la aplicación a una cuenta se consideran movimientos distintos: pueden tener fechas diferentes y por eso se filtran y agrupan según su propia fecha.

#### Concentración del gasto

`obtenerConcentracionGasto(filtros)` agrupa las compras por proveedor y calcula:

- Cantidad de compras.
- Importe comprado.
- Porcentaje del gasto total del período.

Esto permite observar la dependencia del gasto respecto de determinados proveedores.

### Tipos internos relevantes

- `FiltrosProveedoresReporte`
- `ResumenProveedoresReporte`
- `DeudaProveedorReporte`
- `PagosProveedorReporte`
- `EvolucionPagosProveedorReporte`
- `ConcentracionGastoProveedorReporte`

### Limitaciones conocidas

El reporte de deuda presenta el saldo actual de las cuentas, no una serie histórica de saldos reconstruida para cada fecha pasada. La evolución de pagos no debe interpretarse como evolución de deuda: para reconstruir deuda histórica hace falta reconstruir saldos a partir de compras a cuenta, aplicaciones, ajustes y fechas efectivas.

El resumen general de proveedores presenta saldos actuales; el filtro temporal se aplica a los movimientos de pagos/compras en los métodos que corresponden, no convierte el saldo actual en saldo histórico.

---

## 8. `stockReportesRepositories.ts`

### Responsabilidad

Centraliza el estado del inventario, movimientos de stock, valorización y cobertura estimada. Reutiliza `ProductoRepository` y `MovimientoStockRepository`.

### Estado de stock

El estado se clasifica de esta manera:

- `STOCK_NEGATIVO`: stock actual menor que cero.
- `SIN_STOCK`: stock actual igual a cero.
- `STOCK_CRITICO`: producto con reposición por stock mínimo y stock actual menor o igual al stock mínimo configurado.
- `STOCK_NORMAL`: los demás casos.

La clasificación no trata todos los productos como si tuvieran stock mínimo. Respeta el tipo de reposición del producto.

### Valorización de inventario

El repositorio calcula el valor del inventario utilizando el stock actual y `Producto.costoActual`, porque el objetivo de este indicador es valorar el inventario existente al costo vigente.

Ofrece:

- Valorización total.
- Cantidad de productos.
- Cantidad de productos con stock.
- Cantidad de productos con stock negativo.
- Detalle de valorización por producto.
- Agrupación de valorización por tipo de producto.
- Consulta paginada por producto.
- Consulta por tipo de producto.

Esta valorización es distinta del costo histórico utilizado para calcular la rentabilidad de ventas.

### Cobertura y riesgo de quiebre

`obtenerCoberturaStock(filtros, page, limit, transaction)` estima cobertura usando egresos de stock asociados a ventas dentro del rango analizado.

- Sin filtros, utiliza por defecto los últimos 28 días.
- Si se especifica solo un extremo temporal, completa el otro usando el horizonte histórico.
- Calcula consumo del período y consumo diario promedio.
- Calcula días de cobertura como stock actual dividido por consumo diario promedio.
- No fabrica una predicción cuando no existe consumo: los días de cobertura y el riesgo quedan `null`.
- Para reposición diaria o semanal, el riesgo se determina comparando la cobertura con uno o siete días, respectivamente. Para reposición por mínimo, se compara el stock actual con el mínimo configurado.

El resultado se ordena por menor cobertura; los productos sin cobertura calculable quedan al final. La respuesta se pagina.

### Tipos internos relevantes

Entre otros, el repositorio define tipos para:

- Estado del stock.
- Producto de stock.
- Rango temporal de reportes.
- Resultado paginado.
- Valorización por producto.
- Valorización por tipo.
- Cobertura de producto.

### Diferencia respecto de estadísticas predictivas

La cobertura es una estimación simple basada en consumo histórico. No equivale a una predicción general de demanda ni a una proyección completa de necesidades de compra. Tampoco debe confundirse con el cálculo adicional de riesgo diario/semanal contemplado en `EstadisticasRepository`.

---

## 9. `estadisticasRepository.ts`

### Responsabilidad

Agrupa cálculos estadísticos transversales que complementan los reportes especializados. Reutiliza repositorios operativos para ventas, productos, movimientos, compras, recepciones, pedidos, cuentas y pagos.

La versión trabajada instancia repositorios comunes y conecta `DetalleCompraRepository`, `CompraRepository`, `DetallePedidoRepository` y `PedidoRepository`. También configura la relación entre compra y pedido mediante `setPedidoRepository`.


### 9.1 Productos vendidos juntos

`obtenerProductosVendidosJuntos(productoId?, filtros, limite, porcentajeMinimo, transaction)`:

- Recorre ventas y sus detalles.
- Reconoce productos vendidos directamente mediante `DetalleVenta.productoId`.
- Para líneas de ofertas, toma la composición histórica de `DetalleVenta.despacho`, no la composición actual de la oferta.
- Considera los productos con cantidad real positiva.
- Cuenta cada producto una sola vez por venta para evitar duplicar apariciones.
- Construye pares de productos.
- Calcula frecuencia de aparición conjunta y porcentajes respecto de las ventas relevantes.
- Aplica mínimo de apariciones y umbral porcentual.
- Permite limitar el resultado y, opcionalmente, partir de un producto determinado.

La composición histórica de `despacho` es importante porque una oferta puede cambiar su composición a lo largo del tiempo. Consultar solo la composición actual podría alterar retrospectivamente las estadísticas.

### 9.2 Cantidades compradas

`obtenerCantidadesCompradas(filtros, transaction)` consulta compras completas y agrupa cantidades por producto/unidad.

La conversión debe respetar las unidades registradas en `DetalleCompra` y la información de conversión asociada al detalle/producto. No se deben mezclar cantidades incompatibles ni aplicar dos veces un factor de conversión.

**Punto que requiere validación antes de darlo por cerrado:** durante la conversación se aclaró que las cantidades de los detalles de compra ya estaban convertidas. La implementación final debe contrastarse con esa regla y con el código real que crea los detalles. La lógica de ingreso a stock en `CompraRepository.confirmarCompra` no demuestra por sí sola que `DetalleCompra.cantidad` esté normalizada, porque convertir el movimiento de stock no necesariamente modifica el detalle persistido.

### 9.3 Tiempo de recepción y conformidad

`obtenerEstadisticasRecepciones(filtros, transaction)`:

- Consulta recepciones dentro del período y aplica el filtro opcional `proveedorId`.
- Cuenta recepciones `COMPLETA` y `CON_DIFERENCIAS`.
- Calcula porcentajes de conformidad.
- Para recepciones vinculadas a un pedido, recupera el pedido y compara `Pedido.fechaHora` con `Recepcion.fechaHora`.
- Calcula duración en horas/días y estadísticas promedio con datos válidos.
- Descarta tiempos negativos y casos sin fechas necesarias.
- Devuelve también la cantidad de entregas válidas y el promedio de horas por proveedor, de menor a mayor demora.

El indicador de recepción sin diferencias se basa en el campo `Recepcion.conformidad`, no en inferencias a partir de importes o estados de compra.

### 9.4 Deuda de proveedores

`obtenerDeudaProveedores(transaction)`:

- Recupera cuentas de proveedores.
- Recupera aplicaciones de pagos (`PagoPorCuenta`).
- Recupera proveedores y la compra asociada a cada cuenta.
- Reconstruye importes de referencia a partir de los detalles de compra o del total de compra cuando corresponde.
- Expone el saldo pendiente actual y las aplicaciones registradas.
- Informa ajustes/regularizaciones como diferencia entre importes de referencia, pagos aplicados y saldo actual.

El saldo vigente de `CuentaProveedor.importePendiente` es la fuente del saldo actual. La diferencia calculada no debe interpretarse automáticamente como un error: puede reflejar ajustes o regularizaciones que deben poder identificarse.

### 9.5 Riesgo de quiebre

`obtenerRiesgoQuiebreStock(transaction)`:

- Considera productos activos con reposición diaria o semanal.
- Analiza egresos asociados a ventas dentro de una ventana histórica de 60 días.
- Calcula consumo promedio diario.
- Calcula días de cobertura a partir del stock actual.
- Compara la cobertura con el ciclo de reposición configurado como referencia: un día para reposición diaria y siete para semanal.
- No asigna un riesgo artificial cuando no hay consumo: el riesgo queda `null`.
- Ordena primero los productos con mayor riesgo.

No incluye productos de reposición por stock mínimo en este análisis predictivo.

### 9.6 Alcance pendiente de estadísticas

El repositorio no completa por sí solo todos los indicadores del listado general. Permanecen como desarrollos separados:

- Distribución de ventas por los siete días de la semana.
- Estacionalidad.
- Medición más completa de efectividad de ofertas.
- Elasticidad aproximada de demanda.
- Predicción general de demanda.
- Proyección de necesidades de compra.
- Evolución histórica de deuda pendiente.

---

## 10. `reportesRepository.ts`

### Responsabilidad

Es una fachada o punto de entrada único. Su función es agrupar instancias de los repositorios especializados, no repetir consultas ni duplicar cálculos.

La versión trabajada expone propiedades de solo lectura:

- `ventas`
- `rentabilidad`
- `compras`
- `proveedores`
- `stock`
- `estadisticas`

Cada propiedad contiene una instancia de su repositorio correspondiente.

Ejemplo conceptual de uso:

```typescript
const reportesRepository = new ReportesRepository();

const ventas = await reportesRepository.ventas.obtenerIndicadoresVentas(filtros);
const rentabilidad = await reportesRepository.rentabilidad.obtenerResumenRentabilidad(filtros);
const compras = await reportesRepository.compras.obtenerResumenCompras(filtros);
const proveedores = await reportesRepository.proveedores.obtenerResumenProveedores(filtros);
const stock = await reportesRepository.stock.obtenerValorizacionInventario();
const estadisticas = await reportesRepository.estadisticas.obtenerEstadisticasRecepciones(filtros);
```

Los nombres de métodos del ejemplo corresponden a métodos de los repositorios especializados; deben mantenerse alineados con sus firmas finales.

### Qué garantiza y qué no garantiza

La fachada:

- Centraliza la construcción de los repositorios.
- Facilita que un consumidor acceda a cada área desde una única instancia.
- Evita que un servicio consumidor tenga que conocer la construcción interna de cada repositorio.

La fachada no:

- Agrega indicadores nuevos.
- Valida automáticamente todos los filtros.
- Reemplaza las pruebas de los repositorios especializados.
- Garantiza que todos los métodos compilen por el solo hecho de instanciarse.
- Convierte en implementadas las estadísticas que todavía están pendientes.

La integración debe verificar imports, rutas, nombres de archivo, constructores y exports reales.

---

## 11. `alertasService` — trabajo pendiente

### Estado de la información disponible

El código fuente de `alertasService` no estaba incluido en el archivo de repositorios inspeccionado. Por ese motivo, este apartado no afirma qué métodos, reglas o alertas existen actualmente en ese servicio. Describe el trabajo que falta para completar su revisión e integración con la capa de reportes.

### Tareas pendientes

1. **Inspeccionar el servicio real**
   - Revisar archivo completo, imports, dependencias y métodos públicos.
   - Identificar si consulta repositorios directamente o si ya utiliza servicios/repositorios de reportes.
   - Identificar tipos de alerta, estados, prioridades, destinatarios y mecanismos de persistencia existentes.
   - No duplicar reglas que ya estén implementadas en stock, compras o proveedores.

2. **Definir el catálogo de alertas**
   - Determinar qué eventos o condiciones generan una alerta.
   - Establecer qué datos necesita cada alerta.
   - Definir severidad/prioridad y mensaje explicativo.
   - Distinguir alertas actuales de indicadores históricos: un reporte describe; una alerta señala una condición que requiere atención.

3. **Acordar reglas de negocio y umbrales**
   - Para cada alerta, definir condición de activación, condición de resolución y excepciones.
   - Reutilizar los criterios reales del dominio (por ejemplo, tipos de reposición, stock mínimo, estado de pedidos y cuentas corrientes).
   - Evitar introducir umbrales arbitrarios sin aprobación funcional.
   - Evitar alertar por productos sin consumo cuando el cálculo de cobertura no permite estimar riesgo.

4. **Evitar duplicados**
   - Definir cuándo dos detecciones representan la misma alerta.
   - Resolver si una alerta se actualiza, se mantiene abierta o se crea nuevamente.
   - Evitar generar una alerta nueva en cada ejecución del servicio para la misma condición persistente.

5. **Gestionar el ciclo de vida**
   - Definir estados y transiciones: por ejemplo, activa, atendida/resuelta o descartada, solo si coinciden con el modelo existente.
   - Determinar qué sucede cuando la condición deja de cumplirse.
   - Registrar fechas de creación, actualización y resolución si el modelo lo permite.
   - Definir si la resolución es automática o requiere intervención del usuario.

6. **Integrar con reportes**
   - Reutilizar los cálculos existentes cuando corresponda, en lugar de recalcular stock, deuda o cumplimiento en dos lugares.
   - Mantener separadas las responsabilidades: el repositorio calcula indicadores; el servicio decide si una condición amerita una alerta.
   - Pasar transacciones cuando la operación que genera o actualiza alertas forme parte de una transacción de negocio.
   - Evitar que un fallo de notificación o alerta revierta una operación comercial ya confirmada, salvo que la regla transaccional del sistema exija expresamente lo contrario.

7. **Validar ejecución y rendimiento**
   - Revisar si las alertas se calculan bajo demanda, por cron, al finalizar operaciones o mediante otro mecanismo.
   - Evitar consultas repetitivas y N+1 innecesarios.
   - Definir límites/paginación si se listan alertas.
   - Comprobar que varias ejecuciones concurrentes no creen duplicados.

8. **Pruebas**
   - Condición que activa una alerta.
   - Condición que no debe activarla.
   - Límite exacto del umbral.
   - Condición que deja de cumplirse.
   - Reejecución sin duplicados.
   - Datos faltantes o nulos.
   - Producto inactivo o excluido.
   - Diferentes tipos de reposición.
   - Error de consulta/persistencia.
   - Concurrencia, si el mecanismo puede ejecutarse simultáneamente.

### Resultado esperado

Al finalizar, `alertasService` debe tener reglas explícitas, ciclo de vida definido, integración sin duplicar lógica de reportes y pruebas que cubran activación, mantenimiento, resolución y duplicados. Los detalles concretos dependen de inspeccionar el servicio y sus modelos actuales.

---

## 12. Alcances generales: implementado, parcial y pendiente

| Alcance | Situación documentada |
|---|---|
| Resumen y evolución de facturación | Implementado en ventas, con agregación diaria |
| Distribución por día de semana | Pendiente |
| Ranking de productos y ofertas | Implementado |
| Productos de menor rotación | Parcial; no equivale a ranking completo de menor rotación |
| Productos vendidos juntos | Contemplado en estadísticas |
| Estacionalidad | Pendiente |
| Efectividad de ofertas | Parcial; ranking/rentabilidad no prueban incremento atribuible a la oferta |
| Elasticidad aproximada | Pendiente |
| Rentabilidad por producto/oferta/tipo | Estructuras y cálculos desarrollados; requiere pruebas con costos históricos |
| Margen bruto por período | Contemplado en evolución de rentabilidad |
| Evolución del margen frente a facturación | Requiere confirmar que el consumidor presente ambos indicadores comparables |
| Compras por proveedor | Implementado |
| Variación de precios de compra | Implementado por producto y unidad de compra |
| Evolución de costos de adquisición | Implementado |
| Concentración de proveedores | Implementado como concentración del gasto |
| Tiempo entre pedido y recepción | Contemplado en estadísticas de recepciones |
| Porcentaje de recepciones completas | Contemplado mediante `Recepcion.conformidad` |
| Evolución de pagos | Implementado |
| Evolución histórica de deuda | Pendiente; el saldo disponible es actual |
| Cobertura/riesgo de quiebre | Estimación basada en egresos históricos, con alcances específicos |
| Predicción general de demanda | Pendiente |
| Proyección de necesidades de compra | Pendiente |
| Alertas | Servicio pendiente de auditoría y cierre |

---

## 13. Plan de validación técnica

Antes de considerar cerrada la capa, se debe ejecutar y documentar:

1. `npx tsc --noEmit` desde el paquete `database`.
2. Pruebas unitarias de cada repositorio especializado.
3. Pruebas de integración con base de datos de prueba o fixtures controlados.
4. Casos de períodos vacíos, fechas exactas de inicio y fin, cambios de mes/año y años bisiestos.
5. Casos de paginación con más de 500 registros y páginas incompletas.
6. Casos de importes/cantidades nulos, decimales, cero y negativos donde el dominio los permita.
7. Productos y ofertas, incluyendo composición histórica de ofertas.
8. Compras con unidades distintas, conversiones faltantes y factores inválidos.
9. Recepciones completas, con diferencias y sin pedido asociado.
10. Cuentas corrientes con pagos parciales, aplicaciones parciales y saldos pendientes.
11. Productos sin ventas, stock cero, stock negativo y cada tipo de reposición.
12. Instanciación y acceso a todas las propiedades de `ReportesRepository`.
13. Pruebas del ciclo completo de `alertasService` una vez inspeccionado y terminado.

No debe declararse aprobada una prueba que solamente haya sido diseñada o revisada manualmente: el resultado debe indicar qué comando se ejecutó, cuántos casos corrieron y cuáles fallaron.

---

## 14. Decisiones de dominio que deben preservarse

- `Producto.costoActual` se utiliza para valorizar el inventario actual.
- La rentabilidad histórica debe usar costo histórico de adquisición, no el costo actual.
- Las ofertas vendidas deben distinguirse de los productos vendidos directamente.
- La composición histórica de una oferta debe tomarse del despacho persistido en la venta cuando el cálculo requiera reconstruir lo que efectivamente se entregó.
- No se deben sumar cantidades expresadas en unidades incompatibles.
- Las cantidades recibidas aceptadas se toman de `DetalleRecepcion.cantidadBase`.
- La deuda actual se obtiene del saldo de las cuentas de proveedor; pagos registrados y aplicaciones a cuentas son conceptos distintos.
- Los rangos compartidos usan extremo superior exclusivo; las adaptaciones a repositorios operativos deben realizarse una sola vez.
- La valorización del inventario y la rentabilidad de ventas son cálculos distintos y utilizan costos distintos por su finalidad.

---

## 15. Estado de cierre

La capa cuenta con repositorios especializados para ventas, rentabilidad, compras, proveedores y stock, además de los desarrollos de estadísticas y la fachada centralizadora. La documentación describe su responsabilidad y los criterios de dominio trabajados.

**No se considera cerrado el módulo hasta completar las pruebas de compilación e integración**, verificar el código final de `estadisticasRepository.ts` y `reportesRepository.ts`, revisar `reportes.types.ts` y `filtrosReportes.ts` en su versión vigente y terminar la auditoría/implementación de `alertasService`.
