import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Live video from a camera in the hosted app.
 *
 * The hosted app is an `https://` page, so it can't load go2rtc's `http://`
 * player (mixed content), which is why live view used to exist only on a LAN
 * dev server. WebRTC has no such limit: the video is a peer connection, not a
 * page request, and only the handshake needs a channel the page may use. The
 * handshake is two texts, an offer and an answer, and they travel the way
 * every other command does:
 *
 *   browser ── offer ──▶ domotics_commands ──▶ bridge ──▶ go2rtc
 *   browser ◀─ answer ── domotics_state/rtc_<id> ◀── bridge ◀── go2rtc
 *
 * After that the video runs from go2rtc on the Pi straight to this browser,
 * encrypted, never through Firestore or any vendor's cloud. At home that is a
 * LAN connection. Away from home it works only when both routers let the two
 * sides find each other (no relay server is used); when they don't, this
 * fails after a few seconds and snapshots remain.
 */

/**
 * Used only to learn this browser's public address, for the away-from-home
 * case. The same public server go2rtc itself uses by default; no video goes
 * near it.
 */
const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
/** The offer is sent whole, candidates included; don't wait on a slow STUN answer for long. */
const GATHER_MAX_MS = 2_500;
/** The bridge polls the queue every 10 s; then go2rtc has to reach the camera. */
const ANSWER_POLL_MS = 1_500;
const ANSWER_POLLS = 24;
const CONNECT_MAX_MS = 15_000;

export interface LiveView {
  stream: MediaStream;
  /** Ends the video and frees the camera's stream on the Pi. Safe to call twice. */
  close: () => void;
  /** Called once if the connection drops after it was up. */
  onEnded: (fn: () => void) => void;
}

export function liveViewSupported(): boolean {
  return typeof RTCPeerConnection !== 'undefined';
}

function randomSession(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(done, GATHER_MAX_MS);
    function done() {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    }
    function check() { if (pc.iceGatheringState === 'complete') done(); }
    pc.addEventListener('icegatheringstatechange', check);
  });
}

/** What the bridge wrote back, in words for the card. */
function explain(error: string): string {
  if (/every 5 seconds/.test(error)) return 'Espere uns segundos antes de tentar outra vez.';
  if (/daily live view limit/.test(error)) return 'Limite diário de vídeo ao vivo atingido. Use Imagem.';
  if (/go2rtc/.test(error)) return `A ponte não conseguiu o vídeo da câmara (${error}).`;
  return error;
}

/**
 * Opens live video for `cameraId` (`cam:<id>`). Resolves once video is
 * actually flowing; rejects with a message for the card otherwise, with
 * nothing left open. `aborted` lets the caller give up while waiting.
 */
export async function openLiveView(cameraId: string, aborted: () => boolean = () => false): Promise<LiveView> {
  if (!liveViewSupported()) throw new Error('Este navegador não suporta vídeo ao vivo.');
  const id = cameraId.replace(/^cam:/, '');
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  const stream = new MediaStream();
  let closed = false;
  let ended: (() => void) | null = null;
  const close = () => {
    if (closed) return;
    closed = true;
    pc.close();
    stream.getTracks().forEach(t => t.stop());
  };

  try {
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.addEventListener('track', e => stream.addTrack(e.track));

    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    const sdp = pc.localDescription?.sdp;
    if (!sdp) throw new Error('O navegador não criou a ligação de vídeo.');
    if (aborted()) throw new Error('cancelado');

    const session = randomSession();
    await addDoc(collection(db, 'domotics_commands'), {
      deviceId: cameraId, commands: [{ code: 'webrtc', value: { sdp, session } }], createdAt: serverTimestamp(),
    });

    const ref = doc(db, 'domotics_state', `rtc_${id}`);
    let answer: string | null = null;
    for (let i = 0; i < ANSWER_POLLS && !answer; i++) {
      await new Promise(r => setTimeout(r, ANSWER_POLL_MS));
      if (aborted()) throw new Error('cancelado');
      const data = (await getDoc(ref).catch(() => null))?.data() as
        { session?: string; answer?: string; error?: string } | undefined;
      // An older session's answer is somebody's earlier press, not ours.
      if (!data || data.session !== session) continue;
      if (data.error) throw new Error(explain(data.error));
      if (data.answer) answer = data.answer;
    }
    if (!answer) throw new Error('A ponte não respondeu a tempo. Confirme que está ligada e atualizada.');

    const connected = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(
        'Não foi possível ligar o vídeo. Fora de casa nem sempre é possível: use Imagem.')), CONNECT_MAX_MS);
      const check = () => {
        if (pc.connectionState === 'connected') { clearTimeout(timer); resolve(); }
        else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          clearTimeout(timer);
          reject(new Error('Não foi possível ligar o vídeo. Fora de casa nem sempre é possível: use Imagem.'));
        }
      };
      pc.addEventListener('connectionstatechange', check);
      check();
    });
    // If the answer itself is refused, that error is the one to report; this one must not go unhandled.
    connected.catch(() => {});
    await pc.setRemoteDescription({ type: 'answer', sdp: answer });
    await connected;
    if (aborted()) throw new Error('cancelado');

    pc.addEventListener('connectionstatechange', () => {
      if (closed) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
        close();
        ended?.();
      }
    });
    return { stream, close, onEnded: fn => { ended = fn; } };
  } catch (err) {
    close();
    throw err;
  }
}
