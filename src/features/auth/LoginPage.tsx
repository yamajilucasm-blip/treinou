import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';

// Login por link mágico: você digita seu e-mail e recebe um link para entrar.
// Sem senha para lembrar. O link volta para este mesmo endereço do app.
export default function LoginPage() {
  const [email, setEmail] = useState('');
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

      {status === 'sent' ? (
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
      )}
    </div>
  );
}
