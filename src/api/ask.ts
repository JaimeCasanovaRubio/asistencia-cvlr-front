import { api } from './client';
import type { AskResponse } from '../types';

/** Pregunta al asistente IA sobre las notas y la asistencia de un equipo. */
export async function askTeamAssistant(
  teamId: string,
  question: string,
  playerId?: string,
): Promise<AskResponse> {
  const res = await api.post<AskResponse>(
    `/teams/${teamId}/ask`,
    { question, player_id: playerId || null },
    // La IA puede tardar (y Render arranca en frío): margen amplio.
    { timeout: 90_000 },
  );
  return res.data;
}
