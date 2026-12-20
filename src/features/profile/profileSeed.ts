import type { ProfileInput } from './profileRepo';

// Valores iniciais de uma conta NOVA (ex.: de um familiar). São neutros, sem dados pessoais.
// Cada pessoa ajusta os próprios dados em Mais → Perfil.
// Sua conta já existente não é alterada por este arquivo.
export const PROFILE_SEED: ProfileInput = {
  name: '',
  sex: 'masculino',
  birth_date: null,
  height_cm: null,
  weight_kg: null,
  sleep_goal_h: 7.5,
  health_notes: '',
  goals: [],
  sports: [],
  timezone: 'America/Sao_Paulo',
};

// Valores usados no cálculo de metas quando o perfil ainda não tem peso, altura ou data de nascimento.
// São neutros de propósito: só servem de ponto de partida até a pessoa preencher o próprio perfil.
export const DEFAULT_BODY = {
  weightKg: 70,
  heightCm: 170,
  birthDate: '1990-01-01',
} as const;
