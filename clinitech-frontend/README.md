# CliniTech Frontend

Aplicación web clínica desarrollada con **React 19**, **Vite 8**, **Tailwind CSS v4** y **React Router 7**, conectada al backend REST de CliniTech en Spring Boot.

## Requisitos y ejecución

Necesitas **Node.js 20+** y tener el backend ejecutándose en `http://localhost:8080` (configurado como proxy en `vite.config.ts` para `/api`).

```bash
cd clinitech-frontend
npm install
npm run dev
```

La aplicación se abre en `http://localhost:5173`.

### Scripts disponibles

```bash
npm run dev      # Servidor de desarrollo con HMR (puerto 5173)
npm run lint     # Verificación estática con ESLint
npm run build    # Compilación de producción (tsc -b && vite build)
npm run preview  # Vista previa local del build de producción
```

---

## Módulos y rutas por rol

| Ruta | Módulo | Roles permitidos | Funcionalidad principal |
| :--- | :--- | :--- | :--- |
| `/login` | Acceso y Registro | Público | Login JWT con roles flexibles y autorregistro de pacientes |
| `/dashboard` | Panel de Control y Triaje | `ADMIN`, `MEDICO`, `RECEPCIONISTA` | KPIs del día, cola de prioridad (`Min-Heap`), atención de consultas con **Autocompletado CIE-10 (Trie)** y descarga inmediata de **Receta PDF con QR** |
| `/appointments` | Citas Médicas | Todos los roles | Agendamiento con slots en tiempo real (`America/Lima`), prioridad, reprogramación, cancelación y prellenado automático desde **Asistencia IA** |
| `/history` | Historial Clínico y Admisión | Todos los roles | Búsqueda por DNI en **ABB**, directorio general, registro de pacientes y descarga de **Receta PDF con QR** por atención |
| `/ai-assistant` | Asistencia IA | Todos los roles | Clasificador de estudios clínicos en el navegador (**TensorFlow.js** + Teachable Machine), interconsultas del grafo y derivación directa a citas |
| `/doctors` | Gestión Médica y Especialidades | `ADMIN` | CRUD de médicos, vinculación de cuentas, catálogo de especialidades y **Visualizador SVG interactivo del Grafo BFS** |
| `/users` | Gestión de Usuarios | `ADMIN` | Creación de cuentas, activación/desactivación, restablecimiento de contraseña y eliminación segura |
| `/reports` | Informes y Estadísticas | `ADMIN` | Rango de fechas con atajos rápidos, gráfico de distribución y ranking de demanda médica |
| `/audit` | Auditoría | `ADMIN` | KPIs de trazabilidad, filtros combinables, detalle de eventos y exportación a CSV |

---

## Funcionalidades destacadas del Frontend

### 1. Asistencia IA local (`src/pages/AiAssistant.jsx`)
- Ejecuta el modelo exportado de **Google Teachable Machine** (`public/models/triaje/model.json`, `metadata.json` y `weights.bin`) 100% en el navegador usando `@tensorflow/tfjs` con **carga diferida (*lazy-loading*)** y limpieza de tensores (`tf.tidy`).
- **Seguridad de archivos (`src/utils/imageSecurity.js`):**
  - Lista blanca estricta (`image/jpeg`, `image/png`, `image/webp`); bloquea explícitamente SVG, HTML y XML.
  - Verificación binaria por **Magic Bytes** (detecta archivos `.svg` o scripts renombrados a `.png`/`.jpg`).
  - Límites de peso (máx. 8 MB) y resolución (`64×64` a `6000×6000` px) + sanitización re-renderizando en `<canvas>`.
- **Filtro de confiabilidad (`src/utils/triageClassifier.js`):** bloquea la derivación cuando la confianza es menor al 72%, el margen frente a la 2.ª clase es menor a 25 pp o la entropía es alta.

### 2. Receta Médica en PDF con Código QR (`src/utils/prescriptionPdf.js`)
- Carga `jspdf` y `qrcode` bajo demanda para generar recetas A4 con encabezado clínico, datos del paciente, alerta destacada de alergias, diagnóstico, tratamiento, línea de firma y **código QR verificador escaneable**.

### 3. Autocompletado CIE-10 y Visualizador SVG del Grafo BFS
- `src/components/Cie10Autocomplete.jsx`: combobox accesible con *debounce* y navegación por teclado (`↑` `↓` `Enter` `Esc`) conectado al **Trie** del backend (`GET /api/consultas/cie10`).
- `src/components/SpecialtyGraphVisualizer.jsx`: grafo SVG interactivo que permite elegir origen y destino haciendo clic sobre los nodos y anima paso a paso la ruta mínima calculada por **BFS**.
