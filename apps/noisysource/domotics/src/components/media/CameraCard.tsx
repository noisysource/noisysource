import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Camera, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, RefreshCw, Video } from 'lucide-react';
import type { CameraState } from '../../data/mediaData';
import type { LiveView } from '../../lib/liveView';
import { Btn, CardHeader, card } from './parts';

interface Props {
  camera: CameraState;
  /** go2rtc's player for this camera, when the browser can reach it (LAN, http). */
  live: string | null;
  /**
   * Live video over WebRTC, for the hosted app (lib/liveView.ts). Null when the
   * bridge can't answer or the page already has `live`. `aborted` lets the card
   * give up while the handshake is still on its way.
   */
  openLive: ((aborted: () => boolean) => Promise<LiveView>) | null;
  /** Fetches a fresh JPEG and returns something an <img> can show. */
  snapshot: () => Promise<string>;
  /** Away from home each snapshot is a relayed write; don't take one until asked. */
  autoSnapshot: boolean;
  send: (commands: Array<{ code: string; value: unknown }>) => void;
  busy: boolean;
}

/** A forgotten tab must not keep the Pi streaming all night. */
const LIVE_MAX_MS = 10 * 60_000;

export default function CameraCard({ camera, live, openLive, snapshot, autoSnapshot, send, busy }: Props) {
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [rtc, setRtc] = useState<'off' | 'connecting' | 'on'>('off');
  const video = useRef<HTMLVideoElement>(null);
  const view = useRef<LiveView | null>(null);
  /** Bumped on every start and stop, so a handshake that finishes late knows it was abandoned. */
  const attempt = useRef(0);

  function stopRtc(message?: string) {
    attempt.current++;
    view.current?.close();
    view.current = null;
    if (video.current) video.current.srcObject = null;
    setRtc('off');
    if (message) setError(message);
  }

  async function startRtc() {
    if (!openLive) return;
    const mine = ++attempt.current;
    setError(null);
    setRtc('connecting');
    try {
      const v = await openLive(() => attempt.current !== mine);
      if (attempt.current !== mine) { v.close(); return; }
      view.current = v;
      v.onEnded(() => { if (attempt.current === mine) stopRtc('O vídeo parou. Carregue em Ao vivo para retomar.'); });
      setRtc('on');
    } catch (err) {
      if (attempt.current !== mine) return;
      setRtc('off');
      setError((err as Error).message || 'Sem vídeo.');
    }
  }

  // The <video> only exists once `rtc` is 'on'; hand it the stream then.
  useEffect(() => {
    if (rtc !== 'on' || !video.current || !view.current) return;
    video.current.srcObject = view.current.stream;
    void video.current.play().catch(() => { /* autoplay refused: the controls are there */ });
    const timer = setTimeout(() => stopRtc('Vídeo parado ao fim de 10 minutos. Carregue em Ao vivo para retomar.'), LIVE_MAX_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rtc]);

  // Leaving the screen, or putting the app in the background, ends the video.
  useEffect(() => {
    const onHidden = () => { if (document.hidden && rtc !== 'off') stopRtc(); };
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rtc]);
  useEffect(() => () => { attempt.current++; view.current?.close(); view.current = null; }, []);

  async function take() {
    setLoading(true);
    setError(null);
    try {
      setImage(await snapshot());
    } catch (err) {
      setError((err as Error).message || 'Sem imagem.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (autoSnapshot && camera.online && camera.live) void take();
    // Once per camera when the screen opens; after that, on request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera.id, autoSnapshot, camera.online, camera.live]);

  const status = !camera.online ? 'Sem resposta' : camera.live ? 'Ligada' : 'Ligada, sem vídeo na ponte';
  return (
    <div className={card}>
      <CardHeader icon={<Camera size={22} />} title={camera.name} status={status} tone={camera.online ? 'green' : 'zinc'} />
      <div className="relative aspect-video rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 flex items-center justify-center">
        {watching && live ? (
          <iframe title={`${camera.name} ao vivo`} src={live} className="w-full h-full border-0" allow="autoplay; fullscreen" />
        ) : rtc === 'on' ? (
          <video ref={video} className="w-full h-full object-contain bg-black" autoPlay muted playsInline controls />
        ) : image ? (
          <img src={image} alt={camera.name} className="w-full h-full object-cover" />
        ) : (
          <span className="text-sm text-zinc-500 px-4 text-center">
            {loading ? 'A pedir imagem…'
              : !camera.online ? 'A câmara não responde na rede.'
              : !camera.live ? 'O vídeo precisa do go2rtc na ponte (ver deploy/README.md).'
              : 'Carregue em Imagem para ver a câmara.'}
          </span>
        )}
        {loading && image && <span className="absolute top-2 right-2 text-xs bg-zinc-900/80 px-2 py-1 rounded">A atualizar…</span>}
        {rtc === 'connecting' && (
          <span className="absolute inset-x-0 bottom-0 text-xs text-zinc-200 bg-zinc-900/85 px-3 py-2 text-center">
            A ligar o vídeo… pode demorar até 20 segundos.
          </span>
        )}
      </div>
      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {live && (
          <Btn wide active={watching} disabled={!camera.online} onClick={() => setWatching(w => !w)}>
            <Video size={16} /> {watching ? 'Parar' : 'Ao vivo'}
          </Btn>
        )}
        {!live && openLive && (
          <Btn wide active={rtc !== 'off'} disabled={!camera.online || !camera.live}
            onClick={() => (rtc === 'off' ? void startRtc() : stopRtc())}>
            <Video size={16} /> {rtc === 'on' ? 'Parar' : rtc === 'connecting' ? 'Cancelar' : 'Ao vivo'}
          </Btn>
        )}
        <Btn wide disabled={loading || !camera.online || !camera.live} onClick={() => { setWatching(false); if (rtc !== 'off') stopRtc(); void take(); }}>
          <RefreshCw size={16} /> Imagem
        </Btn>
        {camera.ptz && (
          <div className="flex gap-1.5 ml-auto">
            <Btn label="Rodar para a esquerda" disabled={busy || !camera.online} onClick={() => send([{ code: 'ptz', value: 'left' }])}><ChevronLeft size={18} /></Btn>
            <Btn label="Inclinar para cima" disabled={busy || !camera.online} onClick={() => send([{ code: 'ptz', value: 'up' }])}><ChevronUp size={18} /></Btn>
            <Btn label="Inclinar para baixo" disabled={busy || !camera.online} onClick={() => send([{ code: 'ptz', value: 'down' }])}><ChevronDown size={18} /></Btn>
            <Btn label="Rodar para a direita" disabled={busy || !camera.online} onClick={() => send([{ code: 'ptz', value: 'right' }])}><ChevronRight size={18} /></Btn>
          </div>
        )}
      </div>
      {camera.alerts !== undefined && (
        <div className="flex items-center gap-2">
          <Btn wide active={camera.alerts} disabled={busy} onClick={() => send([{ code: 'alerts', value: !camera.alerts }])}>
            {camera.alerts ? <Bell size={16} /> : <BellOff size={16} />}
            {camera.alerts ? 'Avisa no televisor' : 'Sem avisos no televisor'}
          </Btn>
          {camera.lastMotion && (
            <span className="text-xs text-zinc-500">
              Último movimento {new Date(camera.lastMotion).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
