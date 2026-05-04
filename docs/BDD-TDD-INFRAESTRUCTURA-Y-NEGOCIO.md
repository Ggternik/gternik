# Gternik — Documento BDD + TDD (Negocio e Infraestructura)

Este documento resume **qué estamos construyendo (negocio / BDD)** y **cómo está implementado y operado (técnico / TDD)** en el repositorio `Gternik`.

> Nota sobre nombres: acá “BDD” se usa como **Business Design / Behavior** (visión, alcance, flujos). “TDD” se usa como **Technical Design** (arquitectura, datos, APIs, despliegue). No implica que el repo tenga aún una suite de tests automatizados tipo TDD de desarrollo.

---

## 1) Resumen ejecutivo (1 párrafo)

`Gternik` es un **asistente web** con backend en **Node + Express**, motor de lenguaje **NLP.js** (español) y persistencia opcional en **PostgreSQL**. El proyecto evolucionó de un demo “asistente municipal” hacia una base **multi-tenant** con **admin mínimo**, **captura de leads**, **handoff por email**, **dashboard de métricas** y una **landing** orientada a producto.

---

## 2) BDD — Negocio, propuesta y alcance

### 2.1 Problema

Las pymes necesitan atención inicial (preguntas frecuentes, derivación a humano, captación de leads) sin montar un call center ni un stack complejo.

### 2.2 Propuesta de valor

- **Respuestas consistentes** 24/7 para consultas repetitivas.
- **Contexto por negocio** (multi-tenant) para aislar datos y métricas.
- **Captura de leads** desde el widget.
- **Handoff** a un canal humano (email en el MVP).
- **Visibilidad operativa** (dashboard con intents frecuentes y señales de “no entendido”).

### 2.3 Personas

- **Visitante del sitio**: hace preguntas y puede dejar datos.
- **Admin del tenant**: configura FAQs (knowledge), revisa métricas y leads.
- **Operador humano** (fuera del sistema): recibe email o contacta por WhatsApp (URL guardada; automatización futura).

### 2.4 Unidades de negocio (tenant)

Un **tenant** representa un cliente/empresa:

- `tenant_key`: identificador estable (ej. `default`, `clinica-xyz`).
- `display_name`: nombre visible.
- `status`: `active` / otros (preparado para deshabilitar tenants).

### 2.5 Flujos principales (comportamiento)

#### A) Chat

1. El visitante escribe un mensaje.
2. El backend clasifica con NLP y responde.
3. Si hay PostgreSQL, se registran **mensajes** y se mantiene una **conversación** por `conversationId` cuando el cliente lo reenvía.

#### B) Lead

1. El visitante completa datos mínimos (nombre/email/teléfono).
2. Se guarda `lead` asociado al tenant (y opcionalmente a una conversación).
3. Si hay SMTP + `handoff_email`, se envía un email al operador.

#### C) Admin

1. Un admin autenticado con `ADMIN_TOKEN` gestiona `knowledge_items` y handoff del tenant.

### 2.6 Alcance actual vs próximo

**Hoy (MVP técnico + MVP SaaS parcial)**

- Multi-tenant + trazabilidad de conversaciones/mensajes.
- Admin de `knowledge_items` (persistencia lista; el motor NLP principal sigue siendo `corpus.json` + enriquecimiento SQL para intents específicos del demo).
- Leads + email handoff.
- Dashboard básico.

**Próximo (producto)**

- Conectar `knowledge_items` al motor de respuesta (RAG / retrieval / reglas).
- Auth real (usuarios/roles), auditoría, multi-ambiente, billing, etc.

### 2.7 Ejemplos BDD (Gherkin) — referencia

#### Chat feliz

```gherkin
Dado un tenant activo "default"
Cuando el visitante envía "gracias"
Entonces el sistema responde con agradecimiento
Y si hay base de datos, se registran mensajes de usuario y asistente
```

#### Lead + handoff

```gherkin
Dado un tenant con handoff_email configurado
Y SMTP configurado en el servidor
Cuando el visitante envía un lead con email válido
Entonces el lead queda guardado
Y se intenta enviar un email de notificación
```

---

## 3) TDD — Arquitectura y componentes

### 3.1 Stack

- **Runtime**: Node.js
- **Web**: Express + `express.static` para `public/`
- **NLP**: `@nlpjs/basic` + `@nlpjs/lang-es`
- **DB**: PostgreSQL vía `pg` (pool)
- **Email**: `nodemailer` (SMTP)
- **Config**: `dotenv` + lectura robusta de `DATABASE_URL` en `server.js`

### 3.2 Layout del repo (alto nivel)

- `server.js`: servidor HTTP, rutas, orquestación de chat/admin/dashboard/leads.
- `database.js`: pool + queries + métricas + CRUD admin de knowledge.
- `dbUrl.js`: parseo de `DATABASE_URL` tolerante a passwords con caracteres conflictivos para parsers URL.
- `handoff.js`: creación de transport SMTP y envío de email de lead.
- `corpus.json`: corpus NLP (demo).
- `sql/schema.sql`, `sql/seed.sql`: esquema y datos iniciales.
- `scripts/run-sql.js`: aplicar schema/seed desde Node.
- `public/`: landing + widget + admin UI + dashboard UI.

### 3.3 Modelo de despliegue (MVP)

Un solo proceso Node sirve:

- API JSON (`/chat`, `/leads`, `/admin/*`, `/health`)
- UI estática (`/` desde `public/index.html`)

**Implicancia**: escalar horizontalmente requiere sticky sessions o externalizar sesiones; hoy el MVP es single-instance.

### 3.4 Multi-tenant: resolución de `tenantKey`

Se acepta `tenantKey` por:

- body JSON (`tenantKey`)
- query (`tenantKey`)
- header (`x-tenant-key`)

Si no existe o no aplica, hay fallback a tenant `default` (si está activo en DB).

### 3.5 Persistencia y trazabilidad

**Conversación**

- Se crea una conversación nueva salvo que el cliente envíe `conversationId` válido para ese tenant.
- `touchConversation` actualiza `updated_at` al reutilizar.

**Mensajes**

- Se guarda el texto del usuario.
- Se guarda respuesta del asistente con `intent_slug` y `score` (confidence) cuando aplica.

### 3.6 Motor de respuesta (estado actual)

- **NLP.js** entrena al iniciar con `corpus.json` (puede tardar segundos).
- **Enriquecimiento SQL** para intents puntuales del demo (`lugares_publicos`, `tramites_publicos`) vía `enrichStructuredFromDb`.

**Importante para roadmap**: `knowledge_items` existe y se administra, pero **aún no reemplaza** al corpus como fuente principal de intents/respuestas.

---

## 4) TDD — Base de datos (modelo lógico)

### 4.1 Tablas SaaS

- **`tenants`**: clientes + `handoff_email` + `handoff_whatsapp_url`.
- **`knowledge_items`**: contenido por tenant (FAQ/doc/policy) con `active`.
- **`conversations`**: sesiones por tenant/canal.
- **`messages`**: mensajes por conversación (user/assistant/system).
- **`leads`**: leads por tenant (opcionalmente ligados a conversación).

### 4.2 Tablas “demo municipal” (legacy del prototipo)

- **`lugares_publicos`**: datos dinámicos por `intent_slug` (ej. hospital).
- **`tramites_publicos`**: pasos/documentos por `intent_slug`.

Estas tablas coexisten con el modelo SaaS: sirven como ejemplo de “contenido dinámico por intención”.

### 4.3 Índices

Ver `sql/schema.sql`: índices por `tenant_id`, `created_at`, `active`, etc.

---

## 5) TDD — API (contratos)

> Salvo `/health`, el resto asume JSON `Content-Type: application/json` cuando corresponde.

### 5.1 Público

- **`GET /health`**
  - Estado del proceso + `database.ok` si hay pool.

- **`POST /chat`**
  - Body:
    - `message` o `text` (string)
    - `tenantKey` (opcional)
    - `conversationId` (opcional, numérico)
    - `visitorId` / `visitorName` / `visitorEmail` (opcional)
  - Respuesta incluye `intent`, `score`, `answer`, `structured`, `entities`, `tenant`, `conversationId`.

- **`POST /leads`**
  - Body:
    - `tenantKey` (opcional)
    - `conversationId` (opcional)
    - `name` / `email` / `phone` / `note` (strings; al menos uno de nombre/email/teléfono)
  - Respuesta incluye `lead`, `tenant`, `handoff.email` (boolean si se envió).

### 5.2 Admin (protegido)

Header requerido:

- `x-admin-token: <ADMIN_TOKEN>`

Endpoints:

- **`GET /admin/knowledge?tenantKey=...&includeInactive=true|false`**
- **`POST /admin/knowledge`**
- **`PUT /admin/knowledge/:id`**
- **`PUT /admin/tenant-handoff`**
  - Body: `handoffEmail`, `handoffWhatsappUrl`

Dashboard:

- **`GET /admin/dashboard/overview?tenantKey=...&days=30&...`**
  - Agrega métricas + tablas auxiliares (ver implementación en `database.js`).

### 5.3 UI estática

- `/` → `public/index.html` (landing + widget real)
- `/admin.html`
- `/dashboard.html`

---

## 6) TDD — Configuración y secretos

### 6.1 Archivo `.env` (local)

Plantilla: `env.example`.

Variables clave:

- **`DATABASE_URL`**: conexión Postgres.
  - Si el password contiene `#`, el servidor intenta cargar la línea de forma literal (ver `server.js`).
- **`ADMIN_TOKEN`**: token para endpoints `/admin/*` y dashboard.
- **`PORT`**: puerto HTTP (default 3000).
- **SMTP** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`): habilita email de handoff.

### 6.2 Política de secretos

- No commitear `.env`.
- Rotar `ADMIN_TOKEN` si se filtra.
- Para producción: preferir secret manager / variables del proveedor cloud.

---

## 7) Operación (runbook corto)

### 7.1 Instalar dependencias

```bash
npm install
```

### 7.2 Crear DB + aplicar SQL

Opción recomendada (script del repo):

```bash
node scripts/run-sql.js
```

### 7.3 Levantar servidor

```bash
npm start
```

### 7.4 Smoke tests manuales

- `GET /health` → `database.ok: true`
- Abrir `/` y enviar un mensaje
- Abrir `/admin.html` y crear un `knowledge_item`
- Abrir `/dashboard.html` y verificar métricas
- Enviar lead y verificar:
  - fila en `leads`
  - email (si SMTP + `handoff_email`)

---

## 8) Observabilidad y calidad (MVP)

### 8.1 Logs

Hoy se usa `console.log` / `console.error` para:

- estado de DB/SMTP al boot
- errores de handoff

### 8.2 Tests automatizados

No hay suite formal aún. Recomendación:

- tests de contrato para `/chat`, `/leads`, `/admin/*` con DB embebida o contenedor ephemeral
- tests del parser `dbUrl.js` con casos de passwords “raros”

---

## 9) Riesgos y decisiones conocidas

- **NLP training al boot**: aumenta cold start; eventualmente persistir modelo o cachear.
- **Admin token compartido**: simple para MVP; reemplazar por auth real.
- **Heurística de “no entendidos” en dashboard**: útil, pero no reemplaza logging estructurado por turno.
- **`knowledge_items` sin retrieval**: preparado a nivel datos; falta conectar al motor.

---

## 10) Mapa de “pasos” del proyecto (historial útil)

- **Paso 1**: modelo multi-tenant + mensajería base.
- **Paso 2**: admin mínimo (`knowledge_items` + handoff config).
- **Paso 3**: leads + email handoff.
- **Paso 4**: dashboard MVP + mejoras de conversación para métricas.

---

## 11) Glosario rápido

- **Tenant**: empresa/cliente aislado lógicamente por `tenant_id`.
- **Intent**: etiqueta de intención del NLP (puede ser `None`).
- **Structured**: payload JSON asociado a respuestas enriquecidas (UI lo usa).
- **Handoff**: pasar el caso a un humano (email en MVP).
