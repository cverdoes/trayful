// The spots players just pointed at, drawn over the table as a ripple in their colour
// with their name, so a remote playtest can say "this one" without a shared screen.
import { useEffect } from 'react';
import { useStore } from '../store';
import { POINT_MS, stillShowing } from './points';
import { pageOf } from './viewport';

export function PointRipples() {
  const points = useStore((s) => s.points);
  const players = useStore((s) => s.players);
  // Panning or zooming moves the spots along with the table.
  useStore((s) => s.viewports);
  useEffect(() => {
    if (points.length === 0) return;
    const fades = Math.min(...points.map((p) => p.time)) + POINT_MS - Date.now();
    const timer = setTimeout(
      () => useStore.setState((s) => ({ points: stillShowing(s.points, Date.now()) })),
      Math.max(0, fades),
    );
    return () => clearTimeout(timer);
  }, [points]);
  return (
    <>
      {points.map((point) => {
        const page = pageOf(point.surface, point.at);
        const who = players.find((p) => p.id === point.player);
        if (!page) return null;
        return (
          <div
            key={point.key}
            className="point-ripple"
            style={{ left: page[0], top: page[1], color: who?.color }}
            aria-hidden="true"
          >
            {who && <span style={{ borderColor: who.color }}>{who.name}</span>}
          </div>
        );
      })}
    </>
  );
}
