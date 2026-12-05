import { BookOpen, Eye, LogOut, Wifi } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Home, RuleList } from '../home';
import { BackLink, Button, Modal, Screen, SettingsButton, Wordmark } from '../ui';
import { useReducedMotion } from '../use-motion';
import { RoomConnection } from './connection';
import { EntryScreen } from './entry';
import { OnlineLobby } from './lobby';
import { OnlineRound } from './round';

export default function OnlinePage({ mode }: { mode: 'create' | 'join' | 'resume' }) {
  const [connection] = useState(() => new RoomConnection());
  const view = useSyncExternalStore(connection.subscribe, connection.getView);
  const [modal, setModal] = useState<'settings' | 'rules' | 'leave' | 'role' | null>(null);
  const [reducedMotion, setReducedMotion] = useReducedMotion();

  useEffect(() => {
    window.addEventListener('offline', connection.networkLost);
    window.addEventListener('online', connection.networkRestored);
    if (mode === 'resume') connection.restore();
    return () => {
      window.removeEventListener('offline', connection.networkLost);
      window.removeEventListener('online', connection.networkRestored);
      connection.dispose();
    };
  }, [connection, mode]);

  const current = view.status === 'ready' ? view.current : null;
  const snapshot = current?.snapshot;
  const inRoomRoute = mode === 'resume' || window.location.pathname === '/room';
  const canCheckRole = Boolean(snapshot?.role && snapshot.phase !== 'RESULTS' && snapshot.phase !== 'REVEAL');
  const leavingEndsRound = snapshot && snapshot.phase !== 'LOBBY' && snapshot.phase !== 'RESULTS'
    && snapshot.roundPlayerIds.includes(snapshot.selfId);

  if (view.status === 'ended') return <Home roomNotice={view.error ?? 'This room is unavailable.'} />;

  return <div className="game-shell">
    <header className="site-header">
      <Wordmark onClick={(event) => {
        if (!snapshot || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setModal('leave');
      }} />
      {snapshot ? <div className="online-header-actions">
        <Button variant="quiet" onClick={() => setModal('leave')}><LogOut size={17} aria-hidden /> Leave room</Button>
        <SettingsButton onClick={() => setModal('settings')} />
      </div> : <BackLink />}
    </header>
    <main className="game-main">
      {current && snapshot ? <>
        {view.error && <p className="field-error panel action-error" role="alert">{view.error}</p>}
        {snapshot.phase === 'LOBBY'
          ? <OnlineLobby snapshot={snapshot} connection={connection} busy={view.pending} />
          : <OnlineRound key={`${snapshot.roundId}:${snapshot.phase}`} snapshot={snapshot}
              receivedAt={current.receivedAt} connection={connection} busy={view.pending} />}
      </> : inRoomRoute || view.status === 'reconnecting'
        ? <Screen title={view.status === 'unavailable' ? 'Could not reconnect' : 'Reconnecting'} label="Online">
          <p className="notice" role="status"><Wifi size={18} aria-hidden /> {view.error ?? 'Restoring your room. Game actions will be available after the room updates.'}</p>
          <div className="action-row">
            <Button onClick={() => connection.retry()}>Retry now</Button>
            <a className="button button--secondary" href="/local">Pass &amp; Play</a>
          </div>
        </Screen>
        : <EntryScreen mode={mode === 'create' ? 'create' : 'join'} connection={connection}
            status={view.status === 'unavailable' || view.status === 'connecting' ? view.status : 'setup'} error={view.error} />}
    </main>

    {snapshot && modal === 'settings' && <Modal title="Settings" onClose={() => setModal(null)}>
      <label className="checkbox-row">
        <input type="checkbox" checked={reducedMotion} onChange={(event) => setReducedMotion(event.target.checked)} />
        <span><strong>Reduce motion</strong><small>Limit transitions during the game.</small></span>
      </label>
      {canCheckRole && <Button variant="secondary" onClick={() => setModal('role')}><Eye size={19} aria-hidden /> View your role</Button>}
      <Button variant="secondary" onClick={() => setModal('rules')}><BookOpen size={19} aria-hidden /> How to Play</Button>
    </Modal>}
    {snapshot && modal === 'rules' && <Modal title="How to Play" onClose={() => setModal(null)}><RuleList online /></Modal>}
    {snapshot && canCheckRole && modal === 'role' && <Modal title="Your private role" onClose={() => setModal(null)}>
      <p className="eyebrow">{snapshot.role === 'impostor' ? 'Impostor' : 'Innocent'}</p>
      {snapshot.footballer ? <p className="lede">{snapshot.footballer}</p> : <p className="lede">Use the clues to work out the footballer.</p>}
    </Modal>}
    {snapshot && modal === 'leave' && <Modal title="Leave this room?" onClose={() => setModal(null)}>
      <p className="lede">{leavingEndsRound ? 'Leaving now ends this round for the group.' : 'You’ll leave this room.'}</p>
      {view.error && <p className="field-error" role="alert">{view.error}</p>}
      <div className="action-row">
        <Button disabled={view.pending} variant="secondary" onClick={() => setModal(null)}>Keep playing</Button>
        <Button disabled={view.pending} onClick={() => { void connection.act('room:leave', {}); }}>Leave room</Button>
      </div>
    </Modal>}
  </div>;
}
