export const ALLOWED_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const MAX_IMAGE_SIZE_MB = 8;

const MAX_IMAGE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;
const MIN_DIMENSION_PX = 64;
const MAX_DIMENSION_PX = 6000;
const MAX_TOTAL_PIXELS = 25_000_000;
const MAX_SANITIZED_SIDE_PX = 1280;

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const BLOCKED_EXTENSIONS = new Set(['svg', 'svgz', 'html', 'htm', 'xml', 'xhtml', 'js']);

function extractExtension(fileName) {
  const safeName = String(fileName || '').trim().toLowerCase();
  const dotIdx = safeName.lastIndexOf('.');
  return dotIdx > 0 ? safeName.slice(dotIdx + 1) : '';
}

function looksLikeMarkupOrScript(bytes) {
  const preview = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes)
    .trimStart()
    .toLowerCase();
  return (
    preview.startsWith('<svg') ||
    preview.startsWith('<?xml') ||
    preview.startsWith('<!doctype') ||
    preview.startsWith('<html') ||
    preview.startsWith('<script')
  );
}

function detectBinaryImageMime(bytes) {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  const isRiff =
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  const isWebp =
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  if (isRiff && isWebp) {
    return 'image/webp';
  }

  return null;
}

async function decodeSafeBitmap(file) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  const tempUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
      element.src = tempUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(tempUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(tempUrl);
    throw err;
  }
}

async function rasterizeCleanBlobUrl(source, width, height) {
  const scale = Math.min(1, MAX_SANITIZED_SIDE_PX / Math.max(width, height));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(source, 0, 0, outW, outH);

  const cleanBlob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('No se pudo sanitizar la imagen.'))),
      'image/jpeg',
      0.92
    );
  });

  return URL.createObjectURL(cleanBlob);
}

/**
 * Valida un archivo de imagen en 4 capas (lista blanca, peso, Magic Bytes y resolucion)
 * y lo re-renderiza en canvas para eliminar metadatos EXIF y posibles payloads embebidos.
 */
export async function validateAndSanitizeImage(file) {
  if (!file) {
    throw new Error('No se seleccionó ningún archivo.');
  }

  const ext = extractExtension(file.name);
  const mime = String(file.type || '').toLowerCase();

  if (mime === 'image/svg+xml' || BLOCKED_EXTENSIONS.has(ext)) {
    throw new Error(
      'Archivo bloqueado por seguridad: los archivos SVG/XML o HTML no están permitidos.'
    );
  }

  if ((mime && !ALLOWED_MIMES.has(mime)) || (ext && !ALLOWED_EXTENSIONS.has(ext))) {
    throw new Error('Formato no permitido. Solo se aceptan imágenes JPG, PNG o WebP.');
  }

  if (file.size <= 0) {
    throw new Error('El archivo está vacío o dañado.');
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`La imagen excede el tamaño máximo permitido de ${MAX_IMAGE_SIZE_MB} MB.`);
  }

  const headerBuffer = await file.slice(0, 32).arrayBuffer();
  const headerBytes = new Uint8Array(headerBuffer);

  if (looksLikeMarkupOrScript(headerBytes)) {
    throw new Error(
      'Archivo bloqueado por seguridad: se detectó contenido SVG/XML o código embebido con extensión falsificada.'
    );
  }

  const detectedMime = detectBinaryImageMime(headerBytes);
  if (!detectedMime) {
    throw new Error(
      'Firma binaria inválida (Magic Bytes): el archivo no corresponde a una imagen real JPG, PNG o WebP.'
    );
  }

  let decoded;
  try {
    decoded = await decodeSafeBitmap(file);
  } catch {
    throw new Error('La imagen está corrupta o no se puede decodificar de forma segura.');
  }

  try {
    const { width, height, source } = decoded;
    if (width < MIN_DIMENSION_PX || height < MIN_DIMENSION_PX) {
      throw new Error(
        `La resolución de la imagen (${width}×${height}px) es demasiado pequeña. Mínimo ${MIN_DIMENSION_PX}×${MIN_DIMENSION_PX}px.`
      );
    }
    if (
      width > MAX_DIMENSION_PX ||
      height > MAX_DIMENSION_PX ||
      width * height > MAX_TOTAL_PIXELS
    ) {
      throw new Error(
        `La resolución de la imagen (${width}×${height}px) supera el límite seguro de ${MAX_DIMENSION_PX}×${MAX_DIMENSION_PX}px.`
      );
    }

    const previewUrl = await rasterizeCleanBlobUrl(source, width, height);
    return {
      previewUrl,
      width,
      height,
      detectedMime,
    };
  } finally {
    decoded.cleanup();
  }
}
