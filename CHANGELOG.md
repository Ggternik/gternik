# Changelog

Todos los cambios notables del proyecto **Gternik** se documentan en este archivo.

El formato está inspirado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.0.0/).

## [Unreleased]

### Añadido

- **Multi-tenant (Paso 1)**: tablas `tenants`, `knowledge_items`, `conversations`, `messages`, `leads` + seed de tenant `default`.
- **Admin mínimo (Paso 2)**: endpoints protegidos por `ADMIN_TOKEN` (`x-admin-token`) para `knowledge_items` y configuración de handoff por tenant.
  - `GET /admin/knowledge`
  - `POST /admin/knowledge`
  - `PUT /admin/knowledge/:id`
  - `PUT /admin/tenant-handoff`
- **Leads + handoff (Paso 3)**: `POST /leads` y envío de email con `nodemailer` cuando SMTP está configurado.
- **Dashboard (Paso 4 MVP)**: `GET /admin/dashboard/overview` + UI `public/dashboard.html`.
- **Utilidades**: `scripts/run-sql.js` para aplicar `sql/schema.sql` y `sql/seed.sql` desde Node.
- **Dependencias**: `dotenv`, `nodemailer`.

### Cambiado

- **Landing pública**: `public/index.html` + `public/styles.css` rediseñados con estética SaaS (navbar/hero/features) manteniendo el widget real.
- **Chat**: el widget real queda **flotante** en la esquina inferior derecha; se removió el chat decorativo superpuesto al mock del dashboard.

### Corregido

- **PostgreSQL `DATABASE_URL`**: parsing tolerante a passwords con caracteres problemáticos para parsers URL estándar (p.ej. `#`) vía `dbUrl.js`.
- **Carga de `.env`**: lectura explícita de `DATABASE_URL` para evitar truncamientos por comentarios de `dotenv` cuando hay `#` en la contraseña.

### Notas

- **Chat**: reutilización de `conversationId` cuando el cliente lo envía, para métricas de conversación más realistas.

## [0.1.0] — 2026-05-02

Primera versión funcional del asistente municipal (NLP + PostgreSQL + widget web).

### Añadido

- **`corpus.json`**: corpus NLP.js en español (`locale: es`) con intenciones `salud.hospital`, `salud.dolor_abdominal`, `tramites.licencia`, `tramites.turno`, `smalltalk.gracias`; utterances de ejemplo y respuestas con **`opts`** estructurados (`schemaVersion`, `responseType`, `payload`, acciones, etc.).
- **`server.js`**: servidor **Express** que arranca **NLP.js** (`@nlpjs/basic` + **`LangEs`**), carga el corpus, **entrena** al inicio y expone:
  - **`POST /chat`**: cuerpo `{ "message": "..." }` o `{ "text": "..." }`; respuesta JSON con `intent`, `score`, `answer`, `structured`, `entities`, `locale`.
  - **`GET /health`**: estado del servicio y, si hay pool de BD, `database.ok`.
  - **`express.static`** sobre **`public/`** para servir la interfaz en **`/`** (mismo origen que la API).
  - Cierre ordenado del pool PostgreSQL en **SIGINT** / **SIGTERM**.
- **`package.json`**: dependencias `express`, `cors`, `pg`, `@nlpjs/basic`, `@nlpjs/lang-es`; script **`npm start`** → `node server.js`.
- **PostgreSQL**:
  - **`sql/schema.sql`**: tablas `lugares_publicos` y `tramites_publicos` (incluye índices parciales por `activo`).
  - **`sql/seed.sql`**: datos de ejemplo para hospital y trámites (reemplazables por datos reales).
- **`database.js`**: pool **`pg`** según `DATABASE_URL` o variables `PG*`; funciones de consulta por intención y **`enrichStructuredFromDb`** para fusionar filas de BD en el objeto `structured` devuelto al cliente.
- **Interfaz web (Fase 3)**:
  - **`public/index.html`**: widget de chat flotante (área de mensajes, campo de texto, botón Enviar, minimizar).
  - **`public/styles.css`**: diseño institucional claro y **responsive** (chat a pantalla completa en viewport estrecho).
  - **`public/script.js`**: envío con **`fetch('/chat')`** e inyección dinámica de mensajes y detalles del `payload` cuando existen.
- **`env.example`**: plantilla de variables para conectar a PostgreSQL sin commitear secretos.
- **`.gitignore`**: exclusión de `node_modules`, `.env`, logs y artefactos típicos para publicar el repo con seguridad.

### Notas

- La primera carga ejecuta **entrenamiento NLP** al iniciar (puede tardar unos segundos).
- Sin variables de entorno de PostgreSQL, el chat funciona solo con corpus; con **`DATABASE_URL`** (o `PG*`), las respuestas se **enriquecen** desde las tablas cuando la intención coincide.
