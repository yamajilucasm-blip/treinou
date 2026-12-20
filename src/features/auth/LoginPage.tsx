import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';

// Login por link mágico: você digita seu e-mail e recebe um link para entrar.
// Sem senha para lembrar. O link volta para este mesmo endereço do app.
export default function LoginPage() {
  const [mode, setMode] = useState<'senha' | 'link'>('senha');
  const [password, setPassword] = useState('');
  const [senhaError, setSenhaError] = useState('');
  const [email, setEmail] = useState('');

  async function handlePassword(e: FormEvent) {
    e.preventDefault();
    setSenhaError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setSenhaError(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message);
  }
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus('sending');
    setMessage('');
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
    });
    if (error) {
      setStatus('error');
      setMessage(`Não foi possível enviar o link: ${error.message}`);
      return;
    }
    setStatus('sent');
  }

  return (
    <div className="flex min-h-full flex-col justify-center px-6 py-10">
      <div className="mb-10 text-center">
        <h1 className="text-4xl font-black tracking-tight text-accent">TREINOU</h1>
        <p className="mt-2 text-muted">Seu controle de treino, comida, sono e recuperação</p>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 text-sm">
        <button className={`min-h-11 rounded-xl border ${mode === 'senha' ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-card'}`} onClick={() => setMode('senha')}>Entrar com senha</button>
        <button className={`min-h-11 rounded-xl border ${mode === 'link' ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-card'}`} onClick={() => setMode('link')}>Receber link</button>
      </div>

      {mode === 'senha' && (
        <form onSubmit={handlePassword} className="card space-y-4">
          <div>
            <label htmlFor="email-s" className="label">E-mail</label>
            <input id="email-s" type="email" autoComplete="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label htmlFor="senha" className="label">Senha</label>
            <input id="senha" type="password" autoComplete="current-password" required className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary w-full">Entrar</button>
          {senhaError && <p className="text-sm text-danger">{senhaError}</p>}
        </form>
      )}

      {mode === 'link' && (status === 'sent' ? (
        <div className="card text-center">
          <p className="text-lg font-semibold">Link enviado!</p>
          <p className="mt-2 text-sm text-muted">
            Abra o e-mail <span className="text-zinc-200">{email}</span> e toque no link para entrar.
            Pode levar um minuto. Confira também a caixa de spam.
          </p>
          <button className="btn-ghost mt-5 w-full" onClick={() => setStatus('idle')}>
            Usar outro e-mail
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card space-y-4">
          <div>
            <label htmlFor="email" className="label">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              className="field"
              placeholder="voce@exemplo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={status === 'sending'}>
            {status === 'sending' ? 'Enviando…' : 'Receber link de acesso'}
          </button>
          {status === 'error' && <p className="text-sm text-danger">{message}</p>}
        </form>
      ))}
    </div>
  );
}
