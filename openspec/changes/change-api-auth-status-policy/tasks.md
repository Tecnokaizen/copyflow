## 1. Inventario

- [ ] 1.1 Clasificar las 79 rutas (24 con `requireCurrentAccess`, 55 con `getCurrentContext`) por tipo de fallo que devuelven hoy
- [ ] 1.2 Decidir en cada ruta si procede 404 (protección de existencia) y listar las excepciones públicas

## 2. Guarda común

- [ ] 2.1 Extender `requireCurrentAccess` para devolver 401, 403, 404 y 503 según AUTH-01
- [ ] 2.2 Test unitario de la guarda con los cuatro casos (AUTH-01)

## 3. Migración por lotes (cada lote exige autorización expresa)

- [ ] 3.1 Lote 1: rutas de equipo e invitaciones
- [ ] 3.2 Lote 2: rutas de pedidos y presupuestos
- [ ] 3.3 Lote 3: resto de rutas
- [ ] 3.4 Actualizar los tests HTTP de cada ruta migrada

## 4. Vigilancia

- [ ] 4.1 Test de CI que exija la guarda común en toda ruta con sesión (AUTH-07), coordinado con `add-route-guard-behavior-test`
- [ ] 4.2 Actualizar la matriz de `auth-session` y cerrar OQ-34
