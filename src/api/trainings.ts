import { isAxiosError } from 'axios';
import { api, API_URL } from './client';
import type { Exercise, ExerciseFields, ManualSource, TrainingSources } from '../types';

// ------------------------------------------------------------ errores

export function aiErrorMessage(err: unknown, fallback = 'No se ha podido completar la operación.'): string {
  if (err instanceof TrainingStreamError) return err.message;
  if (!isAxiosError(err)) return fallback;
  if (err.code === 'ECONNABORTED') return 'La IA ha tardado demasiado. Prueba de nuevo.';
  const detail = err.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (err.response?.status === 503) return 'La IA está saturada en este momento. Espera unos segundos y vuelve a intentarlo.';
  if (err.response?.status === 502) return 'El servicio de IA no está disponible ahora mismo. Prueba en un rato.';
  return fallback;
}

export class TrainingStreamError extends Error {}

// ------------------------------------------------------------ manual

export async function listManuals(): Promise<ManualSource[]> {
  return (await api.get<ManualSource[]>('/trainings/manual')).data;
}

export async function uploadManual(file: File): Promise<ManualSource> {
  const form = new FormData();
  form.append('file', file);
  // Con el plan gratuito de Gemini, un manual grande tarda varios minutos en procesarse.
  return (await api.post<ManualSource>('/trainings/manual', form, { timeout: 15 * 60_000 })).data;
}

export async function deleteManual(source: string): Promise<void> {
  await api.delete(`/trainings/manual/${encodeURIComponent(source)}`);
}

// ------------------------------------------------------------ fotos y ejercicios

/** Reduce la foto antes de subirla: menos datos = subida y lectura más rápidas. */
export async function compressImage(file: Blob, maxSide = 1600, quality = 0.82): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo comprimir'))), 'image/jpeg', quality),
  );
}

export async function scanPhoto(photo: Blob): Promise<ExerciseFields[]> {
  const form = new FormData();
  form.append('file', photo, 'entreno.jpg');
  const res = await api.post<{ exercises: ExerciseFields[] }>('/trainings/scan', form, { timeout: 90_000 });
  return res.data.exercises;
}

export async function saveExercises(exercises: ExerciseFields[]): Promise<Exercise[]> {
  return (await api.post<Exercise[]>('/trainings/exercises', exercises.map((e) => ({ ...e, source: 'foto' })))).data;
}

export async function listExercises(): Promise<Exercise[]> {
  return (await api.get<Exercise[]>('/trainings/exercises')).data;
}

export async function deleteExercise(id: string): Promise<void> {
  await api.delete(`/trainings/exercises/${id}`);
}

// ------------------------------------------------------------ generación (streaming)

type StreamEvent =
  | ({ type: 'sources' } & TrainingSources)
  | { type: 'text'; text: string }
  | { type: 'done' }
  | { type: 'error'; message: string };

/**
 * Genera una sesión y va llamando a onText con cada trozo según llega.
 * Se usa fetch (no axios) porque axios no puede leer la respuesta en streaming en el navegador.
 */
export async function generateTraining(
  teamId: string,
  request: string,
  durationMin: number,
  handlers: { onSources: (s: TrainingSources) => void; onText: (t: string) => void },
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_URL}/teams/${teamId}/trainings/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('token') ?? ''}`,
    },
    body: JSON.stringify({ request, duration_min: durationMin }),
    signal,
  });

  if (!res.ok || !res.body) {
    const detail = await res.json().then((d) => d?.detail).catch(() => null);
    if (typeof detail === 'string') throw new TrainingStreamError(detail);
    if (res.status === 503) throw new TrainingStreamError('La IA está saturada en este momento. Espera unos segundos y vuelve a intentarlo.');
    throw new TrainingStreamError('No se ha podido generar el entreno.');
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const ev = JSON.parse(line) as StreamEvent;
      if (ev.type === 'sources') handlers.onSources({ exercises: ev.exercises, manual: ev.manual });
      else if (ev.type === 'text') handlers.onText(ev.text);
      else if (ev.type === 'error') throw new TrainingStreamError(ev.message);
    }
  }
}
