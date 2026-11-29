# CliniTech Backend

API REST para **CliniTech** construida con **Spring Boot 4.1**, **Java 21**, **PostgreSQL** y **Flyway**: autenticación JWT con roles, agenda con cola de prioridad, historial clínico con autocompletado CIE-10, grafo de especialidades, reportes y auditoría inmutable.

## Requisitos y ejecución

Necesitas **Java 21 (LTS)** y **PostgreSQL** (las pruebas automatizadas usan **H2** en memoria).

```bash
cd clinitech-backend
export DB_URL='jdbc:postgresql://localhost:5432/clinitech'
export DB_USERNAME='clinitech'
export DB_PASSWORD='una-clave-de-base-de-datos'
export JWT_SECRET="$(openssl rand -base64 32)"
./mvnw spring-boot:run
```

> El servidor inicia por defecto en `http://localhost:8080`. En desarrollo local también existen valores por defecto en `src/main/resources/application.properties`, pero en entornos reales debes inyectar `DB_PASSWORD` y `JWT_SECRET` por variables de entorno.

### Pruebas automatizadas

```bash
cd clinitech-backend
./mvnw test
```

Incluye **53 pruebas unitarias y de contexto** (JUnit 5 + Mockito + H2) cubriendo las 5 estructuras de datos, reglas de negocio, seguridad y arranque de Spring Boot.

### Cuentas semilla predeterminadas (contraseña común: `CliniTech2026!`)

- **Administrador (`ADMIN`):** `admin`
- **Médico (`MEDICO`):** `medico` (Dr. Carlos Mendoza Ramos)
- **Paciente (`PACIENTE`):** `paciente` (Roberto Gómez Salas)
- **Recepcionista (`RECEPCIONISTA`):** `recepcion`

---

## Estructuras de Datos implementadas (`com.utp.clinitech.util`)

| Estructura | Clase | Uso clínico | Complejidad clave |
| :--- | :--- | :--- | :--- |
| **Árbol Binario de Búsqueda (ABB)** | `ArbolBusquedaPacientes` | Búsqueda de pacientes por DNI y padrón ordenado (In-Orden) | Búsqueda $O(\log n)$ prom., `tamanio()` $O(1)$ |
| **Montículo Binario (Min-Heap)** | `ColaPrioridad` | Triaje diario (`URGENTE` antes que `NORMAL` + hora) | Encolar/extraer $O(\log n)$, siguiente $O(1)$ |
| **Grafo no dirigido + BFS** | `GrafoEspecialidades` | Red de especialidades y ruta mínima de interconsulta | BFS $O(V + E)$ |
| **Lista Doblemente Enlazada** | `BitacoraAuditoriaLista` | Caché acotado (500 eventos) de auditoría reciente | Insertar/evictar $O(1)$, últimos $k$ en $O(k)$ |
| **Árbol de Prefijos (Trie)** | `TrieDiagnosticos` | Autocompletado de códigos y diagnósticos **CIE-10** | Búsqueda por prefijo $O(L + k)$ |

Todas las estructuras compartidas son *thread-safe* (`ReentrantReadWriteLock` / colecciones concurrentes) y se sincronizan en memoria únicamente después del `COMMIT` en PostgreSQL (`TransactionCallbacks.afterCommit`).

---

## Migraciones Flyway (`src/main/resources/db/migration/`)

- `V1__initial_schema.sql`: tablas base (`especialidades`, `pacientes`, `medicos`, `usuarios`, `citas`, `consultas`).
- `V2__seed_data.sql`: especialidades iniciales (*Medicina General*, *Cardiología*, *Pediatría*, *Dermatología*, *Traumatología*).
- `V3__add_recepcionista_role.sql`: soporte para el rol `RECEPCIONISTA`.
- `V4__partial_unique_cita_active_slot.sql`: índice único parcial (`WHERE estado <> 'CANCELADA'`) para liberar horarios cancelados sin permitir solapamientos.
- `V5__create_auditoria_table.sql`: tabla inmutable `auditoria_eventos` e índices de consulta.

---

## Contrato REST principal

Rutas públicas: `POST /api/auth/login` y `POST /api/auth/registro`. Todas las demás requieren cabecera `Authorization: Bearer <accessToken>`.

| Módulo | Rutas |
| :--- | :--- |
| **Sesión y Usuarios** | `POST /api/auth/login`, `POST /api/auth/registro`, `GET /api/auth/me`, `GET /api/auth/usuarios`, `POST /api/auth/usuarios`, `PATCH /api/auth/usuarios/{id}/estado`, `PATCH /api/auth/usuarios/{id}/password`, `DELETE /api/auth/usuarios/{id}` |
| **Agenda y Citas** | `GET /api/citas`, `POST /api/citas`, `GET /api/citas/disponibilidad?medicoId=…&fecha=YYYY-MM-DD`, `PATCH /api/citas/{id}/reprogramar`, `PATCH /api/citas/{id}/estado`, `PATCH /api/citas/{id}/prioridad` |
| **Triaje / Cola de Prioridad (Heap)** | `GET /api/citas/cola-atencion?medicoId=…&fecha=YYYY-MM-DD`, `GET /api/citas/cola-atencion/siguiente?medicoId=…` |
| **Historia Clínica y CIE-10 (Trie)** | `GET /api/consultas?pacienteId=…`, `POST /api/consultas`, `GET /api/consultas/cie10?q=…&limit=8` |
| **Pacientes y Árbol Binario (ABB)** | CRUD `/api/pacientes`, `GET /api/pacientes/arbol/buscar/{dni}`, `GET /api/pacientes/arbol/en-orden` |
| **Especialidades y Grafo (BFS)** | `GET /api/especialidades`, `POST /api/especialidades`, `GET /api/especialidades/grafo`, `GET /api/especialidades/{id}/relacionadas`, `GET /api/especialidades/interconsultas/ruta?origenId=…&destinoId=…` |
| **Médicos** | `GET /api/medicos?page=0&size=20`, `GET /api/medicos?especialidadId=…`, CRUD `/api/medicos` |
| **Reportes** | `GET /api/reportes/administrativo?desde=YYYY-MM-DD&hasta=YYYY-MM-DD` |
| **Auditoría (Lista Enlazada, solo `ADMIN`)** | `GET /api/auditoria`, `GET /api/auditoria/recientes`, `GET /api/auditoria/resumen`, `GET /api/auditoria/exportar` (CSV sanitizado) |

El login acepta roles flexibles tanto en español como en inglés (`"patient"`, `"doctor"`, `"admin"`, `"recepcion"`, `"PACIENTE"`, `"MEDICO"`, `"ADMIN"`, `"RECEPCIONISTA"`).
