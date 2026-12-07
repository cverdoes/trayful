import { handOf, type Piece } from '@trayful/core';
import { useState, type KeyboardEvent, type PointerEvent, type SubmitEvent } from 'react';
import { connect, dismissEngine, join, start } from './connection';
import { comeBackAs, copyReturnLink, emptyHandOf } from './returning';
import { forgetJoin } from './route';
import { Mark } from './Mark';
import { Thumbnail } from './render/Thumbnail';
import { HAND_DRAG, toggleHandTray } from './table/hand';
import { movedInHand, orderHand, sortedHand } from './table/handOrder';
import { clampHandHeight, HAND_HEIGHT, handCardHeight, saveHandHeight } from './table/handTray';
import { clickForPrompt, promptMarks } from './table/promptTargets';
import { useStore } from './store';
import { landing } from './table/drops';
import { viewCentre } from './table/viewport';
import { Button, IconButton } from './ui/Button';
import { Field } from './ui/Field';
import { Icon } from './ui/Icon';

/** How far one arrow key press moves the top edge of the hand tray, in pixels. */
const RESIZE_STEP = 16;

/** Asks for a name before someone with an invite sits down at the table. */
export function JoinScreen() {
  const me = useStore((s) => s.me);
  const [name, setName] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await join(name);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="overlay gate">
      <form className="gate-card" onSubmit={(e) => void submit(e)}>
        <Mark size={96} />
        <h2>Join the table</h2>
        <p>Pick a name the other players will see. Cards in your hand stay hidden from them.</p>
        <Field label="Your name">
          <input
            type="text"
            autoFocus
            maxLength={40}
            placeholder="Your name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {error && <p className="error">{error}</p>}
        <ComingBack />
        <div className="gate-actions">
          {me?.player && (
            <Button
              onClick={() => {
                useStore.setState({ gate: undefined });
                connect();
              }}
            >
              Play as {me.player.name}
            </Button>
          )}
          <Button variant="primary" submit disabled={busy || !name.trim()}>
            Join
          </Button>
        </div>
      </form>
    </div>
  );
}

/**
 * On the join screen, the guests who played here before and are away: someone whose
 * browser Trayful no longer knows, such as after the table's address changed, picks
 * who they are, and the host confirms it. They get that player's seat and hand back.
 */
function ComingBack() {
  const returning = useStore((s) => s.me?.returning ?? []);
  const [asking, setAsking] = useState<string>();
  const [error, setError] = useState<string>();
  if (!returning.length) return null;
  const ask = async (id: string) => {
    setAsking(id);
    setError(undefined);
    try {
      await comeBackAs(id);
      forgetJoin();
      useStore.setState({ gate: undefined });
      await start();
    } catch (err) {
      setError((err as Error).message);
      setAsking(undefined);
    }
  };
  const name = returning.find((p) => p.id === asking)?.name;
  return (
    <section className="coming-back" aria-label="Played here before?">
      <p>Played here before? Pick who you are, and the host lets you back in with your hand.</p>
      <div className="coming-back-names">
        {returning.map((p) => (
          <Button key={p.id} disabled={asking !== undefined} onClick={() => void ask(p.id)}>
            <span className="dot" style={{ background: p.color }} />
            I'm {p.name}
          </Button>
        ))}
      </div>
      {name && <p className="muted">Asking the host to let you in as {name}…</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** For someone who reached the server without an invite link. */
export function ClosedScreen() {
  return (
    <GateMessage title="This table is private">
      Ask the host for an invite link, and open it in this browser to join.
    </GateMessage>
  );
}

/** For someone who followed an invite link that was renewed or never existed. */
export function ExpiredInviteScreen() {
  return (
    <GateMessage title="This invite link has expired">
      The host has made a new link since, or this one was mistyped. Ask the host for the current
      link, and open it in this browser to join.
    </GateMessage>
  );
}

/** A screen that only says why the table cannot be shown. */
function GateMessage({ title, children }: Readonly<{ title: string; children: string }>) {
  return (
    <div className="loading gate">
      <div className="gate-card">
        <Mark size={96} />
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
    </div>
  );
}

/** Everyone at the table, with how many cards each holds. */
export function PlayerList() {
  const players = useStore((s) => s.players);
  const hands = useStore((s) => s.table?.hands);
  const me = useStore((s) => s.me);
  const shown = players.filter((p) => p.online || hands?.[p.id]);
  if (!shown.length) return null;
  return (
    <ul className="players" data-tour="players" aria-label="Players">
      {shown.map((p) => (
        <li
          key={p.id}
          className={p.online ? undefined : 'away'}
          title={`${p.name}${p.id === me?.player?.id ? ' (you)' : ''}${p.online ? '' : ', away'}${
            hands?.[p.id] ? `, ${hands[p.id]} in hand` : ''
          }. Give them cards with hand:${p.id}.`}
        >
          <span className="dot" style={{ background: p.color }} />
          {p.name}
          {p.id === me?.player?.id && <span className="muted"> (you)</span>}
          {p.role === 'engine' && <span className="muted"> (engine)</span>}
          {hands?.[p.id] ? <span className="count">{hands[p.id]}</span> : null}
          {p.role === 'engine' && me?.host && (
            <span className="player-actions">
              <IconButton
                icon="x"
                label={`Send ${p.name} away`}
                title="Send this engine away: it is cut off and must knock again to come back."
                onClick={() => void dismissEngine(p.id)}
              />
            </span>
          )}
          {p.role === 'guest' && !p.online && me?.host && (
            <AwayGuestActions player={p} holding={hands?.[p.id] ?? 0} />
          )}
        </li>
      ))}
    </ul>
  );
}

/** What the host can do for a guest who is away: send them a way back, or put their cards down. */
function AwayGuestActions({
  player,
  holding,
}: Readonly<{ player: { id: string; name: string }; holding: number }>) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="player-actions">
      <IconButton
        icon={copied ? 'check' : 'copy'}
        label={`Copy a link that brings ${player.name} back`}
        title={`Copy a link that signs ${player.name} back in on any browser. It works once.`}
        onClick={() => void copyReturnLink(player.id).then(setCopied)}
      />
      {holding > 0 && (
        <IconButton
          icon="hand"
          label={`Put ${player.name}'s hand on the table`}
          title={`Put the cards in ${player.name}'s hand on the table, face down, for when they are not coming back.`}
          onClick={() => void emptyHandOf(player.id)}
        />
      )}
    </span>
  );
}

/**
 * The player's private hand along the bottom of the screen. Drag cards from the
 * table onto it to take them; drag them out onto the table to play them (hold Alt
 * to play face down). No one else sees what is here. H shrinks it to a bubble in
 * the corner, which still takes cards dropped on it.
 */
export function HandTray() {
  const table = useStore((s) => s.table);
  const view = useStore((s) => s.view);
  const me = useStore((s) => s.me?.player?.id);
  const over = useStore((s) => s.overHand);
  const height = useStore((s) => s.handHeight);
  const minimized = useStore((s) => s.handMinimized);
  if (!table || !view || !me) return null;
  const hand = handOf(table, me);
  const ids = hand.map((piece) => piece.id);
  const reorder = (items: string[] | undefined) => {
    if (items) useStore.getState().command(orderHand(me, items));
  };
  const className = `hand-tray${minimized ? ' minimized' : ''}${over ? ' over' : ''}`;
  if (minimized) {
    return (
      <section
        className={className}
        data-tour="hand"
        aria-label="Your hand"
        data-count={hand.length}
      >
        <HandBubble count={hand.length} />
      </section>
    );
  }
  return (
    <section
      className={className}
      data-tour="hand"
      aria-label="Your hand"
      data-count={hand.length}
      style={{ height }}
    >
      <ResizeHandle height={height} />
      <span className="hand-minimize">
        {hand.length > 1 && (
          <IconButton
            icon="sort"
            label="Sort your hand"
            title="Sort your hand, so cards of a kind sit together"
            onClick={() => reorder(sortedHand(ids))}
          />
        )}
        <IconButton
          icon="minus"
          label="Shrink your hand"
          title="Shrink your hand to a bubble (H)"
          onClick={toggleHandTray}
        />
      </span>
      <div className="hand-cards">
        {hand.length === 0 ? (
          <p className="muted">
            Your hand: drag cards here to keep them hidden from the other players.
          </p>
        ) : (
          hand.map((piece, i) => (
            <HandCard
              key={piece.id}
              piece={piece}
              length={handCardHeight(height)}
              onDropCard={(moving, after) =>
                reorder(movedInHand(ids, moving, after ? ids[i + 1] : piece.id))
              }
            />
          ))
        )}
      </div>
    </section>
  );
}

/** The hand shrunk to the lower left corner: how many cards it holds. Click it to open the hand. */
function HandBubble({ count }: Readonly<{ count: number }>) {
  const cards = count === 1 ? '1 card' : `${count} cards`;
  return (
    <button
      type="button"
      className="hand-bubble"
      title={`Your hand: ${cards}. Click or press H to open it, or drop cards here.`}
      aria-label={`Open your hand, ${cards}`}
      onClick={toggleHandTray}
    >
      <Icon name="hand" size={20} />
      <span className="count">{count}</span>
    </button>
  );
}

/** Resizes the hand tray to fit this window and remembers the height for next time. */
function setHandHeight(height: number): void {
  const handHeight = clampHandHeight(height, window.innerHeight);
  useStore.setState({ handHeight });
  saveHandHeight(handHeight);
}

/** The top edge of the hand tray: drag it, or use the arrow keys, to make the tray taller or shorter. */
function ResizeHandle({ height }: Readonly<{ height: number }>) {
  const [start, setStart] = useState<{ y: number; height: number }>();
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setStart({ y: e.clientY, height });
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (start) setHandHeight(start.height + start.y - e.clientY);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: RESIZE_STEP, ArrowDown: -RESIZE_STEP }[e.key];
    if (step === undefined) return;
    // Keep the arrow keys from also reaching the table's shortcuts.
    e.preventDefault();
    e.stopPropagation();
    setHandHeight(height + step);
  };
  return (
    <div
      className={`hand-resize${start ? ' dragging' : ''}`}
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize your hand"
      aria-valuenow={height}
      tabIndex={0}
      title="Drag to resize your hand, double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => setStart(undefined)}
      onPointerCancel={() => setStart(undefined)}
      onDoubleClick={() => setHandHeight(HAND_HEIGHT)}
      onKeyDown={onKeyDown}
    />
  );
}

/**
 * A card in the player's hand. Another card from the hand dropped on it goes just
 * before it, or just after it when dropped on its right half.
 */
function HandCard({
  piece,
  length,
  onDropCard,
}: Readonly<{
  piece: Piece;
  length: number;
  onDropCard: (moving: string, after: boolean) => void;
}>) {
  const marked = useStore((s) => promptMarks(s.prompts[0]).has(piece.id));
  const picked = useStore((s) => s.picked.includes(piece.id));
  const play = () => {
    // Double-click plays the card into the middle of the biggest tile.
    const { surface, at } = viewCentre();
    const to: [number, number] = [Math.round(at[0]), Math.round(at[1])];
    useStore.getState().command({ type: 'move', ids: [piece.id], ...landing(to, surface) });
  };
  return (
    <div
      className={`hand-card${promptClass(picked, marked)}`}
      draggable
      title="Drag onto the table to play it (hold Alt for face down), or double-click"
      data-id={piece.id}
      onDragStart={(e) => {
        e.dataTransfer.setData(HAND_DRAG, piece.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(HAND_DRAG)) e.preventDefault();
      }}
      onDrop={(e) => {
        const moving = e.dataTransfer.getData(HAND_DRAG);
        if (!moving) return;
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        onDropCard(moving, e.clientX > box.left + box.width / 2);
      }}
      onClick={() => clickForPrompt(piece.id, 'pick')}
      onDoubleClick={play}
      onMouseEnter={() => useStore.setState({ hoveredPiece: piece.id })}
      onMouseLeave={() =>
        useStore.setState((s) => (s.hoveredPiece === piece.id ? { hoveredPiece: undefined } : {}))
      }
    >
      <Thumbnail piece={piece} length={length} face="up" />
    </div>
  );
}

/** How a hand card shows a prompt about it: picked, or glowing to be picked. */
function promptClass(picked: boolean, marked: boolean): string {
  if (picked) return ' picked';
  return marked ? ' prompted' : '';
}
