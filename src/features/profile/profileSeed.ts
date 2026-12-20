import type { ProfileInput } from './profileRepo';

// Dados iniciais do seu perfil. São só o ponto de partida: tudo pode ser editado
// na tela Mais → Perfil. Se você mudar algo aqui, só vale para perfis novos.
export const PROFILE_SEED: ProfileInput = {
  name: '',
  sex: 'masculino',
  birth_date: '1995-06-15', // estimativa a partir de 31 anos — ajuste na tela Perfil
  height_cm: 168,
  weight_kg: 88,
  sleep_goal_h: 7.5,
  health_notes:
    'Histórico de problema no joelho — prevenção de lesão é prioridade.\n' +
    'Modalidades: jiu-jitsu (faixa roxa, 3x/semana), tênis (2x/semana), academia (3x/semana), mobilidade.',
  goals: [
    'Recomposição corporal: perder gordura e ganhar massa magra',
    'Performance no jiu-jitsu sem lesionar o joelho',
    'Mobilidade e prevenção de lesão',
  ],
  timezone: 'America/Sao_Paulo',
};
