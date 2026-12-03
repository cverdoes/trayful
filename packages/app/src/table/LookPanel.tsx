// The cards of a pile this player is looking through, which only they see, and a
// line for everyone else saying who is looking through what.
import type { Piece } from '@trayful/core';
import { Thumbnail } from '../render/Thumbnail';
import { useStore } from '../store';
import { Button, IconButton } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { moveWithin, takeCommand, type Looking } from './looking';

/** Long side of a card in the panel, in pixels. */
const CARD_PX = 150;

export function LookPanel() {
  const look = useStore((s) => s.look);
  const table = useStore((s) => s.table);
  const me = useStore((s) => s.me?.player?.id);
  if (!look || !table || !me) return null;
  const { send, command } = useStore.getState();
  const done = () => send({ type: 'stop-looking' });
  const pile = table.objects[look.pile];
  const name = pile?.kind === 'stack' ? (pile.name ?? pile.id) : look.pile;
  // Top of the pile first, the way a player fans out what they picked up.
  const cards = [...look.cards].reverse();
  return (
    <Dialog
      title={`Looking through ${name}`}
      size="lg"
      onClose={done}
      actions={
        <>
          <Button onClick={() => command({ type: 'shuffle', id: look.pile })}>
            Shuffle the pile and stop
          </Button>
          <Button variant="primary" onClick={done}>
            Done
          </Button>
        </>
      }
    >
      <p className="muted">
        Only you see these cards, top of the pile first. The others see that you are looking.
      </p>
      <ol className="look-cards">
        {cards.map((card, i) => (
          <LookCard key={card.id} card={card} place={i} look={look} me={me} />
        ))}
      </ol>
    </Dialog>
  );
}

function LookCard({
  card,
  place,
  look,
  me,
}: Readonly<{ card: Piece; place: number; look: Looking; me: string }>) {
  const { table, command } = useStore.getState();
  const move = (to: 'top' | 'bottom') => table && moveWithin(table, look, card.id, to);
  const toTop = move('top');
  const toBottom = move('bottom');
  return (
    <li>
      <Thumbnail piece={card} length={CARD_PX} face="up" />
      <span className="muted">{place === 0 ? 'Top' : `${place + 1} from the top`}</span>
      <span className="look-card-actions">
        <Button variant="quiet" icon="hand" onClick={() => command(takeCommand(card.id, me))}>
          Take
        </Button>
        <IconButton
          icon="arrowUp"
          label="Put on top of the pile"
          disabled={!toTop}
          onClick={() => toTop && command(toTop)}
        />
        <IconButton
          icon="arrowDown"
          label="Put at the bottom of the pile"
          disabled={!toBottom}
          onClick={() => toBottom && command(toBottom)}
        />
      </span>
    </li>
  );
}

/** Says who else is looking through which pile, while they are. */
export function Lookers() {
  const lookers = useStore((s) => s.lookers);
  const table = useStore((s) => s.table);
  const players = useStore((s) => s.players);
  const me = useStore((s) => s.me?.player?.id);
  const others = lookers.filter((l) => l.player !== me);
  if (others.length === 0) return null;
  return (
    <Notice tone="info" className="lookers">
      {others.map((l) => {
        const who = players.find((p) => p.id === l.player)?.name ?? l.player;
        const pile = table?.objects[l.pile];
        const name = pile?.kind === 'stack' ? (pile.name ?? pile.id) : l.pile;
        const part = l.top === undefined ? '' : ` (top ${l.top})`;
        return (
          <span key={l.player}>
            <strong>{who}</strong> is looking through {name}
            {part}
          </span>
        );
      })}
    </Notice>
  );
}
