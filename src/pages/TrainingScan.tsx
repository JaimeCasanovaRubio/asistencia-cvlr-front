import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { aiErrorMessage, compressImage, saveExercises, scanPhoto } from '../api/trainings';
import type { ExerciseFields } from '../types';

type Step = 'camera' | 'reading' | 'review' | 'saved';

interface Draft extends ExerciseFields {
  keep: boolean;
}

/**
 * Escanear un entreno: cámara en directo → foto → la IA extrae los ejercicios →
 * el entrenador los revisa → se guardan. La foto nunca se guarda, solo el texto extraído.
 */
export function TrainingScan({ teamId }: { teamId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [step, setStep] = useState<Step>('camera');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  // getUserMedia solo existe en HTTPS (o localhost).
  const cameraSupported = Boolean(navigator.mediaDevices?.getUserMedia);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (step !== 'camera' || !cameraSupported) return;
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      .then((stream) => {
        // Si el usuario ya se ha ido de la pantalla, apagar la cámara en vez de dejarla encendida.
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setCameraError(null);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError('No se ha podido abrir la cámara. Revisa los permisos del navegador o usa "Elegir de la galería".');
        }
      });
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [step, cameraSupported, stopCamera]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const processPhoto = async (photo: Blob) => {
    stopCamera();
    setError(null);
    setPreview(URL.createObjectURL(photo));
    setStep('reading');
    try {
      const small = await compressImage(photo);
      const exercises = await scanPhoto(small);
      setDrafts(exercises.map((e) => ({ ...e, keep: true })));
      setStep('review');
    } catch (err) {
      setError(aiErrorMessage(err, 'No se ha podido leer la foto.'));
      setStep('camera');
    }
  };

  const takePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    canvas.toBlob((blob) => blob && processPhoto(blob), 'image/jpeg', 0.92);
  };

  const pickFromGallery = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) processPhoto(file);
  };

  const update = (i: number, patch: Partial<Draft>) =>
    setDrafts((list) => list.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  const toSave = drafts.filter((d) => d.keep && d.title.trim() && d.description.trim());

  const handleSave = async () => {
    if (!toSave.length || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveExercises(
        toSave.map((e) => ({
          title: e.title.trim(),
          description: e.description.trim(),
          objective: e.objective?.trim() || null,
          material: e.material?.trim() || null,
          duration_min: e.duration_min,
        })),
      );
      setSavedCount(saved.length);
      setStep('saved');
    } catch (err) {
      setError(aiErrorMessage(err, 'No se han podido guardar los ejercicios.'));
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = { width: '100%', backgroundColor: '#0f172a', color: '#f8fafc' };

  return (
    <div className="container-app">
      <div className="card">
        <a href={`#/trainings?id=${teamId}`}>← Entrenos</a>
        <h1 className="mt-2">📷 Escanear entreno</h1>
        <p className="muted">
          Haz una foto a una hoja de entreno o a la pizarra. Se guarda solo lo que se lee, no la foto.
        </p>
      </div>

      {error && (
        <div className="card">
          <p className="text-red-400">{error}</p>
        </div>
      )}

      {step === 'camera' && (
        <div className="card">
          {!cameraSupported || cameraError ? (
            <p className="muted">
              {cameraError ?? 'Este navegador no permite usar la cámara aquí. Usa "Elegir de la galería".'}
            </p>
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ width: '100%', borderRadius: 8, background: '#000', aspectRatio: '3 / 4', objectFit: 'cover' }}
            />
          )}
          <div className="flex gap-2 mt-3">
            {cameraSupported && !cameraError && (
              <button type="button" className="btn-main flex-1" onClick={takePhoto}>
                Hacer foto
              </button>
            )}
            <label className="btn-main flex-1 text-center" style={{ backgroundColor: '#334155' }}>
              Elegir de la galería
              <input type="file" accept="image/*" hidden onChange={pickFromGallery} />
            </label>
          </div>
        </div>
      )}

      {step === 'reading' && (
        <div className="card">
          {preview && <img src={preview} alt="" style={{ width: '100%', borderRadius: 8, opacity: 0.6 }} />}
          <p className="muted mt-2">Leyendo el entreno…</p>
        </div>
      )}

      {step === 'review' && (
        <>
          <div className="card">
            <p className="text-sm">
              He encontrado <b>{drafts.length}</b> ejercicio{drafts.length === 1 ? '' : 's'}. Revisa y corrige lo que haga
              falta antes de guardar.
            </p>
          </div>

          {drafts.map((d, i) => (
            <div key={i} className="card" style={{ opacity: d.keep ? 1 : 0.5 }}>
              <label className="flex items-center gap-2 text-xs text-slate-400 mb-2">
                <input type="checkbox" checked={d.keep} onChange={(e) => update(i, { keep: e.target.checked })} style={{ flex: 'none' }} />
                Guardar este ejercicio
              </label>
              <input value={d.title} maxLength={200} onChange={(e) => update(i, { title: e.target.value })} style={inputStyle} />
              <div className="flex gap-2 mt-2">
                <input
                  value={d.objective ?? ''}
                  placeholder="Objetivo"
                  maxLength={500}
                  onChange={(e) => update(i, { objective: e.target.value })}
                />
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={d.duration_min ?? ''}
                  placeholder="min"
                  onChange={(e) => update(i, { duration_min: e.target.value ? Number(e.target.value) : null })}
                  style={{ flex: 'none', width: 70 }}
                />
              </div>
              <input
                className="mt-2"
                value={d.material ?? ''}
                placeholder="Material"
                maxLength={500}
                onChange={(e) => update(i, { material: e.target.value })}
                style={inputStyle}
              />
              <textarea
                className="mt-2"
                rows={4}
                value={d.description}
                maxLength={5000}
                onChange={(e) => update(i, { description: e.target.value })}
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>
          ))}

          <div className="card flex gap-2">
            <button type="button" className="btn-main flex-1" disabled={!toSave.length || saving} onClick={handleSave}>
              {saving ? 'Guardando…' : `Guardar ${toSave.length} ejercicio${toSave.length === 1 ? '' : 's'}`}
            </button>
            <button type="button" className="btn-danger" disabled={saving} onClick={() => setStep('camera')}>
              Descartar
            </button>
          </div>
        </>
      )}

      {step === 'saved' && (
        <div className="card">
          <p>
            ✅ {savedCount} ejercicio{savedCount === 1 ? '' : 's'} guardado{savedCount === 1 ? '' : 's'} en la biblioteca del
            club.
          </p>
          <div className="flex gap-2 mt-3">
            <button type="button" className="btn-main flex-1" onClick={() => setStep('camera')}>
              Escanear otro
            </button>
            <a href={`#/trainings?id=${teamId}`} className="btn-main flex-1 text-center" style={{ backgroundColor: '#334155' }}>
              Ir a entrenos
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
