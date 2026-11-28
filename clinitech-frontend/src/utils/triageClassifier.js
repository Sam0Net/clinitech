let tfModule = null;

async function getTf() {
  if (!tfModule) {
    tfModule = await import('@tensorflow/tfjs');
  }
  return tfModule;
}

export const DEFAULT_MODEL_BASE_URL = '/models/triaje';
export const CUSTOM_MODEL_STORAGE_KEY = 'clinitech_ia_model_url';
export const HIGH_CONFIDENCE_THRESHOLD = 0.7;
export const MODERATE_CONFIDENCE_THRESHOLD = 0.45;

const SPECIALTY_METADATA = {
  traumatologia: {
    canonicalName: 'Traumatología',
    studyType: 'Radiografía ósea / estudio traumatológico',
    icon: 'orthopedics',
    summary: 'Estudio compatible con evaluación del sistema óseo, articulaciones o posibles fracturas.',
  },
  dermatologia: {
    canonicalName: 'Dermatología',
    studyType: 'Imagen de lesión cutánea / dermatológica',
    icon: 'dermatology',
    summary: 'Imagen compatible con evaluación clínica de piel, tejidos superficiales o lesiones dérmicas.',
  },
  cardiologia: {
    canonicalName: 'Cardiología',
    studyType: 'Electrocardiograma (ECG) / trazado cardíaco',
    icon: 'cardiology',
    summary: 'Estudio compatible con evaluación de actividad eléctrica cardíaca y seguimiento cardiovascular.',
  },
  'medicina general': {
    canonicalName: 'Medicina General',
    studyType: 'Radiografía de tórax / estudio de triaje general',
    icon: 'stethoscope',
    summary: 'Estudio compatible con evaluación respiratoria primaria y triaje clínico inicial.',
  },
  pediatria: {
    canonicalName: 'Pediatría',
    studyType: 'Estudio clínico pediátrico',
    icon: 'pediatrics',
    summary: 'Evaluación orientada a atención médica integral infantil.',
  },
};

let cachedModelUrl = null;
let cachedBundle = null;

export function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function normalizeBaseUrl(rawUrl) {
  const cleaned = String(rawUrl || '').trim();
  if (!cleaned) return DEFAULT_MODEL_BASE_URL;
  return cleaned.replace(/\/+$/, '');
}

export function getStoredModelBaseUrl() {
  return normalizeBaseUrl(localStorage.getItem(CUSTOM_MODEL_STORAGE_KEY) || DEFAULT_MODEL_BASE_URL);
}

export function saveModelBaseUrl(url) {
  const normalized = normalizeBaseUrl(url);
  if (normalized === DEFAULT_MODEL_BASE_URL) {
    localStorage.removeItem(CUSTOM_MODEL_STORAGE_KEY);
  } else {
    localStorage.setItem(CUSTOM_MODEL_STORAGE_KEY, normalized);
  }
  return normalized;
}

export function getSpecialtyMeta(label) {
  const key = normalizeText(label);
  return (
    SPECIALTY_METADATA[key] || {
      canonicalName: label,
      studyType: `Estudio clasificado como ${label}`,
      icon: 'biotech',
      summary: 'Resultado generado por el modelo de clasificación visual para apoyo al pre-triaje.',
    }
  );
}

export function matchSpecialtyByLabel(label, especialidades = []) {
  const normalized = normalizeText(label);
  if (!normalized) return null;

  return (
    especialidades.find((esp) => normalizeText(esp.nombre) === normalized) ||
    especialidades.find(
      (esp) =>
        normalizeText(esp.nombre).includes(normalized) ||
        normalized.includes(normalizeText(esp.nombre))
    ) ||
    null
  );
}

export function getConfidenceLevel(probability) {
  if (probability >= HIGH_CONFIDENCE_THRESHOLD) {
    return {
      key: 'high',
      label: 'Alta confianza',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      description: 'El patrón visual coincide claramente con esta categoría.',
    };
  }
  if (probability >= MODERATE_CONFIDENCE_THRESHOLD) {
    return {
      key: 'moderate',
      label: 'Confianza moderada',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
      description: 'Se recomienda validar el tipo de estudio antes de confirmar la derivación.',
    };
  }
  return {
    key: 'low',
    label: 'Confianza baja',
    badgeClass: 'bg-rose-100 text-rose-700 border-rose-200',
    description: 'La imagen no se parece lo suficiente a las clases entrenadas; requiere revisión manual.',
  };
}

async function fetchJsonStrict(url, expectedName) {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`No se encontró ${expectedName} en ${url} (HTTP ${response.status}).`);
  }
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  if (text.trim().startsWith('<') || (contentType && !contentType.includes('json') && !text.trim().startsWith('{'))) {
    throw new Error(
      `El archivo ${expectedName} aún no está disponible en ${url}. Verifica que copiaste model.json, metadata.json y weights.bin.`
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`El archivo ${expectedName} no contiene un JSON válido.`);
  }
}

export async function loadTriageModel(baseUrl = getStoredModelBaseUrl(), forceReload = false) {
  const normalizedBase = normalizeBaseUrl(baseUrl);

  if (!forceReload && cachedBundle && cachedModelUrl === normalizedBase) {
    return cachedBundle;
  }

  if (cachedBundle?.model && cachedModelUrl !== normalizedBase) {
    cachedBundle.model.dispose();
    cachedBundle = null;
    cachedModelUrl = null;
  }

  const metadataUrl = `${normalizedBase}/metadata.json`;
  const modelUrl = `${normalizedBase}/model.json`;

  const metadata = await fetchJsonStrict(metadataUrl, 'metadata.json');
  await fetchJsonStrict(modelUrl, 'model.json');

  const tf = await getTf();
  await tf.ready();
  const model = await tf.loadLayersModel(modelUrl);

  const labels = Array.isArray(metadata.labels) ? metadata.labels : [];
  const imageSize = Number(metadata.imageSize) > 0 ? Number(metadata.imageSize) : 224;

  if (labels.length === 0) {
    model.dispose();
    throw new Error('El archivo metadata.json no contiene clases (labels) definidas.');
  }

  cachedModelUrl = normalizedBase;
  cachedBundle = {
    model,
    labels,
    imageSize,
    modelName: metadata.modelName || 'Modelo de Pre-triaje CliniTech',
    baseUrl: normalizedBase,
  };

  return cachedBundle;
}

function cropElementToSquareCanvas(sourceElement, targetSize) {
  const sourceWidth = sourceElement.videoWidth || sourceElement.naturalWidth || sourceElement.width;
  const sourceHeight = sourceElement.videoHeight || sourceElement.naturalHeight || sourceElement.height;

  if (!sourceWidth || !sourceHeight) {
    throw new Error('No se pudo leer las dimensiones de la imagen seleccionada.');
  }

  const squareSide = Math.min(sourceWidth, sourceHeight);
  const offsetX = Math.floor((sourceWidth - squareSide) / 2);
  const offsetY = Math.floor((sourceHeight - squareSide) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;

  const context = canvas.getContext('2d');
  context.drawImage(
    sourceElement,
    offsetX,
    offsetY,
    squareSide,
    squareSide,
    0,
    0,
    targetSize,
    targetSize
  );

  return canvas;
}

export async function classifyImageElement(sourceElement, bundle) {
  if (!bundle?.model) {
    throw new Error('El modelo de clasificación aún no está cargado.');
  }

  const tf = await getTf();
  const croppedCanvas = cropElementToSquareCanvas(sourceElement, bundle.imageSize);

  const probabilities = tf.tidy(() => {
    const inputTensor = tf.browser
      .fromPixels(croppedCanvas)
      .toFloat()
      .div(127.5)
      .sub(1)
      .expandDims(0);

    const output = bundle.model.predict(inputTensor);
    const predictionTensor = Array.isArray(output) ? output[0] : output;
    return Array.from(predictionTensor.dataSync());
  });

  return bundle.labels
    .map((label, index) => ({
      label,
      probability: Number(probabilities[index] || 0),
      meta: getSpecialtyMeta(label),
    }))
    .sort((a, b) => b.probability - a.probability);
}
