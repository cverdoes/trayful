// The sign in the toolbar of whose turn it is, once someone keeps turns at the table.
import type { CSSProperties } from 'react';
import { useStore } from '../store';
import { Button } from '../ui/Button';
import { Menu } from '../ui/Menu';
import { endTurnHint, turnItems, whoseTurn } from './turns';

/**
 * "Round 3 · Ben", as a menu anyone can use to pass the turn on or change it, and an
 * End turn button for the player whose turn it is. Nothing waits on it: anyone can
 * move at any time.
 */
export function TurnChip() {
  const table = useStore((s) => s.table);
  const players = useStore((s) => s.players);
  const me = useStore((s) => s.me?.player?.id);
  const command = useStore((s) => s.command);
  const turn = table?.turn;
  if (!table || !turn) return null;
  const whose = whoseTurn(table, players, me);
  const color = players.find((p) => p.id === turn.player)?.color;
  const mine = me !== undefined && turn.player === me;
  return (
    <span
      className={mine ? 'turn-chip mine' : 'turn-chip'}
      style={color ? ({ '--turn-color': color } as CSSProperties) : undefined}
      role="status"
    >
      <Menu
        label={`Round ${turn.round}, ${whose === 'Everyone' ? "everyone's turn" : whose}`}
        button={{ kind: 'secondary', text: `Round ${turn.round} · ${whose}` }}
        align="start"
        items={turnItems(table, players, command)}
      />
      {mine && (
        <Button
          variant="primary"
          title={endTurnHint(table, players)}
          onClick={() => command({ type: 'endTurn' })}
        >
          End turn
        </Button>
      )}
    </span>
  );
}
