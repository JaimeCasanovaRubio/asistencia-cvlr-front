import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Markdown } from '../components/Markdown';
import {
  aiErrorMessage,
  deleteExercise,
  deleteManual,
  generateTraining,
  listExercises,
  listManuals,
  uploadManual,
} from '../api/trainings';
import type { Exercise, ManualSource, Team, TrainingSources } from '../types';

const DURATIONS = [60, 75, 90, 120];

const EXAMPLES = [
  'Recepción de saque flotante y transición a ataque',
  'Defensa y bloqueo para parejas que empiezan',
  'Sesión con mucho viento: control de balón',
];

export function Trainings({ team }: { team: Team }) {
  // ---------------------------------------------------------- generación
  const [request, setRequest] = useState('');
  const [duration, setDuration] = useState(90);
  const [generating, setGenerating] = useState(false);
  const [output, setOutput] = useState('');
  const [sources, setSources] = useState<TrainingSources | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    const q = request.trim();
    if (q.length < 3 || generating) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenerating(true);
    setGenError(null);
    setOutput('');
    setSources(null);
    try {
      await generateTraining(
        team.id,
        q,
        duration,
        { onSources: setSources, onText: (t) => setOutput((prev) => prev + t) },
        controller.signal,
      );
    } catch (err) {
      if (!controller.signal.aborted) setGenError(aiErrorMessage(err, 'No se ha podido generar el entreno.'));
    } finally {
      if (abortRef.current === controller) setGenerating(false);
    }
  };

  // ---------------------------------------------------------- biblioteca y manual
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [manuals, setManuals] = useState<ManualSource[] | null>(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [openExercise, setOpenExercise] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [libError, setLibError] = useState<string | null>(null);

  useEffect(() => {
    listExercises().then(setExercises).catch(() => setExercises([]));
    listManuals().then(setManuals).catch(() => setManuals([]));
  }, []);

  const handleDeleteExercise = async (ex: Exercise) => {
    if (!confirm(`¿Borrar el ejercicio "${ex.title}"?`)) return;
    try {
      await deleteExercise(ex.id);
      setExercises((list) => list?.filter((e) => e.id !== ex.id) ?? null);
    } catch (err) {
      setLibError(aiErrorMessage(err, 'No se ha podido borrar el ejercicio.'));
    }
  };

  const handleUploadManual = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setLibError(null);
    try {
      const m = await uploadManual(file);
      setManuals((list) => [...(list ?? []).filter((x) => x.source !== m.source), m]);
    } catch (err) {
      setLibError(aiErrorMessage(err, 'No se ha podido subir el manual.'));
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteManual = async (m: ManualSource) => {
    if (!confirm(`¿Quitar el manual "${m.source}"? La IA dejará de usarlo.`)) return;
    try {
      await deleteManual(m.source);
      setManuals((list) => list?.filter((x) => x.source !== m.source) ?? null);
    } catch (err) {
      setLibError(aiErrorMessage(err, 'No se ha podido quitar el manual.'));
    }
  };

  const hasSources = sources && (sources.exercises.length > 0 || sources.manual.length > 0);
  const manualPages = sources
    ? [...new Set(sources.manual.map((m) => m.page).filter((p): p is number => p !== null))].sort((a, b) => a - b)
    : [];

  return (
    <div className="container-app">
      <div className="card">
        <a href={`#/team?id=${team.id}`}>← {team.name}</a>
        <h1 className="mt-2">🏐 Entrenos · {team.name}</h1>
        <p className="muted">
          Genera sesiones a partir del manual del club y de los ejercicios que habéis escaneado.
        </p>
        <a href={`#/trainings-scan?id=${team.id}`} className="btn-main inline-block mt-3">
          📷 Escanear entreno
        </a>
      </div>

      {/* ------------------------------------------------ generar */}
      <div className="card">
        <form onSubmit={handleGenerate}>
          <label className="text-xs text-slate-400 block mb-1">¿Qué quieres trabajar?</label>
          <textarea
            value={request}
            rows={3}
            maxLength={1000}
            disabled={generating}
            placeholder="Ej: recepción y side-out, que vienen 8 jugadoras"
            onChange={(e) => setRequest(e.target.value)}
            style={{ width: '100%', resize: 'vertical', backgroundColor: '#0f172a', color: '#f8fafc' }}
          />

          <div className="flex flex-wrap gap-2 mt-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={generating}
                onClick={() => setRequest(ex)}
                className="text-xs text-slate-400 bg-transparent border border-slate-600 rounded-full px-2 py-1 cursor-pointer hover:text-slate-200"
              >
                {ex}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 mt-3">
            <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} disabled={generating}>
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d} min
                </option>
              ))}
            </select>
            <button type="submit" className="btn-main" disabled={generating || request.trim().length < 3}>
              {generating ? 'Generando…' : 'Generar entreno'}
            </button>
          </div>
        </form>
      </div>

      {genError && (
        <div className="card">
          <p className="text-red-400">{genError}</p>
        </div>
      )}

      {(generating || output) && (
        <div className="card">
          {output ? <Markdown text={output} /> : <p className="muted">Preparando la sesión…</p>}
          {generating && output && <p className="muted mt-2">Escribiendo…</p>}

          {!generating && hasSources && (
            <p className="muted mt-4">
              Basado en
              {sources!.exercises.length > 0 && ` ${sources!.exercises.length} ejercicios del club`}
              {sources!.exercises.length > 0 && manualPages.length > 0 && ' y'}
              {manualPages.length > 0 && ` el manual (p. ${manualPages.join(', ')})`}.
            </p>
          )}
        </div>
      )}

      {libError && (
        <div className="card">
          <p className="text-red-400">{libError}</p>
        </div>
      )}

      {/* ------------------------------------------------ biblioteca */}
      <div className="card">
        <button
          type="button"
          onClick={() => setShowLibrary((v) => !v)}
          className="w-full flex justify-between items-center bg-transparent border-none text-slate-100 cursor-pointer p-0 font-semibold"
        >
          <span>📚 Ejercicios del club {exercises ? `(${exercises.length})` : ''}</span>
          <span>{showLibrary ? '▾' : '▸'}</span>
        </button>

        {showLibrary && (
          <div className="mt-2">
            {exercises === null && <p className="muted">Cargando…</p>}
            {exercises?.length === 0 && (
              <p className="muted">Aún no hay ejercicios. Escanea una hoja o una pizarra para empezar.</p>
            )}
            {exercises?.map((ex) => (
              <div key={ex.id} className="row" style={{ display: 'block' }}>
                <div className="flex justify-between items-start gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenExercise((id) => (id === ex.id ? null : ex.id))}
                    className="text-left bg-transparent border-none text-slate-100 cursor-pointer p-0"
                  >
                    <b>{ex.title}</b>
                    <div className="muted">
                      {[ex.duration_min && `${ex.duration_min} min`, ex.objective].filter(Boolean).join(' · ')}
                    </div>
                  </button>
                  <button type="button" className="btn-danger" onClick={() => handleDeleteExercise(ex)}>
                    Borrar
                  </button>
                </div>
                {openExercise === ex.id && (
                  <div className="text-sm mt-2" style={{ whiteSpace: 'pre-wrap' }}>
                    {ex.description}
                    {ex.material && <div className="muted mt-1">Material: {ex.material}</div>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ------------------------------------------------ manual */}
      <div className="card">
        <button
          type="button"
          onClick={() => setShowManual((v) => !v)}
          className="w-full flex justify-between items-center bg-transparent border-none text-slate-100 cursor-pointer p-0 font-semibold"
        >
          <span>📖 Manual del club {manuals ? `(${manuals.length})` : ''}</span>
          <span>{showManual ? '▾' : '▸'}</span>
        </button>

        {showManual && (
          <div className="mt-2">
            {manuals?.length === 0 && <p className="muted">No hay ningún manual subido.</p>}
            {manuals?.map((m) => (
              <div key={m.source} className="row">
                <div>
                  <b className="text-sm">{m.source}</b>
                  <div className="muted">
                    {m.chunks} fragmentos · {new Date(m.uploaded_at).toLocaleDateString('es-ES')}
                  </div>
                </div>
                <button type="button" className="btn-danger" onClick={() => handleDeleteManual(m)}>
                  Quitar
                </button>
              </div>
            ))}

            <label className={`btn-main inline-block mt-3 ${uploading ? 'opacity-60' : ''}`}>
              {uploading ? 'Procesando manual… (puede tardar unos minutos)' : 'Subir PDF'}
              <input type="file" accept="application/pdf" hidden disabled={uploading} onChange={handleUploadManual} />
            </label>
            <p className="muted mt-2">Si subes un PDF con el mismo nombre, sustituye al anterior.</p>
          </div>
        )}
      </div>
    </div>
  );
}
