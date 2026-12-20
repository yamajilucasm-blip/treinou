# TREINOU

App pessoal (PWA) para controlar treino, alimentação, sono, suplementos, dores e corpo.
Interface em português do Brasil. Instalável na tela inicial do Android.

## O que o app faz

- **Hoje**: check-in da manhã (sono, energia, dor, humor, estresse), score de prontidão 0–100 com sugestão do dia (Treinar forte / moderado / Pegar leve / Descanso), carga aguda/crônica e dias seguidos sem descanso. Botão **+** para registro rápido.
- **Treino**: registro de treinos (Jiu-jitsu, Tênis, Academia, Mobilidade ou outra), fichas de academia com a última carga já preenchida, agenda semanal e gráfico de evolução de carga por exercício.
- **Comida**: foto do prato analisada pela IA (Claude), metas calculadas (Mifflin-St Jeor, déficit de 15%, proteína 2 g/kg), barras de progresso, água e checklist de suplementos.
- **Corpo**: peso com média móvel de 7 dias, dores por região (joelho em destaque) e fotos de progresso com comparação lado a lado.
- **Mais**: perfil, lembretes (push), análise semanal por IA, exportação (JSON e CSV) e sair da conta.

Funciona offline para registros simples: água, check-in, dor, treino e suplementos ficam numa fila no aparelho e são enviados quando a internet volta. Fotos e leituras precisam de internet.

## Estrutura

```
src/
  domain/          cálculos puros (carga, prontidão, metas) + testes Vitest
  features/        uma pasta por funcionalidade (auth, profile, training, checkin,
                   nutrition, body, reminders, reviews, export)
  components/      peças de interface reutilizáveis
  lib/             cliente Supabase, datas, imagem, fila offline
  sw.ts            service worker: cache offline + notificações push
supabase/
  migrations/      esquema do banco, versionado (RLS em todas as tabelas)
  functions/       analyze-meal, weekly-review, send-reminders (chaves só aqui)
```

## Como rodar no computador

Pré-requisito: Node.js 20 ou superior.

```bash
npm install
cp .env.example .env.local   # depois, preencha os valores (veja abaixo)
npm run dev                  # desenvolvimento
npm test                     # testes das funções de cálculo
npm run build                # gera a versão de produção em dist/
npm run preview              # testa a versão de produção
```

## Configuração (variáveis)

Só chaves **públicas** vão no frontend, no arquivo `.env.local` (nunca commitado) e nas variáveis da Vercel:

| Variável | Onde pegar |
|---|---|
| `VITE_SUPABASE_URL` | Supabase > Project Settings > API > Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase > Project Settings > API Keys > Publishable key (começa com `sb_publishable_`) |
| `VITE_VAPID_PUBLIC_KEY` | Chave pública VAPID (usada para notificações push) |

Segredos das Edge Functions ficam **só** no Supabase (Edge Functions > Secrets), nunca no código:

| Segredo | Para quê |
|---|---|
| `ANTHROPIC_API_KEY` | Chave da API da Anthropic (análise de fotos e análise semanal) |
| `ANTHROPIC_MODEL` | Modelo com visão. Padrão: `claude-sonnet-5-5`. Pode trocar por outro modelo da Anthropic |
| `VAPID_PUBLIC_KEY` | Mesma chave pública usada no frontend |
| `VAPID_PRIVATE_KEY` | Chave privada VAPID (nunca compartilhe) |
| `VAPID_SUBJECT` | Contato no formato `mailto:...`, exigido pelo protocolo Web Push |

O segredo do agendador (`cron_secret`) fica no Vault do Supabase, criado pela migration `20261218000300_scheduler.sql`.

Metas nutricionais, pesos de carga e limites de dor ficam em constantes nos arquivos `src/domain/*.ts`. Para mudar a regra, edite lá e rode `npm test`.

## Como publicar (Vercel)

1. Crie um repositório no GitHub e envie este projeto.
2. Na Vercel, clique em **Add New > Project**, escolha o repositório e confirme. Framework: **Vite**.
3. Em **Environment Variables**, adicione `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` e `VITE_VAPID_PUBLIC_KEY`.
4. Clique em **Deploy**. Você recebe um endereço `https://...vercel.app`.
5. No Supabase, em **Authentication > URL Configuration**, coloque esse endereço em **Site URL** e adicione-o em **Redirect URLs**. Sem isso, o link mágico do e-mail não volta para o app.

Cada `git push` na branch principal publica uma nova versão automaticamente.

## Como instalar no Android

1. Abra o endereço do app no **Chrome**.
2. Toque nos três pontinhos > **Adicionar à tela inicial** (ou **Instalar app**).
3. Abra pelo ícone TREINOU. Para notificações, vá em **Mais > Lembretes** e toque em **Permitir notificações**.

## Ajustes comuns

- **Metas**: Comida > Metas > Editar metas (sobrescreve; "Recalcular" volta à conta automática). Ao registrar peso novo, as metas são recalculadas.
- **Horários de lembrete**: Mais > Lembretes.
- **Ficha de academia**: Treino > Fichas de academia.
- **Sugestão de prontidão**: pesos e limites em `src/domain/readiness.ts`.

## Aviso

As sugestões do app são baseadas em heurísticas e não substituem orientação médica. Em caso de dor persistente, procure um profissional, especialmente no joelho.
