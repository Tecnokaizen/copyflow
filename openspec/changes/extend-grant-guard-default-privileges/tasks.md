## 1. Regla del guard

- [ ] 1.1 Extender la regla `public-grant` de `ci/release-gate/migration-guard.ts` a `ALTER DEFAULT PRIVILEGES … GRANT … TO anon|public` y a `GRANT REFERENCES|TRIGGER|MAINTAIN … TO anon|public`

## 2. Pruebas

- [ ] 2.1 En `ci/release-gate/migration-guard.test.ts`: caso con default privileges hacia `anon` rechazado (OPS-02)
- [ ] 2.2 Caso con excepción motivada aceptado y caso sin motivo rechazado (OPS-02)
- [ ] 2.3 Comprobar que las migraciones existentes no producen hallazgos nuevos (el guard solo escanea ficheros añadidos)
