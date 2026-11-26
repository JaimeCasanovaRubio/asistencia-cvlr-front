import { useState } from 'react';
import { isAxiosError } from 'axios';
import type { FormEvent } from 'react';
import { askTeamAssistant } from '../api/ask';
import type { AskResponse, Player, Team } from '../types';

interface Props {
  team: Team;
  players: Player[];
  /** Jugadora preseleccionada (cuando se entra desde su menú). */
  initialPlayerId?: string;
}

const EXAMPLES = [
  '¿Quién ha faltado más este mes?',
  '¿Qué jugadoras tienen problemas en recepción?',
  '¿Qué tal ha evolucionado en los últimos entrenos?',
];

function errorMessage(err: unknown): string {
  if (!isAxiosError(err)) return 'No se ha podido obtener respuesta.';
  if (err.code === 'ECONNABORTED') return 'La IA ha tardado demasiado. Prueba de nuevo.';
  const status = err.response?.status;
  if (status === 503) return 'La IA está saturada en este momento. Espera unos segundos y vuelve a preguntar.';
  if (status === 502) return 'El servicio de IA no está disponible ahora mismo. Prueba en un rato.';
  if (status === 403) return 'No tienes permiso sobre este equipo.';
  if (status === 422) return 'La pregunta debe tener entre 3 y 1000 caracteres.';
  const detail = err.response?.data?.detail;
  return typeof detail === 'string' ? detail : 'No se ha podido obtener respuesta.';
}

export function TeamAssistant({ team, players, initialPlayerId = '' }: Props) {
  const [question, setQuestion] = useState('');
  const [playerId, setPlayerId] = useState(initialPlayerId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResponse | null>(null);
  const [showSources, setShowSources] = useState(false);

  const teamPlayers = players.filter((p) => p.teamId === team.id);
  const backHref = initialPlayerId
    ? `#/player-menu?team=${team.id}&player=${initialPlayerId}`
    : `#/team?id=${team.id}`;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3 || loading) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setShowSources(false);
    try {
      setResult(await askTeamAssistant(team.id, q, playerId || undefined));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container-app">
      <div className="card">
        <a href={backHref}>← Volver</a>
        <h1 className="mt-2">🤖 Asistente · {team.name}</h1>
        <p className="muted">
          Pregunta sobre las notas y la asistencia del equipo. Responde solo con los datos guardados.
        </p>
      </div>

      <div className="card">
        <form onSubmit={handleSubmit}>
          <label className="text-xs text-slate-400 block mb-1">Sobre quién:</label>
          <select value={playerId} onChange={(e) => setPlayerId(e.target.value)} disabled={loading}>
            <option value="">Todo el equipo</option>
            {teamPlayers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <textarea
            className="mt-3"
            value={question}
            rows={3}
            maxLength={1000}
            disabled={loading}
            placeholder="Ej: ¿Qué jugadoras necesitan trabajar más el saque?"
            onChange={(e) => setQuestion(e.target.value)}
            style={{ width: '100%', resize: 'vertical', backgroundColor: '#0f172a', color: '#f8fafc' }}
          />

          <div className="flex flex-wrap gap-2 mt-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={loading}
                onClick={() => setQuestion(ex)}
                className="text-xs text-slate-400 bg-transparent border border-slate-600 rounded-full px-2 py-1 cursor-pointer hover:text-slate-200"
              >
                {ex}
              </button>
            ))}
          </div>

          <div className="flex justify-end mt-3">
            <button type="submit" className="btn-main" disabled={loading || question.trim().length < 3}>
              {loading ? 'Pensando…' : 'Preguntar'}
            </button>
          </div>
        </form>
      </div>

      {error && (
        <div className="card">
          <p className="text-red-400">{error}</p>
        </div>
      )}

      {result && (
        <div className="card">
          <h1>Respuesta</h1>
          <p style={{ whiteSpace: 'pre-wrap' }}>{result.answer || 'Sin respuesta.'}</p>

          <div className="mt-4">
            {result.sources.length === 0 ? (
              <p className="muted">No se ha usado ninguna nota (solo estadísticas de asistencia).</p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowSources((v) => !v)}
                  className="text-xs text-slate-400 bg-transparent border-none cursor-pointer p-0 hover:underline"
                >
                  {showSources ? '▾' : '▸'} {result.sources.length} nota
                  {result.sources.length === 1 ? '' : 's'} consultada
                  {result.sources.length === 1 ? '' : 's'}
                </button>
                {showSources && (
                  <ul className="mt-2" style={{ margin: 0, paddingLeft: '1.1rem' }}>
                    {result.sources.map((s) => (
                      <li key={s.note_id} className="mb-2">
                        <span className="muted">
                          {s.player_name} · {new Date(s.created_at).toLocaleDateString('es-ES')} · relevancia{' '}
                          {Math.round((1 - s.distance) * 100)}%
                        </span>
                        <div>{s.content}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
