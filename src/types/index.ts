export type TrainingDays = 'martes_jueves' | 'lunes_miercoles';

export type AttendanceStatus = 'asistido' | 'falta_justificada' | 'falta_injustificada' | 'retraso';

export interface Team {
  id: string;
  name: string;
  trainingDays: TrainingDays;
}

export interface Player {
  id: string;
  teamId: string;
  name: string;
}

export interface Attendance {
  id: string;
  playerId: string;
  date: string;
  status: AttendanceStatus;
}

export interface Note {
  id: string;
  playerId: string;
  content: string;
  createdAt: string | null;
}

// Asistente IA (POST /teams/{team_id}/ask)
export interface AskSource {
  note_id: string;
  player_id: string;
  player_name: string;
  created_at: string;
  content: string;
  distance: number;
}

export interface AskResponse {
  answer: string;
  sources: AskSource[];
}

// Entrenos
export interface ExerciseFields {
  title: string;
  objective: string | null;
  duration_min: number | null;
  material: string | null;
  description: string;
}

export interface Exercise extends ExerciseFields {
  id: string;
  source: 'foto' | 'manual';
  created_at: string;
}

export interface ManualSource {
  source: string;
  chunks: number;
  uploaded_at: string;
}

export interface TrainingSources {
  exercises: { id: string; title: string }[];
  manual: { source: string; page: number | null }[];
}
