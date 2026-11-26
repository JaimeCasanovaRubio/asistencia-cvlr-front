import { useState, useEffect } from 'react';
import { Login } from './pages/Login';
import { TeamAssistant } from './pages/TeamAssistant';
import { Trainings } from './pages/Trainings';
import { TrainingScan } from './pages/TrainingScan';
import { api } from './api/client';
import type { Team, Player, Attendance, TrainingDays } from './types';
import { getTrainingDatesForTeam } from './utils/dates';
import {
  nextStatus,
  statusInfo,
  getPlayerAttendancePercent,
  getTeamAttendancePercent,
} from './utils/attendance';

export default function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));

  // Estados sincronizados con la Base de Datos
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [attendances, setAttendances] = useState<Attendance[]>([]);
  const [loading, setLoading] = useState(false);
  // Hash Router idéntico (#/, #/team?id=..., #/player?team=...&player=...)
  const [routeHash, setRouteHash] = useState(window.location.hash || '#/');

  useEffect(() => {
    const onHashChange = () => setRouteHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Formulario nuevo equipo
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamDays, setNewTeamDays] = useState<TrainingDays>('martes_jueves');

  // Formulario nuevo jugador
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newCoachEmail, SetNewCoachEmail] = useState("");

  // Fecha seleccionada
  const today = new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [playerNotes, setPlayerNotes] = useState<Record<string, string>>({});
  const [playerNoteList, setPlayerNoteList] = useState<Record<string, any[]>>({});
  const [notesError, setNotesError] = useState<string | null>(null);

  const normalizeNote = (raw: any, playerId: string) => {
    const source = raw && typeof raw === 'object' ? raw : { content: raw ?? '' };

    return {
      id: String(source?.id ?? `${playerId}-${Date.now()}`),
      playerId: String(source?.player_id ?? source?.playerId ?? playerId),
      content: String(
        source?.content ?? source?.note ?? source?.text ?? source?.description ?? source?.message ?? ''
      ).trim(),
      createdAt: source?.created_at ?? source?.createdAt ?? source?.date ?? null,
    };
  };

  const loadPlayerNotes = async (playerId: string) => {
    if (!playerId) return;

    try {
      setNotesError(null);
      const res = await api.get(`/notes/player/${playerId}`);
      const rawNotes = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.notes)
          ? res.data.notes
          : Array.isArray(res.data?.data)
            ? res.data.data
            : [];

      setPlayerNoteList((prev) => ({
        ...prev,
        [playerId]: rawNotes.map((note: any) => normalizeNote(note, playerId)),
      }));
    } catch (err) {
      console.error(`Error al cargar notas del jugador ${playerId}:`, err);
      setNotesError('No se puede conectar con la API de notas en este momento.');
    }
  };

  const savePlayerNote = async (playerId: string, content: string) => {
    const value = content.trim();
    if (!value) return;

    try {
      setNotesError(null);
      const payload = { content: value };

      const res = await api.post(`/notes/player/${playerId}`, payload);
      const created = normalizeNote(
        Array.isArray(res.data) ? res.data[0] : res.data,
        playerId
      );

      setPlayerNoteList((prev) => ({
        ...prev,
        [playerId]: [created, ...(prev[playerId] || [])],
      }));
      setPlayerNotes((prev) => ({ ...prev, [playerId]: '' }));
    } catch (err: any) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.message ||
        'No se ha podido guardar la nota';
      setNotesError(msg);
    }
  };

  // 1. CARGA INICIAL DE EQUIPOS DESDE FASTAPI
  const fetchTeams = async () => {
    try {
      setLoading(true);
      const res = await api.get('/teams');
      // Adaptar formato por si FastAPI usa snake_case (training_days)
      const mapped = res.data.map((t: any) => ({
        id: String(t.id),
        name: t.name,
        trainingDays: t.training_days || t.trainingDays || 'martes_jueves',
      }));
      setTeams(mapped);
    } catch (err) {
      console.error('Error al cargar equipos:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchTeams();
    }
  }, [token]);

  // Desglosar la ruta actual
  const [path, queryString] = routeHash.split('?');
  const params = new URLSearchParams(queryString || '');
  const activeTeamId = params.get('id') || params.get('team') || '';

  // 2. CARGA DE JUGADORES Y ASISTENCIAS DEL EQUIPO SELECCIONADO
  const fetchTeamData = async (teamId: string) => {
    if (!teamId) return;
    try {
      setLoading(true);
      // Peticiones en paralelo al backend
      const [resPlayers, resAttendances] = await Promise.all([
        api.get(`/player/team/${teamId}`),
        api.get(`/teams/${teamId}/attendances`),
      ]);

      setPlayers(
        resPlayers.data.map((p: any) => ({
          id: String(p.id),
          teamId: String(teamId),
          name: p.name,
        }))
      );

      setAttendances(
        resAttendances.data.map((a: any) => ({
          id: String(a.id),
          playerId: String(a.player_id || a.playerId),
          date: a.date,
          status: a.status,
        }))
      );
    } catch (err) {
      console.error('Error al cargar datos del equipo:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token && activeTeamId) {
      fetchTeamData(activeTeamId);
    }
  }, [token, activeTeamId]);

  const notesPlayerId = params.get('player') || '';
    useEffect(() => {
      if (token && path === '#/player-notes' && notesPlayerId) {
        loadPlayerNotes(notesPlayerId);
      }
    }, [token, path, notesPlayerId]);

  const handleLogout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setTeams([]);
    setPlayers([]);
    setAttendances([]);
  };

  if (!token) {
    return <Login onLoginSuccess={() => setToken(localStorage.getItem('token'))} />;
  }

  // ------------------------------------------------------------
  // PANTALLA 1: Lista de Equipos (#/)
  // ------------------------------------------------------------
  if (path === '#/' || !path) {
    const handleAddTeam = async (e: any) => {
      e.preventDefault();
      if (!newTeamName.trim()) return;
      try {
        const res = await api.post('/teams/create', {
          name: newTeamName,
          training_days: newTeamDays,
        });

        const created: Team = {
          id: String(res.data.id),
          name: res.data.name,
          trainingDays: res.data.training_days || res.data.trainingDays,
        };

        setTeams([...teams, created]);
        setNewTeamName('');
      } catch (err) {
        alert('Error al crear el equipo en la base de datos');
      }
    };

    const handleDeleteTeam = async (teamId: string) => {
      if (!confirm('¿Eliminar equipo y sus jugadores en Neon?')) return;

      try {
        await api.delete(`/teams/${teamId}`);
        setTeams(teams.filter((t) => t.id !== teamId));
      } catch (err) {
        alert('Error al eliminar equipo de la base de datos');
      }
    };

    return (
      <div className="container-app">
        <div className="flex justify-between items-center mb-3 px-1">
          <span className="text-xs text-slate-400">CVLR Asistencia</span>
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs text-red-400 hover:underline bg-transparent border-none cursor-pointer p-0"
          >
            Cerrar sesión
          </button>
        </div>

        <div className="card">
          <h1>🏟️️ Mis Equipos</h1>
          <form onSubmit={handleAddTeam} className="row-form flex-col sm:flex-row">
            <input
              type="text"
              placeholder="Nombre del equipo (ej: Benjamines)"
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
            />
            <select
              value={newTeamDays}
              onChange={(e) => setNewTeamDays(e.target.value as TrainingDays)}
            >
              <option value="martes_jueves">Martes y Jueves</option>
              <option value="lunes_miercoles">Lunes y Miércoles</option>
            </select>
            <button 
            type="submit" 
            className="btn-main">+ Crear equipo
            </button>
          </form>
        </div>

        <div className="card">
          <h1>📋 Lista</h1>
          {loading && teams.length === 0 ? (
            <p className="muted">Cargando equipos desde la base de datos...</p>
          ) : teams.length === 0 ? (
            <p className="muted">No hay equipos en la base de datos. Crea uno arriba.</p>
          ) : (
            teams.map((t) => {
              const pct = getTeamAttendancePercent(t.id, players, attendances);
              const count = players.filter((p) => p.teamId === t.id).length;
              const days = t.trainingDays === 'martes_jueves' ? 'Mar/Jue' : 'Lun/Mié';
              return (
                <div key={t.id} className="row">
                  <div>
                    <a href={`#/team?id=${t.id}`}>
                      <b>{t.name}</b>
                    </a>
                    <div className="muted">
                      {days} · {count} jugadores · {pct}%
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-danger"
                    onClick={() => handleDeleteTeam(t.id)}
                  >
                    ✕
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------
  // PANTALLA 2: Detalle de Equipo (#/team?id=...)
  // ------------------------------------------------------------
  if (path === '#/team') {
    const teamId = params.get('id') || '';
    const team = teams.find((t) => t.id === teamId);

    if (!team) {
      return (
        <div className="container-app">
          <div className="card">
            <p className="muted">Buscando datos del equipo...</p>
            <a href="#/">← Volver a equipos</a>
          </div>
        </div>
      );
    }

    const dates = getTrainingDatesForTeam(team.trainingDays);
    const effectiveDate = dates.includes(selectedDate) ? selectedDate : dates[0] || today;
    const teamPlayers = players.filter((p) => p.teamId === team.id);
    const teamPct = getTeamAttendancePercent(team.id, players, attendances);

    const handleAddPlayer = async (e: any) => {
      e.preventDefault();
      if (!newPlayerName.trim()) return;

      try {
        const res = await api.post(`/player`, {
          name: newPlayerName.trim(),
          team_id: team.id,
        });

        const created: Player = {
          id: String(res.data.id),
          teamId: team.id,
          name: res.data.name,
        };

        setPlayers([...players, created]);
        setNewPlayerName('');
      } catch (err) {
        alert('Error al añadir jugador al servidor');
      }
    };

    const handleDeletePlayer = async (playerId: string) => {
      if (!confirm('¿Quitar jugador de la base de datos?')) return;

      try {
        await api.delete(`/players/${playerId}`);
        setPlayers(players.filter((p) => p.id !== playerId));
        setAttendances(attendances.filter((a) => a.playerId !== playerId));
      } catch (err) {
        alert('Error al borrar jugador');
      }
    };

    const handleCycleStatus = async (playerId: string) => {
      const existing = attendances.find(
        (a) => a.playerId === playerId && a.date === effectiveDate
      );
      const next = nextStatus(existing?.status);

      try {
        // Enviar a FastAPI el nuevo estado para este jugador y fecha
        const res = await api.post('/attendance', {
          player_id: playerId,
          date: effectiveDate,
          status: next,
        });

        const updatedAttendance: Attendance = {
          id: String(res.data.id || existing?.id || Math.random()),
          playerId,
          date: effectiveDate,
          status: next,
        };

        if (existing) {
          setAttendances(
            attendances.map((a) => (a.id === existing.id ? updatedAttendance : a))
          );
        } else {
          setAttendances([...attendances, updatedAttendance]);
        }
      } catch (err) {
        alert('Error al guardar asistencia en el servidor');
      }
    };

    const handleAddNewCoach = async (e: any) => {
      e.preventDefault();
      if (!newCoachEmail.trim()) return;

      try {
        const res = await api.post("/teams/add_coach", {
        coach_email: newCoachEmail.trim(),
        team_id: team.id,
        });
        alert(res.data.message || "Entrenador añadido con éxito");
      } catch (err: any) {
        const msg = err.response?.data?.detail || "No se ha podido realizar la acción";
        alert(msg);
      }
    };

    return (
      <div className="container-app">
        <div className="card">
          <a href="#/">← Equipos</a>
          <h1 className="mt-2">{team.name}</h1>
          <div className="muted mb-3">
            {team.trainingDays === 'martes_jueves' ? 'Martes y Jueves' : 'Lunes y Miércoles'} · General {teamPct}%
          </div>

          <label className="text-xs text-slate-400 block mb-1">Fecha de entreno:</label>
          <select
            value={effectiveDate}
            onChange={(e) => setSelectedDate(e.target.value)}
          >
            {dates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap gap-2 mt-3">
            <a href={`#/team-assistant?id=${team.id}`} className="btn-main inline-block">
              🤖 Preguntar al asistente
            </a>
            <a href={`#/trainings?id=${team.id}`} className="btn-main inline-block">
              🏐 Entrenos
            </a>
          </div>
        </div>

        <div className="card">
          <form onSubmit={handleAddPlayer} className="row-form">
            <input
              type="text"
              placeholder="Nombre del jugador"
              value={newPlayerName}
              onChange={(e) => setNewPlayerName(e.target.value)}
            />
            <button type="submit" className="btn-main">+ Añadir</button>
          </form>
        </div>

        <div className="card">
          <h1>📋 Pasar lista ({effectiveDate})</h1>
          {teamPlayers.length === 0 ? (
            <p className="muted">Sin jugadores. Añade uno arriba.</p>
          ) : (
            teamPlayers.map((p) => {
              const att = attendances.find(
                (a) => a.playerId === p.id && a.date === effectiveDate
              );
              const info = statusInfo(att?.status);
              const playerPct = getPlayerAttendancePercent(p.id, attendances);

              return (
                <div key={p.id} className="row">
                  <div>
                    <a href={`#/player-menu?team=${team.id}&player=${p.id}`}>
                      <b>{p.name}</b>
                    </a>
                    <div className="muted">{playerPct}% asistencia</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn-status"
                      onClick={() => handleCycleStatus(p.id)}
                      style={{ borderColor: info.color, color: info.color }}
                    >
                      {info.label}
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => handleDeletePlayer(p.id)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })
          )}

          <form onSubmit={handleAddNewCoach} className="row-form">
            <input
              type="text"
              placeholder="Email Entrenador"
              value={newCoachEmail}
              onChange={(e) => SetNewCoachEmail(e.target.value)}
            />
            <button type="submit" className="btn-main">Agregar</button>
          </form>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------
  // PANTALLA 3: Menú del Jugador (#/player-menu?team=...&player=...)
  // ------------------------------------------------------------
  if (path === '#/player-menu') {
    const teamId = params.get('team') || '';
    const playerId = params.get('player') || '';
    const team = teams.find((t) => t.id === teamId);
    const player = players.find((p) => p.id === playerId);

    if (!team || !player) {
      return (
        <div className="container-app">
          <div className="card">
            <p className="muted">Cargando jugador...</p>
            <a href={`#/team?id=${teamId}`}>← Volver al equipo</a>
          </div>
        </div>
      );
    }

    return (
      <div className="container-app">
        <div className="card">
          <a href={`#/team?id=${team.id}`}>← {team.name}</a>
          <h1 className="mt-2">{player.name}</h1>
          <p className="muted">Selecciona qué quieres consultar</p>
        </div>

        <div className="card">
          <div className="row">
            <div>
              <b>Asistencia</b>
              <div className="muted">Revisa y marca la presencia del jugador</div>
            </div>
            <a href={`#/player?team=${team.id}&player=${player.id}`} className="btn-main">
              Abrir
            </a>
          </div>

          <div className="row">
            <div>
              <b>Notas</b>
              <div className="muted">Añade comentarios o incidencias</div>
            </div>
            <a href={`#/player-notes?team=${team.id}&player=${player.id}`} className="btn-main">
              Abrir
            </a>
          </div>

          <div className="row">
            <div>
              <b>Asistente IA</b>
              <div className="muted">Pregunta sobre sus notas y asistencia</div>
            </div>
            <a
              href={`#/team-assistant?id=${team.id}&player=${player.id}`}
              className="btn-main"
            >
              Abrir
            </a>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------
  // PANTALLA 4: Notas del Jugador (#/player-notes?team=...&player=...)
  // ------------------------------------------------------------
  if (path === '#/player-notes') {
    const teamId = params.get('team') || '';
    const playerId = params.get('player') || '';
    const team = teams.find((t) => t.id === teamId);
    const player = players.find((p) => p.id === playerId);

    if (!team || !player) {
      return (
        <div className="container-app">
          <div className="card">
            <p className="muted">Cargando notas...</p>
            <a href={`#/team?id=${teamId}`}>← Volver al equipo</a>
          </div>
        </div>
      );
    }

    const currentNote = playerNotes[player.id] || '';
    const notes = playerNoteList[player.id] || [];

    return (
      <div className="container-app">
        <div className="card">
          <a href={`#/player-menu?team=${team.id}&player=${player.id}`}>← Volver</a>
          <h1 className="mt-2">Notas de {player.name}</h1>
          <p className="muted">Escribe información útil sobre el jugador.</p>
        </div>

        <div className="card">
          {notesError && (
            <p
              className="muted"
              style={{
                border: '1px solid #334155',
                borderRadius: 8,
                padding: '8px 10px',
                marginBottom: 12,
                background: 'transparent',
                color: '#cbd5e1',
              }}
            >
              {notesError}
            </p>
          )}

          <textarea
            value={currentNote}
            rows={6}
            placeholder="Ej: Buen trabajo en defensa, necesita mejorar el pase..."
            onChange={(e) =>
              setPlayerNotes((prev) => ({
                ...prev,
                [player.id]: e.target.value,
              }))
            }
            style={{ width: '100%', resize: 'vertical', backgroundColor: '#0f172a', color: '#f8fafc' }}
          />

          <div className="flex justify-between items-center mt-3">
            <span className="muted">
              {notes.length} nota{notes.length === 1 ? '' : 's'} guardada{notes.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              className="btn-main"
              onClick={() => savePlayerNote(player.id, currentNote)}
            >
              Guardar nota
            </button>
          </div>

          <div className="mt-4">
            <div className="text-xs text-slate-400 mb-2">Notas anteriores</div>
            {notes.length === 0 ? (
              <p className="muted">
                {notesError ? 'No se pudieron cargar las notas, pero puedes escribir una nueva.' : 'Todavía no hay notas para este jugador.'}
              </p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                {notes.map((note, idx) => (
                  <li key={`${player.id}-${note.id || idx}`} className="mb-2">
                    {note.content}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------
  // PANTALLA 5: Asistente IA (#/team-assistant?id=...[&player=...])
  // ------------------------------------------------------------
  if (path === '#/team-assistant') {
    const team = teams.find((t) => t.id === activeTeamId);

    if (!team) {
      return (
        <div className="container-app">
          <div className="card">
            <p className="muted">Cargando equipo...</p>
            <a href="#/">← Volver a equipos</a>
          </div>
        </div>
      );
    }

    return (
      <TeamAssistant
        key={`${team.id}-${notesPlayerId}`}
        team={team}
        players={players}
        initialPlayerId={notesPlayerId}
      />
    );
  }

  // ------------------------------------------------------------
  // PANTALLA 6: Entrenos (#/trainings?id=...) y escáner (#/trainings-scan?id=...)
  // ------------------------------------------------------------
  if (path === '#/trainings-scan') {
    // La cámara no necesita esperar a que carguen los equipos.
    return <TrainingScan teamId={activeTeamId} />;
  }

  if (path === '#/trainings') {
    const team = teams.find((t) => t.id === activeTeamId);

    if (!team) {
      return (
        <div className="container-app">
          <div className="card">
            <p className="muted">Cargando equipo...</p>
            <a href="#/">← Volver a equipos</a>
          </div>
        </div>
      );
    }

    return <Trainings key={team.id} team={team} />;
  }

  // ------------------------------------------------------------
  // PANTALLA 3: Historial del Jugador (#/player?team=...&player=...)
  // ------------------------------------------------------------
  if (path === '#/player') {
    const teamId = params.get('team') || '';
    const playerId = params.get('player') || '';
    const team = teams.find((t) => t.id === teamId);
    const player = players.find((p) => p.id === playerId);

    if (!team || !player) {
      return (
        <div className="container-app">
          <div className="card">
            <p className="muted">Cargando historial...</p>
            <a href={`#/team?id=${teamId}`}>← Volver al equipo</a>
          </div>
        </div>
      );
    }

    const dates = getTrainingDatesForTeam(team.trainingDays);
    const playerAttendances = attendances.filter((a) => a.playerId === player.id);
    const markedCount = playerAttendances.length;
    const playerPct = getPlayerAttendancePercent(player.id, attendances);

    const handleCyclePlayerDate = async (date: string) => {
      const existing = attendances.find(
        (a) => a.playerId === player.id && a.date === date
      );
      const next = nextStatus(existing?.status);

      try {
        const res = await api.post('/attendance', {
          player_id: player.id,
          date,
          status: next,
        });

        const updatedAttendance: Attendance = {
          id: String(res.data.id || existing?.id || Math.random()),
          playerId: player.id,
          date,
          status: next,
        };

        if (existing) {
          setAttendances(
            attendances.map((a) => (a.id === existing.id ? updatedAttendance : a))
          );
        } else {
          setAttendances([...attendances, updatedAttendance]);
        }
      } catch (err) {
        alert('Error al actualizar fecha en la base de datos');
      }
    };

    return (
      <div className="container-app">
        <div className="card">
          <a href={`#/team?id=${team.id}`}>← {team.name}</a>
          <h1 className="mt-2">{player.name}</h1>
          <div className="muted">
            {markedCount}/{dates.length} días marcados · {playerPct}% asistencia
          </div>
          <p className="muted mt-2">
            Toca una fecha para ciclar: ✓ → ⚠ → ✗ → ⏱ → ✓ ...
          </p>
        </div>

        <div className="card">
          {dates.map((d) => {
            const att = attendances.find(
              (a) => a.playerId === player.id && a.date === d
            );
            const info = statusInfo(att?.status);
            return (
              <div key={d} className="row">
                <span>{d}</span>
                <button
                  type="button"
                  className="btn-status"
                  onClick={() => handleCyclePlayerDate(d)}
                  style={{ borderColor: info.color, color: info.color }}
                >
                  {info.label}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return null;
}