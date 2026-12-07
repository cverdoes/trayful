// The browser tests start with the tours put away, as someone who has seen them, so a
// tour's card never covers what a test clicks. The tour's own spec turns them back on.

/** The tours a browser remembers not to start by itself. */
export const TOURS = ['table', 'design'];

/** Storage for a browser at `origin` that has put every tour away. */
export function toursOff(origin: string) {
  return {
    cookies: [],
    origins: [
      {
        origin,
        localStorage: TOURS.map((name) => ({ name: `trayful.tour.${name}`, value: 'hidden' })),
      },
    ],
  };
}
