# Plan de Mejoras - ConectorWeb

> **Versión:** 1.0  
> **Fecha:** 2025-12-08  
> **Estado:** Borrador para revisión

---

## 🎯 Objetivos Generales

| Objetivo | Métrica de Éxito |
|----------|------------------|
| **Seguridad** | 0 vulnerabilidades críticas/altas en auditoría |
| **Mantenibilidad** | Cobertura tests > 80%, TypeScript strict mode |
| **Escalabilidad** | Soporte 50+ empresas, 200+ cajas concurrentes |
| **DX (Developer Experience)** | Build < 30s, hot reload, debugging fácil |
| **UX (User Experience)** | LCP < 2.5s, TTI < 3s, 100% accesible (WCAG AA) |

---

## 📅 Fases del Plan

### 🔴 FASE 0: Crítica - Seguridad (Semana 1-2)
*Bloqueante para cualquier deploy a producción*

| # | Tarea | Archivos Afectados | Esfuerzo | Riesgo |
|---|-------|-------------------|----------|--------|
| 0.1 | **Hash passwords con bcrypt** | `src/routes/auth.js`, `empresas.json` (migración) | 4h | Alto |
| 0.2 | **Parametrizar TODAS las queries SQL** | `src/routes/*.js`, `src/db/hfsql.js` | 16h | Crítico |
| 0.3 | **Eliminar defaults hardcodeados** (JWT_SECRET, ADMIN_CONFIG_PASSWORD) | `src/index.js`, `src/middleware/auth.js`, `src/routes/auth.js`, `.env.example` | 2h | Alto |
| 0.4 | **Restringir CORS a origen explícito** | `src/index.js`, `.env.example` | 1h | Medio |
| 0.5 | **Habilitar CSP + eliminar onclick inline** | `src/index.js`, `public/index.html` | 8h | Alto |
| 0.6 | **Rate limit en /api/admin/actualizar + auditoría** | `src/index.js`, `src/updater.js` | 4h | Alto |
| 0.7 | **Validación de entrada con Zod** (login, todas las rutas POST/PUT) | `src/routes/*.js`, `package.json` | 8h | Medio |

**Entregable:** Commit `security/fase0-hardening` + checklist verificación manual

---

### 🟠 FASE 1: Backend - Fundamentos Sólidos (Semana 3-5)

#### 1.1 Connection Pool Robusto
| # | Tarea | Detalle |
|---|-------|---------|
| 1.1.1 | Fix race condition en `getConnection` | Memoización con `pendingConnections` Map |
| 1.1.2 | Health check automático (`ping` antes de reusar) | Cada N requests o cada T minutos |
| 1.1.3 | Timeouts: idle (5min), max lifetime (30min), acquire (10s) | Configurable vía env |
| 1.1.4 | Pool size máximo por empresa | Default: 5, configurable |
| 1.1.5 | Graceful shutdown (cerrar pools en SIGTERM) | `process.on('SIGTERM')` |

#### 1.2 Arquitectura y Patrones
| # | Tarea | Detalle |
|---|-------|---------|
| 1.2.1 | **Repository Pattern** para acceso a datos | `src/repositories/` - aislar SQL de rutas |
| 1.2.2 | **Service Layer** para lógica de negocio | `src/services/` - separar de controllers |
| 1.2.3 | **Error handling centralizado** | Clases `AppError`, `ValidationError`, `NotFoundError`, handler global |
| 1.2.4 | **Request/Response DTOs** con Zod | Validación + transformación + tipado |
| 1.2.5 | **API Versioning** → `/api/v1/` | Mantener `/api/` como alias temporal |

#### 1.3 Observabilidad
| # | Tarea | Herramienta |
|---|-------|-------------|
| 1.3.1 | Logging estructurado JSON | `pino` + `pino-pretty` dev |
| 1.3.2 | Request ID correlation | Middleware `cls-rtracer` o custom |
| 1.3.3 | Métricas Prometheus | `/metrics` endpoint |
| 1.3.4 | Health checks profundos | `/health/ready`, `/health/live` |

#### 1.4 Testing Backend
| # | Tarea | Cobertura Objetivo |
|---|-------|-------------------|
| 1.4.1 | Setup Jest + Supertest + Testcontainers (ODBC mock) | - |
| 1.4.2 | Tests unitarios: repositories, services, utils | > 80% |
| 1.4.3 | Tests integración: auth, articulos, reporteIva, notasInventario | Happy paths + edge cases |
| 1.4.4 | Tests contratos API (schema response) | Todas las rutas públicas |
| 1.4.5 | CI: lint + typecheck + test en cada PR | GitHub Actions |

---

### 🟡 FASE 2: Frontend - Modernización (Semana 6-9)

#### 2.1 Migración a Build System + TypeScript
| # | Tarea | Detalle |
|---|-------|---------|
| 2.1.1 | **Vite + TypeScript + ESLint + Prettier** | `package.json`, `vite.config.ts`, `tsconfig.json` |
| 2.1.2 | Split `index.html` → `index.html` + `src/main.ts` + componentes | Ver estructura propuesta abajo |
| 2.1.3 | **Router SPA** (hash-based o history) | `wouter` o `navigo` (ligero) |
| 2.1.4 | **State Management** simple | `@preact/signals` o `nanostores` |
| 2.1.5 | Componentes UI reutilizables | `Button`, `Modal`, `Table`, `Form`, `Select`, `Toast` |

#### 2.2 Estructura Propuesta Frontend
```
public/
├── index.html              # Entry point (mínimo)
├── manifest.webmanifest
├── sw.js
└── assets/                 # Imágenes, fonts, etc.

src/
├── main.ts                 # Bootstrap app
├── app/
│   ├── App.ts              # Root component + router
│   ├── routes.ts           # Definición rutas
│   └── layout/
│       ├── Shell.ts        # Sidebar + Topbar + Outlet
│       ├── Sidebar.ts
│       └── Topbar.ts
├── features/               # Un directorio por módulo
│   ├── dashboard/
│   ├── articulos/
│   ├── cambio-precio/
│   ├── forma-pago/
│   ├── ventas-ubicacion/
│   ├── ubicaciones/
│   ├── reporte-iva/
│   ├── gastos/
│   ├── notas-inventario/
│   ├── cierre/
│   ├── tablas/
│   ├── cartera/
│   ├── facturas/
│   ├── compras-proveedor/
│   ├── auditoria/
│   ├── config/
│   └── chat/
├── shared/
│   ├── components/         # UI primitives
│   ├── hooks/              # useAuth, useApi, useDebounce, etc.
│   ├── utils/              # formatters, validators, date helpers
│   ├── api/                # Cliente API tipado (openapi-ts o manual)
│   ├── styles/             # CSS variables, reset, utilities
│   └── types/              # Tipos compartidos (DTOs, enums)
└── styles/
    ├── globals.css         # Import en main.ts
    ├── variables.css       # Design tokens (colors, spacing, radius)
    └── components.css      # Estilos componentes shared
```

#### 2.3 Mejoras UX/UI por Módulo
| Módulo | Mejora Prioritaria |
|--------|-------------------|
| **Login** | Remember me, biometric hint, mejor feedback errores |
| **Dashboard** | Widgets configurables, drag-drop, persist layout |
| **Artículos** | Virtual scrolling (10k+ rows), inline edit, bulk actions |
| **Cambio Precio** | Historial cambios, undo, scan-to-action fluido |
| **Forma Pago** | Autocomplete facturas, validación visual antes de guardar |
| **Ventas Ubicación** | Date picker range preset (hoy, semana, mes), export CSV/Excel |
| **Ubicaciones** | Drag-drop reordenar, búsqueda fuzzy |
| **Reporte IVA** | Preview antes de exportar, plantillas contables |
| **Gastos** | Adjuntar comprobante (foto/PDF), categorías jerárquicas |
| **Notas Inventario** | **Rediseño completo** - wizard steps, validación línea a línea, preview impresión |
| **Cierre Diario** | Comparativa visual vs día anterior, alertas desviaciones |
| **Tablas BD** | Schema explorer, foreign key navigation, query builder visual |
| **Cartera** | Aging report, recordatorio vencimientos, export cobranza |
| **Facturas** | Vista detalle expandible, reimpresión, anulación con motivo |
| **Compras Proveedor** | Matching automático OC-Nota, dashboard proveedores |
| **Auditoría** | Filtros avanzados, timeline visual, export forense |
| **Config ODBC** | Test connection button, backup/restore config, env sync |
| **Chat** | WebSocket real-time, threads, notificaciones push |

#### 2.4 Accesibilidad (WCAG 2.1 AA)
| # | Tarea |
|---|-------|
| 2.4.1 | Semantic HTML: landmarks, headings hierarchy, labels |
| 2.4.2 | Focus management: visible focus, trap en modales, skip links |
| 2.4.3 | Contraste: ratio 4.5:1 normal, 3:1 large text |
| 2.4.4 | Keyboard navigation: todos los controles alcanzables |
| 2.4.5 | ARIA: live regions para toasts/alertas, roles correctos |
| 2.4.6 | Responsive: 320px mínimo, zoom 200% sin scroll horizontal |

#### 2.5 Performance Frontend
| # | Tarea | Target |
|---|-------|--------|
| 2.5.1 | Code splitting por feature (lazy load) | Chunk < 50KB gzip |
| 2.5.2 | Virtual scrolling tablas grandes | `@tanstack/virtual` |
| 2.5.3 | Image optimization (WebP, lazy load) | LCP < 2.5s |
| 2.5.4 | Service Worker: precache app shell, stale-while-revalidate API | Offline-first |
| 2.5.5 | Bundle analysis + treeshaking | `vite-bundle-analyzer` |

#### 2.6 Testing Frontend
| # | Tarea | Herramienta |
|---|-------|-------------|
| 2.6.1 | Unit tests componentes | Vitest + Testing Library |
| 2.6.2 | E2E tests flujos críticos | Playwright (login, crear artículo, generar IVA) |
| 2.6.3 | Visual regression | Playwright + pixelmatch |
| 2.6.4 | Accessibility tests | `axe-core` en CI |

---

### 🟢 FASE 3: Escalabilidad y Features Avanzadas (Semana 10-14)

#### 3.1 Multi-tenancy Avanzado
| # | Tarea |
|---|-------|
| 3.1.1 | Row-level security en HFSQL (vistas por empresa) |
| 3.1.2 | Rate limiting por empresa (no global) |
| 3.1.3 | Cuotas de almacenamiento/queries por empresa |
| 3.1.4 | Admin panel: gestión empresas, usuarios, roles, auditoría |

#### 3.2 Sincronización Cajas (Offline-First)
| # | Tarea |
|---|-------|
| 3.2.1 | Conflict resolution: last-write-wins + manual merge UI |
| 3.2.2 | Sync status dashboard (por caja: last sync, pending, errors) |
| 3.2.3 | Background sync con Service Worker + IndexedDB |
| 3.2.4 | Partial sync: solo tablas modificadas (CDC) |

#### 3.3 API Avanzada
| # | Tarea |
|---|-------|
| 3.3.1 | OpenAPI 3.1 spec generada desde código |
| 3.3.2 | GraphQL gateway opcional (para dashboards flexibles) |
| 3.3.3 | Webhooks para eventos (venta, gasto, nota inventario) |
| 3.3.4 | Bulk operations endpoint (import/export masivo) |

#### 3.4 Reporting & BI
| # | Tarea |
|---|-------|
| 3.4.1 | Report builder visual (drag-drop campos, filtros, agrupaciones) |
| 3.4.2 | Scheduled reports (email, FTP, webhook) |
| 3.4.3 | Dashboards embebibles (iframe seguro con token temporal) |
| 3.4.4 | Export: PDF, Excel, CSV, JSON |

---

### 🔵 FASE 4: DevOps y Calidad Continua (Semana 15-16)

#### 4.1 CI/CD Pipeline
```yaml
# .github/workflows/ci.yml
jobs:
  lint:        # ESLint + Prettier + TypeScript check
  test:        # Jest (backend) + Vitest (frontend) + Playwright (E2E)
  build:       # Vite build + Docker image
  security:    # npm audit + Snyk/CodeQL scan
  deploy-staging:  # Auto-deploy a staging en merge a main
  deploy-prod:     # Manual approval + blue-green
```

#### 4.2 Infraestructura
| # | Tarea |
|---|-------|
| 4.2.1 | `Dockerfile` multi-stage (build → runtime) |
| 4.2.2 | `docker-compose.yml` (app + ODBC driver + HFSQL mock para tests) |
| 4.2.3 | Helm chart / K8s manifests para producción |
| 4.2.4 | Secrets management (Vault / AWS Secrets Manager / Doppler) |
| 4.2.5 | Backup/restore automatizado HFSQL |

#### 4.3 Documentación
| # | Tarea |
|---|-------|
| 4.3.1 | **ARCHITECTURE.md** - Decisiones, diagramas, ADRs |
| 4.3.2 | **API.md** - OpenAPI spec + ejemplos |
| 4.3.3 | **DEPLOY.md** - Guía paso a paso |
| 4.3.4 | **CONTRIBUTING.md** - Setup, convenciones, PR template |
| 4.3.5 | Storybook para componentes UI compartidos |

---

## 📦 Dependencias Nuevas Requeridas

### Backend (package.json)
```json
{
  "dependencies": {
    "bcrypt": "^5.1.0",
    "zod": "^3.22.0",
    "pino": "^8.16.0",
    "pino-pretty": "^10.2.0",
    "cls-rtracer": "^2.6.0",
    "prom-client": "^15.1.0",
    "express-rate-limit": "^7.1.0",
    "helmet": "^7.1.0"
  },
  "devDependencies": {
    "typescript": "^5.3.0",
    "@types/node": "^20.10.0",
    "@types/bcrypt": "^5.0.2",
    "@types/express": "^4.17.21",
    "jest": "^29.7.0",
    "ts-jest": "^29.1.0",
    "supertest": "^6.3.0",
    "@types/supertest": "^6.0.2",
    "eslint": "^8.55.0",
    "@typescript-eslint/eslint-plugin": "^6.13.0",
    "@typescript-eslint/parser": "^6.13.0"
  }
}
```

### Frontend (package.json)
```json
{
  "dependencies": {
    "preact": "^10.19.0",
    "@preact/signals": "^1.2.0",
    "wouter": "^3.3.0",
    "zod": "^3.22.0",
    "date-fns": "^3.0.0",
    "@tanstack/virtual": "^3.0.0",
    "xlsx": "^0.18.0"
  },
  "devDependencies": {
    "vite": "^5.0.0",
    "@preact/preset-vite": "^2.8.0",
    "typescript": "^5.3.0",
    "vitest": "^1.0.0",
    "@testing-library/preact": "^3.2.0",
    "playwright": "^1.40.0",
    "eslint": "^8.55.0",
    "prettier": "^3.1.0",
    "vite-bundle-analyzer": "^0.10.0"
  }
}
```

---

## 🎯 Métricas de Seguimiento (KPIs)

| Categoría | KPI | Target | Frecuencia |
|-----------|-----|--------|------------|
| **Seguridad** | Vulnerabilidades críticas/altas | 0 | Cada PR |
| **Calidad** | Cobertura tests (backend + frontend) | > 80% | Cada PR |
| **Calidad** | TypeScript strict errors | 0 | Cada PR |
| **Performance** | LCP (Login) | < 2.5s | Semanal |
| **Performance** | TTI (Dashboard) | < 3s | Semanal |
| **Performance** | API p95 latency | < 500ms | Diario |
| **Confiabilidad** | Uptime | 99.9% | Mensual |
| **Confiabilidad** | Error rate (5xx) | < 0.1% | Diario |
| **DX** | Build time (CI) | < 5 min | Cada PR |
| **DX** | Deploy frequency | Daily | Semanal |

---

## 🗓️ Cronograma Resumido

```
Semanas 1-2   ████████████  FASE 0: Seguridad Crítica
Semanas 3-5   ████████████████████  FASE 1: Backend Fundamentos
Semanas 6-9   ████████████████████████████  FASE 2: Frontend Modernización
Semanas 10-14 ████████████████████████████████████  FASE 3: Escalabilidad
Semanas 15-16 ████████████  FASE 4: DevOps + Docs
─────────────────────────────────────────────────────
Total: ~16 semanas (4 meses) con 1-2 devs full-time
```

---

## 🤝 Próximos Pasos Inmediatos

1. **Aprobar plan** - Ajustar prioridades según negocio
2. **Crear branch `chore/improvement-plan`** - Commit este documento
3. **Setup TypeScript + ESLint + Prettier** - Base para todo lo demás
4. **FASE 0.1-0.3** - Iniciar hardening seguridad (paralelizable)
5. **Definir "Definition of Done"** por fase

---

## 📝 Notas y Decisiones Pendientes

| Tema | Decisión Necesaria |
|------|-------------------|
| **Framework frontend** | Preact (actual) vs React vs Vue vs Svelte - Preact recomendado por tamaño |
| **State management** | Signals (Preact) vs Redux vs Zustand - Signals nativo en Preact |
| **CSS Strategy** | CSS Modules vs Tailwind vs Vanilla CSS + Variables - Tailwind para velocidad |
| **ODBC en CI/CD** | Mock vs Testcontainers con HFSQL real - Mock para unit, real para integración |
| **Migración passwords** | Estrategia: hash al próximo login + batch nocturno vs migración única |
| **Versionado API** | Header `Accept-Version` vs URL `/v1/` - URL más simple para clientes |

---

*Documento vivo - Actualizar al completar cada fase*