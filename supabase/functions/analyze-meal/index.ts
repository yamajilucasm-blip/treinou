// Edge Function: analisa a foto do prato com a API da Anthropic (Claude, com visão).
// A chave ANTHROPIC_API_KEY fica só no Supabase (secrets). Nunca vai para o frontend.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

const SYSTEM_PROMPT = `Você é um nutricionista que estima macronutrientes a partir de fotos de pratos.
Considere a culinária BRASILEIRA: arroz, feijão (inclusive feijão preto e tropeiro), farofa, carne de panela,
frango grelhado, ovo, mandioca, batata, legumes, saladas, pão francês, tapioca, pão de queijo, café com leite, frutas.
Estime porções em medidas caseiras (ex.: "1 concha", "2 colheres de sopa", "1 filé médio", "1 pão francês")
e em gramas quando possível. Seja realista: prefira estimativas conservadoras e indique a confiança.
Responda SOMENTE com um objeto JSON válido, sem texto antes ou depois, neste formato:
{
  "items": [
    { "name": "string", "portion": "string", "kcal": number, "protein_g": number, "carb_g": number, "fat_g": number }
  ],
  "total": { "kcal": number, "protein_g": number, "carb_g": number, "fat_g": number },
  "confidence": "baixa" | "media" | "alta",
  "notes": "string curta em português"
}
Os nomes dos alimentos e as notas devem estar em português do Brasil.`;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  const model = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5';
  if (!apiKey) return json({ error: 'ANTHROPIC_API_KEY não configurada no Supabase.' }, 500);

  const authHeader = req.headers.get('Authorization') ?? '';
  const { photoPath, mealType } = (await req.json().catch(() => ({}))) as {
    photoPath?: string;
    mealType?: string;
  };
  if (!photoPath) return json({ error: 'photoPath é obrigatório.' }, 400);

  // Cliente em nome do usuário: o Storage respeita as políticas RLS (só a própria pasta).
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ error: 'Sessão inválida.' }, 401);
  if (!photoPath.startsWith(`${userData.user.id}/`)) return json({ error: 'Foto não pertence ao usuário.' }, 403);

  const { data: file, error: dlError } = await supabase.storage.from('meal-photos').download(photoPath);
  if (dlError || !file) return json({ error: 'Não consegui ler a foto.' }, 400);

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > 5 * 1024 * 1024) return json({ error: 'Foto muito grande.' }, 413);
  const base64 = encodeBase64(bytes);

  const aiRes = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: file.type || 'image/jpeg', data: base64 } },
            { type: 'text', text: `Refeição: ${mealType ?? 'não informada'}. Analise o prato e responda apenas com o JSON.` },
          ],
        },
      ],
    }),
  });

  if (!aiRes.ok) {
    const detail = await aiRes.text();
    return json({ error: 'A IA não respondeu. Tente de novo.', detail: detail.slice(0, 300) }, 502);
  }

  const payload = (await aiRes.json()) as { content?: { type: string; text?: string }[] };
  const text = payload.content?.find((c) => c.type === 'text')?.text ?? '';
  const analysis = parseAnalysis(text);
  if (!analysis) return json({ error: 'Resposta da IA veio em formato inesperado.', raw: text.slice(0, 300) }, 502);

  return json(analysis);
});

function parseAnalysis(text: string) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < 0) return null;
  try {
    const obj = JSON.parse(text.slice(start, end + 1));
    if (!Array.isArray(obj.items) || !obj.total) return null;
    return {
      items: obj.items.map((i: Record<string, unknown>) => ({
        name: String(i.name ?? 'Alimento'),
        portion: String(i.portion ?? ''),
        kcal: num(i.kcal),
        protein_g: num(i.protein_g),
        carb_g: num(i.carb_g),
        fat_g: num(i.fat_g),
      })),
      total: {
        kcal: num(obj.total.kcal),
        protein_g: num(obj.total.protein_g),
        carb_g: num(obj.total.carb_g),
        fat_g: num(obj.total.fat_g),
      },
      confidence: ['baixa', 'media', 'alta'].includes(obj.confidence) ? obj.confidence : 'baixa',
      notes: String(obj.notes ?? ''),
    };
  } catch {
    return null;
  }
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
