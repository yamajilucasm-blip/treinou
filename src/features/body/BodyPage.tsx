import { useCallback, useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/States';
import Sheet from '../../components/Sheet';
import { compressImage } from '../../lib/image';
import { formatDateBR, todayISO } from '../../lib/dates';
import PainForm, { PAIN_REGIONS } from '../checkin/PainForm';
import {
  deleteProgressPhoto,
  listProgressPhotos,
  listWeights,
  painHistory,
  progressPhotoUrl,
  saveWeight,
  uploadProgressPhoto,
  type PainHistoryRow,
  type ProgressPhotoRow,
  type WeightRow,
} from './bodyRepo';

type Angle = ProgressPhotoRow['angle'];
const ANGLES: Angle[] = ['frente', 'lado', 'costas'];

// Média móvel de 7 dias sobre os registros de peso (cada ponto usa até 7 registros anteriores).
export function movingAverage(points: WeightRow[], window = 7): { date: string; kg: number; avg: number }[] {
  return points.map((p, i) => {
    const slice = points.slice(Math.max(0, i - window + 1), i + 1);
    const avg = slice.reduce((a, s) => a + s.weight_kg, 0) / slice.length;
    return { date: p.weighed_on, kg: p.weight_kg, avg: Math.round(avg * 100) / 100 };
  });
}

export default function BodyPage() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [weights, setWeights] = useState<WeightRow[]>([]);
  const [pains, setPains] = useState<PainHistoryRow[]>([]);
  const [photos, setPhotos] = useState<ProgressPhotoRow[]>([]);
  const [sheet, setSheet] = useState<null | 'peso' | 'dor' | 'foto'>(null);
  const [weightInput, setWeightInput] = useState('');
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightMsg, setWeightMsg] = useState('');

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const [w, p, ph] = await Promise.all([listWeights(), painHistory(), listProgressPhotos()]);
      setWeights(w);
      setPains(p);
      setPhotos(ph);
      setState('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro desconhecido');
      setState('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function onSaveWeight() {
    const kg = Number(weightInput.replace(',', '.'));
    if (!Number.isFinite(kg) || kg < 30 || kg > 300) {
      setWeightMsg('Informe um peso entre 30 e 300 kg.');
      return;
    }
    setSavingWeight(true);
    setWeightMsg('');
    try {
      await saveWeight(kg, todayISO());
      setWeightInput('');
      setWeightMsg('Peso salvo. Metas recalculadas.');
      setSheet(null);
      load();
    } catch (e) {
      setWeightMsg(e instanceof Error ? e.message : 'Não salvou.');
    } finally {
      setSavingWeight(false);
    }
  }

  const series = useMemo(() => movingAverage(weights), [weights]);
  const lastWeight = weights.length ? weights[weights.length - 1].weight_kg : null;

  return (
    <>
      <PageHeader title="Corpo" subtitle="Peso, dores e fotos de progresso" />
      <div className="space-y-4 px-5 pt-2">
        <div className="grid grid-cols-3 gap-2">
          <button className="btn-primary text-sm" onClick={() => setSheet('peso')}>Peso</button>
          <button className="btn-ghost text-sm" onClick={() => setSheet('dor')}>Dor</button>
          <button className="btn-ghost text-sm" onClick={() => setSheet('foto')}>Foto</button>
        </div>

        {state === 'loading' && <LoadingState label="Carregando seu corpo…" />}
        {state === 'error' && <ErrorState message={error} onRetry={load} />}

        {state === 'ready' && (
          <>
            <section className="card space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="font-semibold">Peso</h2>
                <span className="tabular-nums text-muted">{lastWeight ? `${String(lastWeight).replace('.', ',')} kg` : 'sem registro'}</span>
              </div>
              {series.length === 0 ? (
                <EmptyState title="Nenhum peso registrado">Toque em “Peso” para começar.</EmptyState>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer>
                    <LineChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke="#26282e" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(d: string) => formatDateBR(d).slice(0, 5)} stroke="#8a8f99" fontSize={11} />
                      <YAxis domain={['dataMin - 1', 'dataMax + 1']} stroke="#8a8f99" fontSize={11} />
                      <Tooltip contentStyle={{ background: '#17181c', border: '1px solid #26282e', borderRadius: 12 }} labelFormatter={(d) => formatDateBR(String(d))} />
                      <Legend />
                      <Line name="Peso" type="monotone" dataKey="kg" stroke="#8a8f99" strokeWidth={1.5} dot={{ r: 2 }} />
                      <Line name="Média 7 dias" type="monotone" dataKey="avg" stroke="#c6ff3d" strokeWidth={2.5} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <PainSection pains={pains} />

            <PhotosSection photos={photos} onChanged={load} />
          </>
        )}
      </div>

      <Sheet open={sheet === 'peso'} onClose={() => setSheet(null)} title="Registrar peso">
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="peso-kg">Peso de hoje (kg)</label>
            <input
              id="peso-kg"
              inputMode="decimal"
              className="field text-2xl"
              placeholder={lastWeight ? String(lastWeight).replace('.', ',') : '88,0'}
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
            />
          </div>
          <p className="text-sm text-muted">Ao salvar, as metas de calorias e macros são recalculadas com este peso.</p>
          {weightMsg && <p className="text-sm text-muted">{weightMsg}</p>}
          <button className="btn-primary w-full" onClick={onSaveWeight} disabled={savingWeight}>
            {savingWeight ? 'Salvando…' : 'Salvar peso'}
          </button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'dor'} onClose={() => setSheet(null)} title="Registrar dor">
        <PainForm today={todayISO()} onSaved={() => { setSheet(null); load(); }} />
      </Sheet>

      <Sheet open={sheet === 'foto'} onClose={() => setSheet(null)} title="Foto de progresso">
        <PhotoUpload onSaved={() => { setSheet(null); load(); }} />
      </Sheet>
    </>
  );
}

function PainSection({ pains }: { pains: PainHistoryRow[] }) {
  const regions = [...new Set(pains.map((p) => p.region))];
  const [region, setRegion] = useState<string>('joelho esq.');
  const knee = pains.filter((p) => p.region.startsWith('joelho'));
  const kneeMax = knee.length ? Math.max(...knee.map((p) => p.intensity)) : null;
  const chartData = pains
    .filter((p) => p.region === region)
    .map((p) => ({ date: p.logged_on, intensity: p.intensity }));

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Dores e lesões</h2>
      {kneeMax !== null && (
        <div className={`rounded-xl p-3 text-sm ${kneeMax >= 6 ? 'bg-danger/15 text-danger' : 'bg-app text-muted'}`}>
          Joelho (últimos 60 dias): pior registro {kneeMax}/10
        </div>
      )}
      {regions.length === 0 ? (
        <EmptyState title="Nenhuma dor registrada">Registre quando sentir alguma coisa, para acompanhar a evolução.</EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {regions.map((r) => (
              <button
                key={r}
                onClick={() => setRegion(r)}
                className={`min-h-10 rounded-full border px-3 text-sm ${region === r ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app'}`}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer>
              <LineChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="#26282e" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(d: string) => formatDateBR(d).slice(0, 5)} stroke="#8a8f99" fontSize={11} />
                <YAxis domain={[0, 10]} stroke="#8a8f99" fontSize={11} />
                <Tooltip contentStyle={{ background: '#17181c', border: '1px solid #26282e', borderRadius: 12 }} labelFormatter={(d) => formatDateBR(String(d))} />
                <Line type="monotone" dataKey="intensity" name="Dor" stroke="#ff5a5f" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
      <p className="text-xs text-muted">Regiões disponíveis: {PAIN_REGIONS.join(', ')}.</p>
    </section>
  );
}

function PhotosSection({ photos, onChanged }: { photos: ProgressPhotoRow[]; onChanged: () => void }) {
  const dates = [...new Set(photos.map((p) => p.taken_on))];
  const [a, setA] = useState<string>('');
  const [b, setB] = useState<string>('');
  const left = a || dates[1] || dates[0] || '';
  const right = b || dates[0] || '';

  if (photos.length === 0) {
    return (
      <section className="card">
        <h2 className="font-semibold">Fotos de progresso</h2>
        <p className="mt-2 text-sm text-muted">Frente, lado e costas, sempre no mesmo local e luz. Toque em “Foto”.</p>
      </section>
    );
  }

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Fotos de progresso</h2>
      <div className="grid grid-cols-2 gap-2">
        <select className="field min-h-10 px-2 text-sm" aria-label="Data antes" value={left} onChange={(e) => setA(e.target.value)}>
          {dates.map((d) => <option key={d} value={d}>{formatDateBR(d)}</option>)}
        </select>
        <select className="field min-h-10 px-2 text-sm" aria-label="Data depois" value={right} onChange={(e) => setB(e.target.value)}>
          {dates.map((d) => <option key={d} value={d}>{formatDateBR(d)}</option>)}
        </select>
      </div>
      <div className="space-y-3">
        {ANGLES.map((angle) => (
          <div key={angle} className="grid grid-cols-2 gap-2">
            <PhotoCell photos={photos} date={left} angle={angle} label={`${angle} · ${formatDateBR(left)}`} />
            <PhotoCell photos={photos} date={right} angle={angle} label={`${angle} · ${formatDateBR(right)}`} onDelete={onChanged} />
          </div>
        ))}
      </div>
    </section>
  );
}

function PhotoCell({
  photos,
  date,
  angle,
  label,
  onDelete,
}: {
  photos: ProgressPhotoRow[];
  date: string;
  angle: Angle;
  label: string;
  onDelete?: () => void;
}) {
  const row = photos.find((p) => p.taken_on === date && p.angle === angle);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    setUrl(null);
    if (!row) return;
    progressPhotoUrl(row.storage_path).then(setUrl);
  }, [row?.storage_path]);

  if (!row) {
    return <div className="grid aspect-[3/4] place-items-center rounded-xl border border-dashed border-line text-xs text-muted">sem foto</div>;
  }
  return (
    <figure className="space-y-1">
      <div className="aspect-[3/4] overflow-hidden rounded-xl bg-app">
        {url && <img src={url} alt={label} className="h-full w-full object-cover" />}
      </div>
      <figcaption className="flex items-center justify-between text-[11px] text-muted">
        <span>{label}</span>
        {onDelete && (
          <button
            className="text-danger"
            onClick={async () => {
              if (!confirm('Apagar esta foto?')) return;
              await deleteProgressPhoto(row);
              onDelete();
            }}
          >
            apagar
          </button>
        )}
      </figcaption>
    </figure>
  );
}

function PhotoUpload({ onSaved }: { onSaved: () => void }) {
  const [angle, setAngle] = useState<Angle>('frente');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onFile(file: File) {
    setBusy(true);
    setError('');
    try {
      const blob = await compressImage(file, 1280, 0.85);
      await uploadProgressPhoto(blob, todayISO(), angle);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não salvou a foto.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {ANGLES.map((a) => (
          <button key={a} onClick={() => setAngle(a)} className={`min-h-12 rounded-xl border capitalize ${angle === a ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app'}`}>
            {a}
          </button>
        ))}
      </div>
      <label className="btn-primary block w-full cursor-pointer text-center">
        {busy ? 'Enviando…' : 'Tirar foto ou escolher'}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onFile(f);
          }}
        />
      </label>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
