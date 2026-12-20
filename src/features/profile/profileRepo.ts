import { supabase } from '../../lib/supabase';
import { PROFILE_SEED } from './profileSeed';

export type Sex = 'masculino' | 'feminino' | 'outro';

export interface ProfileInput {
  name: string;
  sex: Sex;
  birth_date: string | null; // formato AAAA-MM-DD
  height_cm: number | null;
  weight_kg: number | null;
  sleep_goal_h: number;
  health_notes: string;
  goals: string[];
  sports: string[];
  timezone: string;
}

export interface Profile extends ProfileInput {
  user_id: string;
  created_at: string;
  updated_at: string;
}

/** Busca o perfil do usuário logado. Se ainda não existir, cria com o seed. */
export async function getOrCreateProfile(userId: string): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data) return data as Profile;

  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert({ ...PROFILE_SEED, user_id: userId })
    .select('*')
    .single();
  if (insertError) throw new Error(insertError.message);
  return created as Profile;
}

export async function saveProfile(userId: string, input: ProfileInput): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update(input)
    .eq('user_id', userId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as Profile;
}
