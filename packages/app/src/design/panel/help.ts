// What each part of the inspector is about, in a sentence or two, with the page of
// the docs that says more. Shown by the question mark beside its heading.
import type { Help } from '../../ui/HelpTip';

const GUIDE = 'howto/design-components.md';

export const HELP = {
  basics: {
    text: 'What the component is (a piece such as a card, tile or meeple; a zone of the table; a die; or a counter), its name and its size in millimetres.',
    doc: `${GUIDE}#what-it-is-and-what-it-does`,
  },
  behaviour: {
    text: 'What players can do with it on the table: turn it over to its back, rotate it, or pile it up into stacks and decks. Each is off until ticked.',
    doc: `${GUIDE}#what-it-is-and-what-it-does`,
  },
  values: {
    text: 'The values a die can roll or a counter can show: a range of whole numbers, or a list such as sun, rain, frost.',
    doc: `${GUIDE}#what-it-is-and-what-it-does`,
  },
  fields: {
    text: 'Values each copy has its own of, such as a card’s title or cost. Faces show them with {{name}}, and the Inventory page fills them in for each variant.',
    doc: `${GUIDE}#variants-what-changes-from-card-to-card`,
  },
  dropAreas: {
    text: 'Where other pieces land when they are dropped on this one: a grid of spaces, the points of a score track, a supply area, a discard pile, a bag and more.',
    doc: `${GUIDE}#drop-areas-for-boards`,
  },
  playerKit: {
    text: 'Pieces every player gets a set of, in their own colour, such as workers or score markers. The colours are the project’s, marked on the Assets page; tick this component into the kit and say how many each player gets.',
    doc: `${GUIDE}#pieces-for-each-player`,
  },
} satisfies Record<string, Help>;
