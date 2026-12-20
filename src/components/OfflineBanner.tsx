import { useEffect, useState } from 'react';
import { pendingCount, subscribeQueue } from '../lib/offlineQueue';

// Aviso discreto: sem internet, ou registros aguardando envio.
export default function OfflineBanner() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [pending, setPending] = useState(pendingCount());

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const unsub = subscribeQueue(() => setPending(pendingCount()));
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      unsub();
    };
  }, []);

  if (online && pending === 0) return null;
  return (
    <div role="status" className="sticky top-0 z-40 bg-warn/90 px-4 py-2 text-center text-sm font-medium text-black">
      {!online ? 'Sem internet. ' : ''}
      {pending > 0 ? `${pending} registro(s) aguardando envio.` : ''}
    </div>
  );
}
