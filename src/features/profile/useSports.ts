import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { DEFAULT_SPORTS } from '../../lib/sports';

/** Esportes escolhidos no perfil da pessoa logada (com Mobilidade sempre disponível). */
export function useSports(): string[] {
  const [sports, setSports] = useState<string[]>(DEFAULT_SPORTS);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: session } = await supabase.auth.getSession();
      const uid = session.session?.user.id;
      if (!uid) return;
      const { data } = await supabase.from('profiles').select('sports').eq('user_id', uid).maybeSingle();
      const list = ((data?.sports as string[] | null) ?? []).filter(Boolean);
      if (!alive || list.length === 0) return;
      setSports(list.includes('Mobilidade') ? list : [...list, 'Mobilidade']);
    })();
    return () => {
      alive = false;
    };
  }, []);

  return sports;
}
