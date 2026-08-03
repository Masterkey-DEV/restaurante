# Manual de Usuario — RestoPro POS

**Sistema de Gestión de Restaurante**
Versión 0.1.0 | DOSBIT Ingeniería de Software

---

## Índice

1. [Descripción General](#1-descripción-general)
2. [Requisitos del Sistema](#2-requisitos-del-sistema)
3. [Acceso e Inicio de Sesión](#3-acceso-e-inicio-de-sesión)
4. [Roles y Permisos](#4-roles-y-permisos)
5. [Módulo Cajero — Punto de Venta](#5-módulo-cajero--punto-de-venta)
6. [Módulo Cocina](#6-módulo-cocina)
7. [Módulo Administrador (Gerente)](#7-módulo-administrador-gerente)
8. [Gestión de Mesas](#8-gestión-de-mesas)
9. [Reportes](#9-reportes)
10. [Sistema de Tiquetera](#10-sistema-de-tiquetera)
11. [Facturación](#11-facturación)
12. [Impresoras](#12-impresoras)
13. [Modo Offline y Sincronización](#13-modo-offline-y-sincronización)
14. [Caja — Apertura y Cierre](#14-caja--apertura-y-cierre)
15. [Atajos de Teclado](#15-atajos-de-teclado)
16. [Preguntas Frecuentes](#16-preguntas-frecuentes)

---

## 1. Descripción General

RestoPro es un sistema de gestión de restaurante que incluye:

- **Punto de venta (POS)** para cajeros
- **Pantalla de cocina** con gestión de pedidos en tiempo real
- **Panel de administración** con dashboard, productos, inventario, recetas, mesas, personal y configuración
- **Sistema de facturación** con impresión térmica
- **Gestión de mesas** con estados visuales
- **Sistema de tiquetera** (planes de almuerzo prepagados)
- **Reportes** de ventas, productos, caja y auditoría
- **Impresión nativa** a impresora térmica de recibos y cocina
- **Modo offline** con sincronización automática
- **Aplicación de escritorio** (Windows) vía Tauri

---

## 2. Requisitos del Sistema

### Aplicación de Escritorio (Recomendada)
- **Sistema operativo:** Windows 10 o 11 (64 bits)
- **Memoria RAM:** 4 GB mínimo
- **Espacio en disco:** 200 MB
- **Conexión de red:** Para cocina (impresora de red) y sincronización entre dispositivos
- **WebView2:** Preinstalado en Windows 10/11

### Navegador Web (Alternativa)
- Google Chrome, Microsoft Edge, Firefox o Safari (versiones recientes)
- Resolución mínima: 1024 x 600

### Impresoras (Opcional)
- **Impresora de recibos:** Impresora térmica USB (80mm o 58mm)
- **Impresora de cocina:** Impresora térmica de red (Ethernet, puerto 9100 por defecto)

---

## 3. Acceso e Inicio de Sesión

### Credenciales por Defecto

| Usuario | Correo | Contraseña | Rol |
|---------|--------|------------|-----|
| Administrador | admin@restaurante.com | admin123 | Gerente |
| Cajero | cajero@restaurante.com | cajero123 | Cajero |
| Cocinero | cocinero@restaurante.com | cocinero123 | Cocinero |

### Proceso de Login
1. Abra la aplicación
2. Ingrese su correo electrónico y contraseña
3. Haga clic en **Iniciar Sesión**
4. El sistema redirigirá automáticamente según su rol:
   - **Gerente** → Panel de Administración
   - **Cajero** → Punto de Venta
   - **Cocinero** → Pantalla de Cocina

### Cierre de Sesión
- Haga clic en su nombre de usuario en la barra de navegación
- Seleccione **Cerrar Sesión**

---

## 4. Roles y Permisos

### Gerente (Administrador)
- Acceso total al sistema
- Dashboard con métricas de ventas, costos y rentabilidad
- Gestión de productos, categorías, inventario y recetas
- Gestión de personal (crear, editar, desactivar usuarios)
- Configuración del negocio (datos, logo, impresoras)
- Reportes avanzados (rentabilidad, ventas por hora, categorías)
- Historial de caja y auditoría
- Nota de crédito y anulación de facturas

### Cajero
- Punto de venta: crear y gestionar pedidos
- Procesar pagos (efectivo, tarjeta, transferencia, QR)
- Apertura y cierre de caja
- Gestión de tiquetera
- Facturación
- Reimpresión de comandas de cocina

### Cocinero
- Ver pedidos en tiempo real
- Iniciar preparación de platos
- Marcar platos como listos
- Verificar principio y sopa por plato
- Impresión de comandas

---

## 5. Módulo Cajero — Punto de Venta

### 5.1 Apertura de Caja
Al iniciar sesión, el sistema verifica si hay una caja abierta:
1. Si no hay caja abierta, solicita el **monto inicial** (mínimo $1.000)
2. Ingrese el efectivo con el que inicia el turno
3. Haga clic en **Abrir Caja**
4. La caja queda registrada con fecha, hora y monto inicial

### 5.2 Búsqueda de Productos
- **Barra de búsqueda:** Escriba el nombre del plato para filtrar
- **Categorías:** Navegue por las categorías con desplazamiento horizontal
- **Atajos:** Ctrl+1 a Ctrl+9 para cambiar categorías rápidamente

### 5.3 Ver Detalle del Plato
- Haga clic en la **imagen** de cualquier producto
- Se abrirá un modal con:
  - Imagen ampliada del plato
  - Nombre y categoría
  - Descripción completa del plato
  - Precio
  - Botón "Agregar" para añadir a la orden

### 5.4 Crear una Orden
1. **Agregar productos:** Haga clic en el botón **+** de la tarjeta del producto
2. **Seleccionar cantidad:** Use los botones **+** y **−** en el panel de la orden
3. **Principio y sopa:** Para platos principales, seleccione el principio (Carne, Pollo, Pescado, Cerdo) y la sopa (Verduras, Sancocho, Lentejas) para cada unidad
4. **Notas del plato:** Escriba instrucciones especiales (ej: "sin cebolla", "bien cocido")
5. **Asignar mesa:** Ingrese el número de mesa en el campo "Mesa #"
6. **Nota general:** Escriba instrucciones adicionales para toda la orden

### 5.5 Cargos Adicionales
- **Descuento:** Ingrese un monto de descuento en pesos
- **Domicilio:** Cargo por domicilio
- **Recipiente:** Cargo por recipiente/empaque

### 5.6 Métodos de Pago
Haga clic en **Pagar** para abrir el modal de pago:

| Método | Descripción |
|--------|-------------|
| Efectivo | Pago en efectivo (calcula cambio automáticamente) |
| Tarjeta Débito | Débito directo |
| Tarjeta Crédito | Crédito |
| Transferencia | Transferencia bancaria (campo opcional de referencia) |
| QR | Pago por código QR |

- **Pago mixto:** Puede combinar hasta 5 métodos de pago diferentes
- **Cambio:** Si paga en efectivo y el monto supera el total, el sistema calcula el cambio automáticamente
- **Botón "Entregado":** Confirma que el cambio fue entregado al cliente

### 5.7 Tiquetera
- Seleccione el usuario de tiquetera del menú desplegable
- Los precios se ocultan automáticamente
- Solo se cobran domicilio y recipiente (si aplican)
- Botón "Registrar Almuerzo" para procesar sin modal de pago

### 5.8 Reimpresión de Comanda
- Botón **Reimprimir comanda de cocina** en el panel de la orden
- Reenvía la última comanda a la impresora de cocina

---

## 6. Módulo Cocina

### 6.1 Pantalla Principal
- **Cola de pedidos en tiempo real** vía WebSocket
- **Indicador de conexión:** "En vivo" (verde) / "Conectando..." / "Offline"
- **Botón Refrescar:** Actualización manual forzada

### 6.2 Filtros por Estado
| Filtro | Color | Descripción |
|--------|-------|-------------|
| Todas | — | Muestra todos los pedidos |
| Pendientes | Naranja | Pedidos nuevos sin comenzar |
| En Preparación | — | Pedidos en proceso de cocción |
| Listos | Verde | Pedidos listos para servir |

### 6.3 Tarjeta de Pedido
Cada tarjeta muestra:
- **Número de pedido** (grande y destacado)
- **Mesa** o "Para llevar"
- **Mesero** responsable
- **Tiempo transcurrido:** Reloj en vivo (verde < 5 min, ámbar 5-10 min, rojo > 10 min)
- **Notas del pedido**
- **Botón de imprimir** comanda

### 6.4 Gestión de Estados
1. **Pendiente → En Preparación:** Haga clic en "Iniciar preparación"
2. **En Preparación → Listo:** Haga clic en "Marcar como Listo"
3. **Por plato:** Haga clic en un plato individual para marcarlo como completado

### 6.5 Detalle por Plato
- Cantidad y nombre del producto
- **Principio:** Badge ámbar (ej: "Carne")
- **Sopa:** Badge naranja (ej: "Sancocho")
- Notas del plato en texto naranja

---

## 7. Módulo Administrador (Gerente)

### 7.1 Dashboard
- **Selector de fecha:** Calendario + botones rápidos (Hoy, Ayer, Anteayer)
- **KPIs principales:**
  - Ventas del día
  - Número de pedidos
  - Ticket promedio
  - Almuerzos tiquetera
  - Margen bruto ($ y %)
  - Mesas ocupadas/libres
- **KPIs financieros:**
  - Costo de ventas
  - Ingresos manuales
  - Egresos
  - Resultado neto
  - Cajas abiertas
- **Gráfico de métodos de pago:** Efectivo, tarjeta, transferencia, otros, tiquetera
- **Alertas:** Stock bajo, facturas pendientes

### 7.2 Productos
- **Lista de productos:** Código, nombre, categoría, precio
- **Crear producto:** Nombre, código (auto), precio, categoría, descripción, imagen
- **Editar producto:** Modificar cualquier campo
- **Eliminar producto:** Eliminación suave con confirmación
- **Gestión de categorías:** Crear, editar, eliminar categorías

### 7.3 Inventario
- **Tabla de inventario:** Producto, stock actual, consumido, mínimo, costo, unidad
- **Alertas de stock bajo:** Resaltado en rojo cuando stock ≤ mínimo
- **Registrar movimiento:**
  - Compra (entrada de mercancía)
  - Salida (consumo)
  - Ajuste (corrección)
- **Historial de movimientos:** Tabla cronológica con stock antes/después

### 7.4 Recetas
- **Asociar ingredientes:** Vincular productos de inventario como ingredientes de platos
- **Cantidad por ingrediente:** Especificar cuánto se necesita por preparación
- **Filtro por plato:** Ver recetas de un plato específico

### 7.5 Mesas
- **Lista de mesas:** Número, capacidad, estado
- **Crear/editar mesa:** Número y capacidad
- **Eliminar mesa:** Con confirmación

### 7.6 Personal
- **Lista de usuarios:** Nombre, correo, rol, estado activo/inactivo
- **Crear usuario:** Nombre, correo, contraseña, rol (Cajero/Cocinero/Administrador)
- **Editar usuario:** Cambiar nombre, rol, contraseña
- **Activar/desactivar:** Habilitar o inhabilitar usuario sin eliminar
- **Eliminar usuario:** Eliminación permanente

### 7.7 Configuración
- **Datos del negocio:** Nombre, NIT, dirección, teléfono, propina sugerida, prefijo de factura
- **Logo:** Subir logo para marca de agua en recibos
- **Principios y sopas:** Listas separadas por comas para los selects del cajero
- **Impresora de cocina:** Dirección IP y puerto de la impresora de red
- **Impresora de recibos:** Selección de impresora del sistema, prueba de impresión

### 7.8 Reportes (Dentro del Panel Admin)
1. **Reporte Diario:** Resumen térmico imprimible con totales por cajero y productos
2. **Reportes Avanzados:**
   - Rentabilidad por producto
   - Ventas por hora
   - Categoría × Método de pago
   - Varianza de recetas
3. **Notas de crédito:** Historial de facturas anuladas
4. **Historial de caja:** Registros de apertura/cierre con detalle
5. **Auditoría:** Log de todas las acciones del sistema

---

## 8. Gestión de Mesas

### 8.1 Mapa Visual
- Cuadrícula responsiva de tarjetas de mesa
- **Colores por estado:**
  - Libre → Gris
  - Ocupada → Naranja
  - Reservada → Dorado oscuro
  - Pendiente de pago → Azul
  - En limpieza → Amarillo
  - Fuera de servicio → Gris oscuro

### 8.2 Acciones por Mesa
- **Cambiar estado:** Menú desplegable en cada tarjeta
- **Abrir mesa:** Botón que redirige al punto de venta con la mesa preseleccionada
- **Unir mesas:** Modal para combinar dos mesas en una sola orden

---

## 9. Reportes

### 9.1 Reporte de Ventas (`/reports`)
- **Resumen del día:** Total de ventas, pedidos, ticket promedio
- **Ventas por cajero:** Nombre, cantidad de pedidos, total
- **Top productos:** Los 5 más vendidos
- **Órdenes recientes:** Últimos 10 pedidos con estado
- **Desglose de pagos:** Efectivo, tarjeta, transferencia, otros, tiquetera
- **Filtro por fecha:** Calendario para seleccionar fecha
- **Exportar a Excel:** Botón para descargar archivo .xlsx mensual
- **Imprimir reporte:** Impresión térmica nativa (Tauri) o ventana del navegador

### 9.2 Reportes Avanzados (Panel Admin)
- **Rentabilidad de productos:** Análisis de margen por plato
- **Ventas por hora:** Distribución horaria de ventas
- **Categoría × Pago:** Tabla cruzada de categorías vs métodos de pago
- **Varianza de recetas:** Comparación de costos teóricos vs reales

---

## 10. Sistema de Tiquetera

### 10.1 Gestión de Usuarios
- **Crear usuario:** Nombre, documento, cuota mensual, almuerzos incluidos, precio máximo por almuerzo, fechas de vigencia
- **Editar usuario:** Modificar cualquier campo
- **Renovar plan:** Restablece almuerzos consumidos a 0
- **Eliminar usuario:** Con confirmación

### 10.2 Tarjeta de Usuario
- Nombre y número de documento
- Almuerzos: usados / total, restantes
- Precio máximo cubierto por almuerzo
- Cuota mensual
- Estado: Activo / Inactivo / Vencido
- Fechas de vigencia

### 10.3 Uso en el Punto de Venta
1. Seleccione el usuario de tiquetera
2. Los precios se ocultan
3. Solo se cobran domicilio y recipiente
4. Si el plato supera el precio máximo, se cobra la diferencia
5. Haga clic en "Registrar Almuerzo" para procesar

---

## 11. Facturación

### 11.1 Datos del Cliente (Al facturar)
- Nombre / Razón social
- Tipo de documento: CC, NIT, CE, Pasaporte, Otro
- Número de documento
- Correo electrónico (opcional)
- Teléfono (opcional)
- Dirección (opcional)

### 11.2 Gestión de Facturas (`/cajero/invoices`)
- **Buscar:** Por número de factura, nombre del cliente o NIT
- **Filtrar por estado:** Emitida, Pendiente, Rechazada, Anulada
- **Ordenar:** Por fecha, total, nombre, número de factura
- **Rango de fecha:** Hoy, Ayer, Todos, o rango personalizado
- **Anular factura:** Seleccionar motivo, se genera nota de crédito

### 11.3 Recibo (`/recibo`)
- Vista detallada del recibo/factura
- Datos del negocio con logo de marca de agua
- Lista de productos con cantidades y precios
- Subtotal, descuentos, cargos, IVA, total
- Desglose de pago
- Botón de reimprimir

---

## 12. Impresoras

### 12.1 Impresora de Recibos (USB)
1. Vaya a **Configuración** → **Impresora de Recibos**
2. Haga clic en **Seleccionar Impresora**
3. Elija la impresora del sistema
4. Haga clic en **Probar** para verificar conexión
5. Haga clic en **Guardar**

### 12.2 Impresora de Cocina (Red)
1. Vaya a **Configuración** → **Impresora de Cocina**
2. Ingrese la **dirección IP** de la impresora (ej: 192.168.1.100)
3. Ingrese el **puerto** (por defecto: 9100)
4. Haga clic en **Probar** para verificar conexión
5. Haga clic en **Guardar**

### 12.3 Comanda de Cocina
- Se imprime automáticamente al procesar un pago
- Incluye: información del negocio, número de pedido, mesa, cliente, notas, platos con principio/sopa
- Botón de reimprimir disponible en el punto de venta

---

## 13. Modo Offline y Sincronización

### 13.1 Modo Offline
- Cuando el servidor local no está disponible, la app entra en modo offline
- **Solo pagos en efectivo** están disponibles
- Los pedidos se guardan localmente (IndexedDB)
- Banner amber mostrando "Modo offline"

### 13.2 Sincronización
- Al reconectarse, los datos pendientes se sincronizan automáticamente
- Banner verde "Conectado al servidor local" con botón "Sincronizar ahora"
- Cola de sincronización visible con progreso

### 13.3 Resolución de Conflictos
- Al iniciar sesión, si hay elementos de sincronización fallidos:
  - **Reintentar:** Intenta sincronizar nuevamente
  - **Descartar:** Elimina los cambios pendientes

---

## 14. Caja — Apertura y Cierre

### 14.1 Apertura
1. Ingrese el monto inicial (mínimo $1.000)
2. Haga clic en **Abrir Caja**
3. La caja queda registrada con timestamp

### 14.2 Durante el Turno
- **Ingresos manuales:** Registre dinero extra recibido (recarga de caja, etc.)
- **Egresos manuales:** Registre dinero retirado (pago a proveedor, etc.)
- **Cada movimiento incluye:** Monto y descripción
- **Tiempo abierto:** Se muestra en la parte superior

### 14.3 Alerta de Caja Abierta +24h
- Si la caja lleva más de 24 horas abierta:
  - **Banner amber** en el punto de venta con botón "Cerrar ahora"
  - **Notificación nativa** del escritorio (solo una vez por sesión)
  - **Recomendación:** Cerrar la caja y abrir una nueva

### 14.4 Cierre
1. Haga clic en **Ir al Cierre** o navegue a `/dashboard/caja`
2. Revise el resumen:
   - Monto inicial
   - Ventas del turno
   - Ingresos manuales
   - Egresos
   - Monto esperado
3. Ingrese el **monto contado** (dinero físico en caja)
4. El sistema calcula automáticamente:
   - **Caja cuadrada** (diferencia = $0)
   - **Sobrante** (hay dinero de más)
   - **Faltante** (hay dinero de menos)
5. Agregue observaciones (opcional)
6. Haga clic en **Confirmar Cierre de Caja**
7. Las mesas se liberan automáticamente para el próximo turno

---

## 15. Atajos de Teclado

### En el Punto de Venta
| Atajo | Acción |
|-------|--------|
| Ctrl + 1-9 | Cambiar a categoría 1-9 |
| Ctrl + Shift + 1-6 | Cambiar a categoría 10-15 |
| Enter (sin items) | Sin acción |
| Enter (con items) | Abrir modal de pago |
| Escape | Cerrar modales/búsqueda |

### Búsqueda de Productos
| Tecla | Acción |
|-------|--------|
| Flecha Arriba | Mover selección hacia arriba |
| Flecha Abajo | Mover selección hacia abajo |
| Enter | Seleccionar producto resaltado |
| Escape | Cerrar dropdown de búsqueda |

### En el Modal de Pago
| Tecla | Acción |
|-------|--------|
| Enter | Confirmar pago |

### En el Cierre de Caja
| Tecla | Acción |
|-------|--------|
| Enter | Confirmar cierre (si hay monto ingreado) |

---

## 16. Preguntas Frecuentes

### ¿Qué hago si se corta la luz?
- Al reiniciar la app, el sistema detecta automáticamente cajas abiertas y pedidos pendientes
- Si la caja estaba abierta más de 24 horas, se recomienda cerrarla manualmente
- Los datos se mantienen en la base de datos local

### ¿Cómo conecto la impresora de cocina?
1. Conecte la impresora a la red (Ethernet)
2. Asigne una IP estática a la impresora
3. En Configuración del admin, ingrese la IP y puerto (9100 por defecto)
4. Haga clic en "Probar" para verificar

### ¿Puedo usar el sistema sin internet?
- Sí, el sistema funciona en modo offline
- Solo acepta pagos en efectivo
- Los datos se sincronizan automáticamente al reconectarse

### ¿Cómo anulo una factura?
1. Vaya a Facturas (`/cajero/invoices`)
2. Busque la factura
3. Haga clic en el botón **X** (anular)
4. Ingrese el motivo de anulación
5. Se genera automáticamente una nota de crédito

### ¿Cómo registro un descuento?
- En el panel de la orden, ingrese el monto del descuento en el campo "Descuento"
- El descuento se refleja en el total de la orden

### ¿Cómo cambio la impresora predeterminada?
1. Vaya a Configuración
2. En "Impresora de Recibos", haga clic en "Seleccionar Impresora"
3. Elija la nueva impresora
4. Haga clic en "Probar" y luego "Guardar"

---

**Desarrollado por DOSBIT Ingeniería de Software**
© 2026 DOSBIT. Todos los derechos reservados.
