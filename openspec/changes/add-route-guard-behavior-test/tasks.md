## 1. Prueba de comportamiento

- [ ] 1.1 Diseñar el análisis (AST de TypeScript) de cada handler exportado: llamada a la guarda y uso de su resultado
- [ ] 1.2 Añadir `ci/release-gate/api-route-guards-behavior.test.ts` con la allowlist de excepciones públicas existente

## 2. Resultados

- [ ] 2.1 Ejecutar la prueba sobre `main` y registrar cada incumplimiento como pregunta abierta, sin corregir rutas en este change
- [ ] 2.2 Incluir la prueba en el job App del Release gate

## 3. Pruebas

- [ ] 3.1 Casos mínimos: guarda sin usar su resultado, método sin guarda, ruta pública justificada (SCY-09)
