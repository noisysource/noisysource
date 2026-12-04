import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Modal } from './ui';

// "Install the app" in the header. Android and desktop Chrome offer a prompt
// (beforeinstallprompt); iPhone and iPad have no prompt, so there the button
// explains the two taps in Safari. Hidden once the app is installed.
interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function InstallButton() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(isStandalone);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPrompt); };
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || (!prompt && !isIos())) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => (prompt ? prompt.prompt().then(() => setPrompt(null)) : setHelp(true))}
        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-teal-950 hover:bg-amber-300"
      >
        <Download size={16} /> Instalar a app
      </button>
      {help && (
        <Modal title="Instalar a KidClub no iPhone ou iPad" onClose={() => setHelp(false)}>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-stone-700">
            <li>Abra esta página no Safari.</li>
            <li>Toque em <strong>Partilhar</strong> (o quadrado com a seta para cima).</li>
            <li>Escolha <strong>Adicionar ao ecrã principal</strong>.</li>
          </ol>
          <p className="mt-3 text-sm text-stone-600">A KidClub fica com o seu ícone, como as outras apps.</p>
        </Modal>
      )}
    </>
  );
}
