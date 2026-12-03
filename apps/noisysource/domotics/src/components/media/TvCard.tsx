import { useState } from 'react';
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Delete, House, LayoutDashboard, Link2, Minus, Pause, Pencil, Play, Plus, Power, Star,
  Trash2, Tv, Undo2, Volume2, VolumeX,
} from 'lucide-react';
import { isTvOn, tvPowerLabel, type TvShortcut, type TvState } from '../../data/mediaData';
import { Btn, CardHeader, Chips, card } from './parts';

type Send = (commands: Array<{ code: string; value: unknown }>) => void;

/** What a shortcut may press after its app opens, as the bridge accepts them (lgtv-logic.ts, SHORTCUT_KEYS). */
const KEY_LABEL: Record<string, string> = {
  UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→', ENTER: 'OK', BACK: 'Voltar',
};
const KEY_PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'UP', '0', 'DOWN', 'LEFT', 'ENTER', 'RIGHT', 'BACK'];
const MAX_KEYS = 12;
const keyText = (k: string) => KEY_LABEL[k] ?? k;

/**
 * Favourites: one tap for "the news". A shortcut switches the TV on if it's
 * off, opens an app and presses the keys that get to the channel, so it's
 * offered with the TV off too. Making one needs the TV on, to list its apps.
 */
function Shortcuts({ tv, on, send, busy }: { tv: TvState; on: boolean; send: Send; busy: boolean }) {
  const list = tv.shortcuts ?? [];
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [appId, setAppId] = useState('');
  const [keys, setKeys] = useState<string[]>([]);
  const [wait, setWait] = useState(8);
  const [editId, setEditId] = useState<string | undefined>();

  const reset = () => { setName(''); setAppId(''); setKeys([]); setWait(8); setEditId(undefined); };
  const load = (s: TvShortcut) => { setEditId(s.id); setName(s.name); setAppId(s.appId); setKeys(s.keys); setWait(s.wait); };
  const save = () => {
    send([{ code: 'shortcut_save', value: { id: editId, name: name.trim(), appId, keys, wait } }]);
    reset();
  };
  // The app being edited may not be in the list any more (uninstalled, or the TV is off): keep it selectable.
  const apps = appId && !tv.apps.some(a => a.id === appId) ? [{ id: appId, title: appId }, ...tv.apps] : tv.apps;
  const canRun = on || tv.canWake;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="flex-1 text-xs uppercase tracking-wide text-zinc-500">Favoritos</div>
        <Btn label={editing ? 'Fechar a edição' : 'Editar os favoritos'} active={editing} onClick={() => { setEditing(!editing); reset(); }}>
          <Pencil size={14} />
        </Btn>
      </div>

      {tv.doing && <p className="text-sm text-amber-200">A abrir {tv.doing}… {on ? '' : 'O televisor demora até um minuto a ligar.'}</p>}

      {list.length === 0 && !editing && (
        <p className="text-sm text-zinc-400">
          Ainda sem favoritos. Carregue no lápis para criar um: por exemplo, a aplicação da MEO e o número do canal.
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {list.map(s => (
          <span key={s.id} className="inline-flex items-center gap-1">
            <Btn wide disabled={busy || !!tv.doing || (!editing && !canRun)}
              onClick={() => (editing ? load(s) : send([{ code: 'shortcut', value: s.id }]))} active={editing && editId === s.id}>
              <Star size={14} /> {s.name}
            </Btn>
            {editing && (
              <Btn label={`Apagar ${s.name}`} disabled={busy} onClick={() => { send([{ code: 'shortcut_delete', value: s.id }]); if (editId === s.id) reset(); }}>
                <Trash2 size={14} />
              </Btn>
            )}
          </span>
        ))}
      </div>

      {editing && (
        <div className="flex flex-col gap-2 rounded-xl border border-zinc-700 p-3">
          <div className="text-sm text-zinc-300">{editId ? 'Alterar o favorito' : 'Novo favorito'}</div>
          {apps.length === 0 ? (
            <p className="text-sm text-zinc-400">Ligue o televisor para escolher a aplicação.</p>
          ) : (
            <>
              <select
                className="rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-[15px]"
                value={appId}
                onChange={e => {
                  setAppId(e.target.value);
                  const title = apps.find(a => a.id === e.target.value)?.title;
                  if (title && !name.trim()) setName(title.slice(0, 30));
                }}
              >
                <option value="">Aplicação…</option>
                {apps.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
              </select>
              <input
                className="rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-[15px]"
                placeholder="Nome do botão (ex.: SIC Notícias)" maxLength={30} value={name} onChange={e => setName(e.target.value)}
              />
              <div className="text-sm text-zinc-400">
                Teclas a carregar depois de a aplicação abrir (opcional), como faria com o comando:
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 min-h-[2.25rem] rounded-lg bg-zinc-800 border border-zinc-700 px-3 py-2 text-[15px] tabular-nums">
                  {keys.length ? keys.map(keyText).join('  ') : <span className="text-zinc-500">nenhuma</span>}
                </div>
                <Btn label="Apagar a última tecla" disabled={!keys.length} onClick={() => setKeys(keys.slice(0, -1))}><Delete size={16} /></Btn>
              </div>
              <div className="grid grid-cols-3 gap-1.5 max-w-[240px] self-center">
                {KEY_PAD.map(k => (
                  <Btn key={k} label={`Tecla ${keyText(k)}`} disabled={keys.length >= MAX_KEYS} onClick={() => setKeys([...keys, k])}>
                    {keyText(k)}
                  </Btn>
                ))}
              </div>
              {keys.length > 0 && (
                <label className="flex items-center gap-2 text-sm text-zinc-400">
                  Esperar pela aplicação
                  <select className="rounded-lg bg-zinc-800 border border-zinc-700 px-2 py-1" value={wait} onChange={e => setWait(Number(e.target.value))}>
                    {[4, 6, 8, 12, 16, 20, 30].map(n => <option key={n} value={n}>{n} s</option>)}
                  </select>
                </label>
              )}
              <Btn wide disabled={busy || !appId || !name.trim()} onClick={save}>
                <Plus size={16} /> {editId ? 'Guardar' : 'Criar favorito'}
              </Btn>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function TvCard({ tv, send, busy }: { tv: TvState; send: Send; busy: boolean }) {
  const on = isTvOn(tv);
  const c = (code: string, value: unknown) => send([{ code, value }]);

  if (!tv.paired) {
    return (
      <div className={card}>
        <CardHeader icon={<Tv size={24} />} title={tv.name} status={tv.online ? 'Por emparelhar' : 'Desligado'} tone="amber" />
        {tv.prompting ? (
          <p className="text-[15px] text-amber-200">Aceite o pedido no televisor, com o comando.</p>
        ) : (
          <>
            <p className="text-sm text-zinc-400">
              Uma vez só: ligue o televisor, carregue em Emparelhar e aceite o pedido que aparece no ecrã.
              {!tv.online && ' Agora o televisor não responde: ligue-o primeiro.'}
            </p>
            <Btn wide onClick={() => c('pair', true)} disabled={busy || !tv.online}><Link2 size={16} /> Emparelhar</Btn>
          </>
        )}
        {tv.error && <p className="text-sm text-red-300">{tv.error}</p>}
      </div>
    );
  }

  return (
    <div className={card}>
      <div className="flex items-start gap-3">
        <div className="flex-1"><CardHeader icon={<Tv size={24} />} title={tv.name} status={tvPowerLabel(tv)} tone={on ? 'green' : 'zinc'} /></div>
        <Btn
          label={on ? 'Desligar' : 'Ligar'}
          active={on}
          disabled={busy || (!on && !tv.canWake)}
          onClick={() => c('power', !on)}
        >
          <Power size={18} />
        </Btn>
      </div>
      {!on && !tv.canWake && (
        <p className="text-sm text-zinc-400">
          Para o ligar daqui, a ponte precisa do endereço MAC do televisor e de “Ligar via Wi-Fi” ativo nas definições do televisor.
        </p>
      )}

      {tv.shortcuts && <Shortcuts tv={tv} on={on} send={send} busy={busy} />}

      {on && (
        <>
          {tv.dashboard && (
            <Btn wide disabled={busy} onClick={() => c('open', 'dashboard')}>
              <LayoutDashboard size={16} /> Painel da casa no televisor
            </Btn>
          )}
          <div className="flex items-center gap-2">
            <Btn label="Baixar o volume" disabled={busy} onClick={() => c('volume_step', 'down')}><Minus size={16} /></Btn>
            <div className="flex-1 text-center text-sm text-zinc-300 tabular-nums">
              {tv.muted ? 'Sem som' : tv.volume != null ? `Volume ${tv.volume}` : 'Volume'}
            </div>
            <Btn label="Subir o volume" disabled={busy} onClick={() => c('volume_step', 'up')}><Plus size={16} /></Btn>
            <Btn label={tv.muted ? 'Repor o som' : 'Tirar o som'} active={tv.muted} disabled={busy} onClick={() => c('mute', !tv.muted)}>
              {tv.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </Btn>
          </div>

          <div className="grid grid-cols-3 gap-1.5 max-w-[220px] self-center">
            <span />
            <Btn label="Cima" disabled={busy} onClick={() => c('button', 'UP')}><ChevronUp size={18} /></Btn>
            <span />
            <Btn label="Esquerda" disabled={busy} onClick={() => c('button', 'LEFT')}><ChevronLeft size={18} /></Btn>
            <Btn label="OK" disabled={busy} onClick={() => c('button', 'ENTER')}>OK</Btn>
            <Btn label="Direita" disabled={busy} onClick={() => c('button', 'RIGHT')}><ChevronRight size={18} /></Btn>
            <Btn label="Voltar" disabled={busy} onClick={() => c('button', 'BACK')}><Undo2 size={16} /></Btn>
            <Btn label="Baixo" disabled={busy} onClick={() => c('button', 'DOWN')}><ChevronDown size={18} /></Btn>
            <Btn label="Início" disabled={busy} onClick={() => c('button', 'HOME')}><House size={16} /></Btn>
          </div>

          <div className="flex items-center gap-2 justify-center">
            <Btn label="Reproduzir" disabled={busy} onClick={() => c('media', 'play')}><Play size={16} /></Btn>
            <Btn label="Pausa" disabled={busy} onClick={() => c('media', 'pause')}><Pause size={16} /></Btn>
            <Btn label="Canal anterior" disabled={busy} onClick={() => c('channel_step', 'down')}>CH −</Btn>
            <Btn label="Canal seguinte" disabled={busy} onClick={() => c('channel_step', 'up')}>CH +</Btn>
          </div>

          {tv.inputs.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="text-xs uppercase tracking-wide text-zinc-500">Entradas</div>
              <Chips items={tv.inputs} current={tv.appId} label={i => i.label} disabled={busy} onPick={i => c('input', i.id)} />
            </div>
          )}
          {tv.apps.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="text-xs uppercase tracking-wide text-zinc-500">Aplicações</div>
              <Chips items={tv.apps.slice(0, 12)} current={tv.appId} label={a => a.title} disabled={busy} onPick={a => c('app', a.id)} />
            </div>
          )}
        </>
      )}
      {tv.error && <p className="text-sm text-red-300">{tv.error}</p>}
    </div>
  );
}
