// A replay's table, drawn read-only: each surface as it lay, and every player's hand
// face up, since the game is over. Nothing here sends anything to the table.
import {
  CENTRE,
  fromTableFile,
  stackOffsets,
  surfacesOf,
  type Piece,
  type Stack,
  type TableObject,
  type TableContents,
} from '@trayful/core';
import { seatOfHand, type Assets } from '@trayful/formats/browser';
import { useEffect, useRef, useState } from 'react';
import { Group, Layer, Stage } from 'react-konva';
import { Component } from '../render/Component';
import { sizeOf, topLevel, type Types } from '../render/geometry';
import { Thumbnail } from '../render/Thumbnail';
import { CountBadge } from '../table/TableObjects';
import { tableBounds } from '../table/viewport';
import type { ReplayFrame } from './api';

const PADDING_MM = 10;
const HEIGHT = 440;
const HAND_CARD = 72;

/** One step of a replay: a surface of the table, and the players' hands. */
export function ReplayBoard({ frame, assets }: Readonly<{ frame: ReplayFrame; assets: Assets }>) {
  const table = fromTableFile(frame.state);
  const surfaces = surfacesOf(table).filter(
    (s) => s.id === CENTRE || topLevel(table, s.id).length > 0,
  );
  const [chosen, setSurface] = useState(CENTRE);
  const surface = surfaces.some((s) => s.id === chosen) ? chosen : CENTRE;
  return (
    <div className="replay-board">
      {surfaces.length > 1 && (
        <div className="replay-surfaces" role="group" aria-label="Surface">
          {surfaces.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === surface}
              onClick={() => setSurface(s.id)}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      <SurfaceCanvas table={table} types={frame.components} assets={assets} surface={surface} />
      <Hands table={table} types={frame.components} players={frame.players} />
    </div>
  );
}

function SurfaceCanvas({
  table,
  types,
  assets,
  surface,
}: Readonly<{ table: TableContents; types: Types; assets: Assets; surface: string }>) {
  const [box, width] = useWidth();
  const [x0, y0, x1, y1] = tableBounds(table, types, surface) ?? [0, 0, 100, 100];
  const [w, h] = [x1 - x0 + 2 * PADDING_MM, y1 - y0 + 2 * PADDING_MM];
  const scale = Math.min(width / w, HEIGHT / h);
  return (
    <div ref={box} className="replay-canvas" aria-label="The table at this step" role="img">
      {width > 0 && (
        <Stage width={width} height={HEIGHT} listening={false}>
          <Layer
            scaleX={scale}
            scaleY={scale}
            x={(width - w * scale) / 2 - (x0 - PADDING_MM) * scale}
            y={(HEIGHT - h * scale) / 2 - (y0 - PADDING_MM) * scale}
          >
            {topLevel(table, surface).map((object) => (
              <ObjectAt
                key={object.id}
                object={object}
                table={table}
                types={types}
                assets={assets}
              />
            ))}
          </Layer>
        </Stage>
      )}
    </div>
  );
}

/** The width of an element, as it changes. */
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);
  return [box, width];
}

function ObjectAt({
  object,
  table,
  types,
  assets,
}: Readonly<{ object: TableObject; table: TableContents; types: Types; assets: Assets }>) {
  if (object.kind === 'stack') {
    return <StackAt stack={object} table={table} types={types} assets={assets} />;
  }
  const type = types[object.type];
  if (!type) return null;
  return (
    <Group x={object.pos[0]} y={object.pos[1]} rotation={object.rot}>
      <Component piece={object} type={type} assets={assets} />
    </Group>
  );
}

/** A stack as it lies, as the table draws it: a pile shows its top card, a fan or spread each card. */
function StackAt({
  stack,
  table,
  types,
  assets,
}: Readonly<{ stack: Stack; table: TableContents; types: Types; assets: Assets }>) {
  const pieces = stack.items
    .map((id) => table.objects[id])
    .filter((p): p is Piece => p?.kind === 'piece');
  const top = pieces.at(-1);
  const type = top && types[top.type];
  if (!top || !type) return null;
  const [w, h] = sizeOf(type);
  const offsets = stack.layout ? stackOffsets(stack.layout, pieces.length, [w, h]) : [];
  const shown = stack.layout ? pieces : [top];
  const badge: [number, number] = [(offsets.at(-1)?.[0] ?? 0) + w / 2 - 1, -h / 2 + 1];
  return (
    <Group x={stack.pos[0]} y={stack.pos[1]} rotation={stack.rot}>
      {shown.map((piece, i) => {
        const pieceType = types[piece.type];
        const [dx, dy] = offsets[i] ?? [0, 0];
        return (
          pieceType && (
            <Group key={piece.id} x={dx} y={dy}>
              <Component piece={piece} type={pieceType} assets={assets} />
            </Group>
          )
        );
      })}
      <CountBadge count={stack.items.length} at={badge} />
    </Group>
  );
}

/** Every hand that holds something, face up, under its player's name. */
function Hands({
  table,
  types,
  players,
}: Readonly<{ table: TableContents; types: Types; players: Record<string, string> }>) {
  const hands = new Map<string, Piece[]>();
  for (const object of Object.values(table.objects)) {
    if (object.kind !== 'piece' || !object.hand) continue;
    hands.set(object.hand, [...(hands.get(object.hand) ?? []), object]);
  }
  if (hands.size === 0) return null;
  return (
    <ul className="replay-hands" aria-label="Hands">
      {[...hands].map(([player, pieces]) => (
        <li key={player}>
          <span className="replay-hand-name">{handName(player, players)}</span>
          <span className="replay-hand-cards">
            {pieces
              .toSorted((a, b) => a.z - b.z)
              .map((piece) => (
                <Thumbnail
                  key={piece.id}
                  piece={piece}
                  length={HAND_CARD}
                  face="up"
                  types={types}
                />
              ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Whose a hand is, in words: a player's, or the cards waiting at an empty seat. */
function handName(hand: string, players: Record<string, string>): string {
  const seat = seatOfHand(hand);
  return seat === undefined ? `${players[hand] ?? hand}'s hand` : `Waiting at ${seat}`;
}
