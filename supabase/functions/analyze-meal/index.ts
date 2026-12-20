// Edge Function: analisa a foto do prato com a API do Google Gemini (com visão).
// A chave GEMINI_API_KEY fica só no Supabase (segredos). Nunca vai para o frontend.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  // Pré-verificação (CORS) que o navegador envia antes do POST.
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  if (!apiKey) return json({ error: 'A chave do Gemini ainda não foi configurada no Supabase.' }, 500);

  const authHeader = req.headers.get('Authorization') ?? '';
  const { photoPath, mealType, description } = (await req.json().catch(() => ({}))) as {
    photoPath?: string;
    mealType?: string;
    description?: string;
  };
  const text = (description ?? '').trim().slice(0, 1000);
  if (!photoPath && !text) return json({ error: 'Envie uma foto ou descreva o que você comeu.' }, 400);

  // Cliente em nome do usuário: o Storage respeita as políticas RLS (só a própria pasta).
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ error: 'Sessão inválida.' }, 401);

  const parts: Record<string, unknown>[] = [];
  if (photoPath) {
    if (!photoPath.startsWith(`${userData.user.id}/`)) return json({ error: 'Foto não pertence ao usuário.' }, 403);
    const { data: file, error: dlError } = await supabase.storage.from('meal-photos').download(photoPath);
    if (dlError || !file) return json({ error: 'Não consegui ler a foto.' }, 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > 5 * 1024 * 1024) return json({ error: 'Foto muito grande.' }, 413);
    parts.push({ inline_data: { mime_type: file.type || 'image/jpeg', data: encodeBase64(bytes) } });
  }
  const descriptionLine = text ? ` Descrição feita pelo usuário: "${text}".` : '';
  parts.push({
    text: `Refeição: ${mealType ?? 'não informada'}.${descriptionLine} ${
      photoPath ? 'Analise o prato' : 'Estime os valores da refeição descrita'
    } e responda apenas com o JSON.`,
  });

  const aiRes = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [
        {
          role: 'user',
          parts,
        },
      ],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
    }),
  });

  if (!aiRes.ok) {
    const detail = await aiRes.text();
    const quota = aiRes.status === 429;
    return json(
      {
        error: quota
          ? 'Limite gratuito de análises do Gemini atingido por enquanto. Tente mais tarde.'
          : 'A IA não respondeu. Tente de novo.',
        detail: detail.slice(0, 300),
      },
      502,
    );
  }

  const payload = (await aiRes.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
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
