import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { SkeletonBlock } from '../components/Skeleton';
import { useToast } from '../components/ToastProvider';
import {
  ALLOWED_IMAGE_ACCEPT,
  MAX_IMAGE_SIZE_MB,
  validateAndSanitizeImage,
} from '../utils/imageSecurity';
import {
  classifyImageElement,
  evaluatePredictionValidity,
  getSpecialtyMeta,
  loadTriageModel,
  matchSpecialtyByLabel,
} from '../utils/triageClassifier';

const EXPECTED_STUDIES = [
  { label: 'Traumatología', hint: 'Radiografías óseas y fracturas', icon: 'orthopedics' },
  { label: 'Dermatología', hint: 'Imágenes de lesiones cutáneas', icon: 'dermatology' },
  { label: 'Cardiología', hint: 'Electrocardiogramas (ECG)', icon: 'cardiology' },
  { label: 'Medicina General', hint: 'Radiografías de tórax y triaje', icon: 'stethoscope' },
];

export default function AiAssistant() {
  const navigate = useNavigate();
  const toast = useToast();

  const user = JSON.parse(localStorage.getItem('clinitech_user') || '{}');
  const role = user.role || '';
  const isMedico = role === 'MEDICO';
  const puedeAgendar = role === 'ADMIN' || role === 'RECEPCIONISTA' || role === 'PACIENTE';

  const [modelBundle, setModelBundle] = useState(null);
  const [modelStatus, setModelStatus] = useState('loading'); // 'loading' | 'ready' | 'missing'
  const [modelError, setModelError] = useState('');

  const [especialidades, setEspecialidades] = useState([]);
  const [medicos, setMedicos] = useState([]);
  const [relacionadas, setRelacionadas] = useState([]);
  const [loadingRelacionadas, setLoadingRelacionadas] = useState(false);

  const [inputMode, setInputMode] = useState('upload'); // 'upload' | 'camera'
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [fileName, setFileName] = useState('');

  const [analyzing, setAnalyzing] = useState(false);
  const [predictions, setPredictions] = useState([]);
  const [inferenceError, setInferenceError] = useState('');

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const fileInputRef = useRef(null);
  const imageRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const cargarModelo = async (force = false) => {
    setModelStatus('loading');
    setModelError('');
    try {
      const bundle = await loadTriageModel(undefined, force);
      setModelBundle(bundle);
      setModelStatus('ready');
    } catch (err) {
      setModelBundle(null);
      setModelStatus('missing');
      setModelError(err.message || 'No se pudo cargar el modelo de Teachable Machine.');
    }
  };

  useEffect(() => {
    cargarModelo(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function cargarCatalogos() {
      try {
        const [espData, medData] = await Promise.all([
          api('/api/especialidades'),
          api('/api/medicos'),
        ]);
        if (!active) return;
        setEspecialidades(Array.isArray(espData) ? espData : (espData?.content || []));
        setMedicos(Array.isArray(medData) ? medData : (medData?.content || []));
      } catch {
        // El clasificador puede operar incluso si fallan los catálogos auxiliares
      }
    }
    cargarCatalogos();
    return () => {
      active = false;
    };
  }, []);

  const detenerCamara = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      detenerCamara();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const topPrediction = predictions[0] || null;
  const predictionValidation = topPrediction ? evaluatePredictionValidity(predictions) : null;
  const isPredictionAccepted = Boolean(predictionValidation?.accepted);
  const matchedSpecialty =
    topPrediction && isPredictionAccepted
      ? matchSpecialtyByLabel(topPrediction.label, especialidades)
      : null;

  useEffect(() => {
    let active = true;
    if (!matchedSpecialty?.id) {
      setRelacionadas([]);
      return;
    }
    setLoadingRelacionadas(true);
    api(`/api/especialidades/${matchedSpecialty.id}/relacionadas`)
      .then((data) => {
        if (active) {
          setRelacionadas(Array.isArray(data) ? data : []);
        }
      })
      .catch(() => {
        if (active) setRelacionadas([]);
      })
      .finally(() => {
        if (active) setLoadingRelacionadas(false);
      });

    return () => {
      active = false;
    };
  }, [matchedSpecialty?.id]);

  const medicosSugeridos = matchedSpecialty
    ? medicos.filter((m) => m.especialidad?.id === matchedSpecialty.id)
    : [];

  const handleSelectFile = async (file) => {
    if (!file) return;
    setInferenceError('');
    setPredictions([]);
    try {
      const sanitized = await validateAndSanitizeImage(file);
      setFileName(file.name);
      setPreviewUrl(sanitized.previewUrl);
    } catch (err) {
      const msg = err.message || 'El archivo seleccionado no superó las validaciones de seguridad.';
      setInferenceError(msg);
      toast.error(msg);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const ejecutarClasificacion = async (element) => {
    if (!modelBundle || !element) return;
    setAnalyzing(true);
    setInferenceError('');
    try {
      const results = await classifyImageElement(element, modelBundle);
      setPredictions(results);
    } catch (err) {
      const msg = err.message || 'No se pudo analizar la imagen.';
      setInferenceError(msg);
      toast.error(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const iniciarCamara = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Tu navegador no admite acceso a cámara web en este contexto.');
      return;
    }
    try {
      detenerCamara();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError('No se pudo acceder a la cámara. Verifica los permisos del navegador.');
    }
  };

  const capturarDesdeCamara = async () => {
    if (!videoRef.current || !cameraActive) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob((blob) => {
      if (!blob) return;
      detenerCamara();
      setInputMode('upload');
      setFileName('captura-camara.jpg');
      setPredictions([]);
      setPreviewUrl(URL.createObjectURL(blob));
    }, 'image/jpeg', 0.92);
  };

  const handleLimpiar = () => {
    setPreviewUrl('');
    setFileName('');
    setPredictions([]);
    setInferenceError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const construirMotivoSugerido = (specialtyName, confidencePct) => {
    const study = topPrediction?.meta?.studyType || `estudio de ${specialtyName}`;
    return `Pre-triaje IA: ${study} (${confidencePct}% de confianza). Derivación sugerida a ${specialtyName}.`;
  };

  const irAAgendarCita = (especialidadObjetivo, medicoObjetivo = null) => {
    if (!especialidadObjetivo?.id) return;
    const confidencePct = topPrediction ? (topPrediction.probability * 100).toFixed(1) : '0.0';
    const params = new URLSearchParams({
      especialidadId: String(especialidadObjetivo.id),
      motivo: construirMotivoSugerido(especialidadObjetivo.nombre, confidencePct),
      origen: 'ia',
    });
    if (medicoObjetivo?.id) {
      params.set('medicoId', String(medicoObjetivo.id));
    }
    navigate(`/appointments?${params.toString()}`);
  };

  const copiarResumenClinico = async () => {
    if (!topPrediction) return;
    const confidencePct = (topPrediction.probability * 100).toFixed(1);
    const specialtyLabel = matchedSpecialty?.nombre || topPrediction.label;
    const summaryText = construirMotivoSugerido(specialtyLabel, confidencePct);
    try {
      await navigator.clipboard.writeText(summaryText);
      toast.success('Resumen de pre-triaje IA copiado al portapapeles.');
    } catch {
      toast.error('No se pudo copiar automáticamente; copia el texto manualmente.');
    }
  };

  const topMeta = topPrediction ? getSpecialtyMeta(topPrediction.label) : null;

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Encabezado de módulo */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#e0f2fe] text-[#006591] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                psychology
              </span>
            </span>
            Asistencia IA
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Clasificación visual de estudios clínicos en el navegador para derivación rápida por especialidad.
          </p>
        </div>

        {modelStatus !== 'ready' && (
          <div className="flex flex-wrap items-center gap-2.5">
            {modelStatus === 'loading' && (
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-sky-50 border border-sky-200 text-[#006591] text-xs font-bold">
                <span className="material-symbols-outlined text-[15px] animate-spin" aria-hidden="true">
                  progress_activity
                </span>
                Cargando modelo...
              </span>
            )}
            {modelStatus === 'missing' && (
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold">
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  warning
                </span>
                Modelo pendiente
              </span>
            )}
          </div>
        )}
      </div>

      {/* Guía clara cuando todavía no se han copiado los archivos del modelo */}
      {modelStatus === 'missing' && (
        <div
          role="alert"
          className="bg-amber-50/90 border border-amber-200 rounded-2xl p-5 flex flex-col sm:flex-row items-start justify-between gap-4 shadow-xs"
        >
          <div className="flex items-start gap-3">
            <span className="material-symbols-outlined text-amber-600 text-[24px] shrink-0 mt-0.5" aria-hidden="true">
              folder_open
            </span>
            <div className="space-y-1.5 text-xs text-amber-950">
              <p className="font-bold text-sm">Faltan los archivos del modelo entrenado</p>
              <p className="text-amber-900">{modelError}</p>
              <ol className="list-decimal list-inside space-y-1 text-amber-900/90 pt-1">
                <li>
                  En Teachable Machine haz clic en <strong>Exportar modelo → TensorFlow.js → Descargar mi modelo</strong>.
                </li>
                <li>
                  Copia <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">model.json</code>,{' '}
                  <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">metadata.json</code> y{' '}
                  <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">weights.bin</code> en{' '}
                  <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">
                    clinitech-frontend/public/models/triaje/
                  </code>
                  .
                </li>
              </ol>
            </div>
          </div>

          <button
            type="button"
            onClick={() => cargarModelo(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors shrink-0 min-h-[42px] cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              refresh
            </span>
            Verificar modelo
          </button>
        </div>
      )}

      {/* Área principal de 2 columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: Carga de imagen o cámara */}
        <section
          aria-labelledby="captura-estudio-title"
          className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 id="captura-estudio-title" className="text-sm font-bold text-slate-900">
                1. Cargar estudio clínico
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sube una imagen o captura con la cámara web.
              </p>
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Modo de entrada">
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'upload'}
                onClick={() => {
                  detenerCamara();
                  setInputMode('upload');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  inputMode === 'upload'
                    ? 'bg-white text-[#006591] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Archivo
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inputMode === 'camera'}
                onClick={() => {
                  setInputMode('camera');
                  iniciarCamara();
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  inputMode === 'camera'
                    ? 'bg-white text-[#006591] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cámara
              </button>
            </div>
          </div>

          {inputMode === 'upload' ? (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept={ALLOWED_IMAGE_ACCEPT}
                className="hidden"
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
              />

              {!previewUrl ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleSelectFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
                    isDragging
                      ? 'border-[#006591] bg-[#f0f9ff]'
                      : 'border-slate-300 bg-slate-50/70 hover:border-[#006591] hover:bg-[#f0f9ff]/40'
                  }`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-[#006591] mx-auto flex items-center justify-center shadow-2xs mb-3">
                    <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
                      add_photo_alternate
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-800">
                    Arrastra una imagen aquí o haz clic para seleccionar
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Solo JPG, PNG o WebP (máx. {MAX_IMAGE_SIZE_MB} MB) · Validación de firma binaria (SVG bloqueado)
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 aspect-[4/3] flex items-center justify-center">
                    <img
                      ref={imageRef}
                      src={previewUrl}
                      alt="Vista previa del estudio clínico cargado"
                      onLoad={(e) => {
                        if (modelStatus === 'ready') {
                          ejecutarClasificacion(e.currentTarget);
                        }
                      }}
                      className="max-h-full max-w-full object-contain"
                    />
                    {analyzing && (
                      <div className="absolute inset-0 bg-slate-900/55 backdrop-blur-[1px] flex flex-col items-center justify-center text-white gap-2">
                        <span className="material-symbols-outlined text-[30px] animate-spin">
                          progress_activity
                        </span>
                        <span className="text-xs font-bold tracking-wide">Analizando imagen...</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
                    <span className="truncate font-mono text-[11px]" title={fileName}>
                      {fileName || 'imagen-clinica'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-[#006591] hover:text-[#006591] font-bold transition-colors cursor-pointer"
                      >
                        Cambiar
                      </button>
                      <button
                        type="button"
                        onClick={handleLimpiar}
                        className="px-2.5 py-1 rounded-lg text-rose-700 hover:bg-rose-50 font-bold transition-colors cursor-pointer"
                      >
                        Limpiar
                      </button>
                    </div>
                  </div>

                  {modelStatus === 'ready' && predictions.length === 0 && !analyzing && (
                    <button
                      type="button"
                      onClick={() => ejecutarClasificacion(imageRef.current)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#006591] hover:bg-[#004d70] text-white font-bold text-xs rounded-xl shadow-xs transition-colors min-h-[44px] cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        search_insights
                      </span>
                      Analizar imagen con IA
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 aspect-[4/3] flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {!cameraActive && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 gap-2 text-xs">
                    <span className="material-symbols-outlined text-[28px]">videocam</span>
                    Iniciando cámara...
                  </div>
                )}
              </div>

              {cameraError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {cameraError}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!cameraActive || modelStatus !== 'ready'}
                  onClick={capturarDesdeCamara}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#006591] hover:bg-[#004d70] disabled:bg-slate-300 text-white font-bold text-xs rounded-xl transition-colors min-h-[44px] cursor-pointer disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    photo_camera
                  </span>
                  Capturar y analizar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    detenerCamara();
                    setInputMode('upload');
                  }}
                  className="px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-xs rounded-xl transition-colors min-h-[44px] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {inferenceError && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-start gap-2">
              <span className="material-symbols-outlined text-[17px] text-rose-600 shrink-0 mt-0.5">
                error
              </span>
              <span>{inferenceError}</span>
            </div>
          )}
        </section>

        {/* Columna derecha: Resultado, barras de probabilidad, grafo y médicos */}
        <section
          aria-labelledby="resultado-ia-title"
          className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-5"
        >
          <div className="pb-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 id="resultado-ia-title" className="text-sm font-bold text-slate-900">
                2. Resultado y derivación sugerida
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Especialidad recomendada, probabilidades por clase y red de interconsultas.
              </p>
            </div>
            {topPrediction && predictionValidation && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${predictionValidation.badgeClass}`}
              >
                {predictionValidation.badgeLabel}
              </span>
            )}
          </div>

          {analyzing ? (
            <div className="space-y-3 py-2">
              <SkeletonBlock className="h-24 w-full rounded-2xl" />
              <SkeletonBlock className="h-6 w-2/3 rounded-lg" />
              <SkeletonBlock className="h-8 w-full rounded-xl" />
              <SkeletonBlock className="h-8 w-full rounded-xl" />
            </div>
          ) : !topPrediction ? (
            <div className="space-y-5 py-2">
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-5 text-center space-y-2">
                <span className="material-symbols-outlined text-[34px] text-slate-400" aria-hidden="true">
                  biotech
                </span>
                <p className="text-sm font-bold text-slate-700">
                  Sube una imagen clínica para iniciar el pre-triaje
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  El modelo clasificará el tipo de estudio en tiempo real y te propondrá la especialidad adecuada junto con especialistas disponibles.
                </p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2.5">
                  Estudios admitidos por el modelo
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(modelBundle?.labels?.length
                    ? modelBundle.labels.map((label) => {
                        const meta = getSpecialtyMeta(label);
                        return { label: meta.canonicalName, hint: meta.studyType, icon: meta.icon };
                      })
                    : EXPECTED_STUDIES
                  ).map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center gap-3 p-3 rounded-xl bg-slate-50/80 border border-slate-200/70"
                    >
                      <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-[#006591] flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                          {item.icon}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 truncate">{item.label}</p>
                        <p className="text-[11px] text-slate-500 truncate">{item.hint}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5" aria-live="polite">
              {/* Tarjeta principal: aprobada o bloqueada por baja confianza / ambigüedad */}
              {!isPredictionAccepted ? (
                <div className="rounded-2xl bg-rose-50/80 border border-rose-200 p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                        gpp_maybe
                      </span>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                        Derivación bloqueada por seguridad
                      </span>
                      <h3 className="text-base font-extrabold text-slate-900">
                        Imagen no reconocida como estudio clínico válido
                      </h3>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {predictionValidation?.reason}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-rose-300 hover:border-rose-500 text-rose-800 font-bold text-xs rounded-xl transition-colors min-h-[40px] cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                        upload_file
                      </span>
                      Subir otro estudio clínico
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-gradient-to-br from-[#f0f9ff] to-white border border-sky-200/90 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-[#006591] text-white flex items-center justify-center shadow-xs shrink-0">
                        <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
                          {topMeta?.icon || 'medical_services'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#006591]">
                          Especialidad sugerida
                        </span>
                        <h3 className="text-xl font-extrabold text-slate-900 leading-tight mt-0.5">
                          {matchedSpecialty?.nombre || topMeta?.canonicalName || topPrediction.label}
                        </h3>
                        <p className="text-xs text-slate-600 mt-1">
                          {matchedSpecialty?.descripcion || topMeta?.summary}
                        </p>
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0">
                      <div className="text-3xl font-extrabold text-[#006591] tabular-nums leading-none">
                        {(topPrediction.probability * 100).toFixed(1)}%
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium mt-1">Confianza del modelo</p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 bg-white/80 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                    <strong>Orientación:</strong> {predictionValidation?.reason}
                  </p>

                  {/* Acciones contextuales según rol */}
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    {puedeAgendar && matchedSpecialty && (
                      <button
                        type="button"
                        onClick={() => irAAgendarCita(matchedSpecialty)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#006591] hover:bg-[#004d70] text-white font-bold text-xs rounded-xl shadow-sm transition-colors min-h-[44px] cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          calendar_add_on
                        </span>
                        Agendar cita en {matchedSpecialty.nombre}
                      </button>
                    )}

                    {isMedico && (
                      <>
                        <button
                          type="button"
                          onClick={copiarResumenClinico}
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#006591] hover:bg-[#004d70] text-white font-bold text-xs rounded-xl shadow-sm transition-colors min-h-[44px] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            content_copy
                          </span>
                          Copiar resumen para consulta
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('/history')}
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 hover:border-[#006591] hover:text-[#006591] text-slate-700 font-bold text-xs rounded-xl transition-colors min-h-[44px] cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            history_edu
                          </span>
                          Ir a Ficha Clínica
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Desglose de probabilidades */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Distribución de probabilidades
                </h3>
                <div className="space-y-2.5">
                  {predictions.map((item, idx) => {
                    const pct = Math.max(0, Math.min(100, item.probability * 100));
                    const isTop = idx === 0;
                    return (
                      <div key={item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className={isTop ? 'font-bold text-slate-900' : 'font-medium text-slate-600'}>
                            {item.meta?.canonicalName || item.label}
                          </span>
                          <span
                            className={`font-mono tabular-nums ${
                              isTop ? 'font-bold text-[#006591]' : 'text-slate-500'
                            }`}
                          >
                            {pct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isTop ? 'bg-[#006591]' : 'bg-slate-300'
                            }`}
                            style={{ width: `${Math.max(pct, 1.5)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Especialidades relacionadas vía GrafoEspecialidades */}
              {matchedSpecialty && (
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px] text-[#006591]" aria-hidden="true">
                        hub
                      </span>
                      Interconsultas relacionadas (Grafo clínico)
                    </h3>
                  </div>

                  {loadingRelacionadas ? (
                    <SkeletonBlock className="h-9 w-2/3 rounded-xl" />
                  ) : relacionadas.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {relacionadas.map((rel) => (
                        <button
                          key={rel.id}
                          type="button"
                          disabled={!puedeAgendar}
                          onClick={() => puedeAgendar && irAAgendarCita(rel)}
                          title={
                            puedeAgendar
                              ? `Agendar interconsulta en ${rel.nombre}`
                              : `Especialidad relacionada: ${rel.nombre}`
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                            puedeAgendar
                              ? 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#006591] hover:text-[#006591] hover:bg-[#f0f9ff] cursor-pointer'
                              : 'bg-slate-50 border-slate-200 text-slate-600 cursor-default'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[15px] text-[#006591]" aria-hidden="true">
                            arrow_forward
                          </span>
                          {rel.nombre}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Sin especialidades enlazadas directamente en el grafo para esta área.
                    </p>
                  )}
                </div>
              )}

              {/* Médicos disponibles para la especialidad sugerida */}
              {matchedSpecialty && medicosSugeridos.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Médicos disponibles en {matchedSpecialty.nombre}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {medicosSugeridos.slice(0, 4).map((medico) => {
                      const nombreMedico =
                        medico.nombreCompleto || `${medico.nombres || ''} ${medico.apellidos || ''}`.trim();
                      return (
                        <div
                          key={medico.id}
                          className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200/80 bg-slate-50/70"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{nombreMedico}</p>
                            <p className="text-[11px] text-slate-500 font-mono truncate">
                              CMP {medico.cmp || '—'}
                            </p>
                          </div>
                          {puedeAgendar && (
                            <button
                              type="button"
                              onClick={() => irAAgendarCita(matchedSpecialty, medico)}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:border-[#006591] hover:text-[#006591] text-[11px] font-bold text-slate-700 transition-colors shrink-0 cursor-pointer"
                            >
                              Agendar
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
