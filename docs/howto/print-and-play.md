# Print and play

Trayful prints your components at their real size, to cut out and play at a real table.

1. Open your project on a table and pick **Print and export** from the **More** menu in the toolbar. A page opens with your components laid out on sheets of paper.
2. Choose the paper and what to print (see below). The sheets change as you choose.
3. Press **Print**, or use your browser's print dialog (Ctrl+P or Cmd+P). Choose **Save as PDF** for a file, or a printer. Set the scale to **100%** (sometimes called "actual size"), not "fit to page", and pick the same paper in the dialog as on the page.
4. Cut along the edges.

Sizes are millimetres throughout, so a 63 × 88 mm card prints at 63 × 88 mm. Measure one card after printing to check that nothing was scaled.

## Paper

| Choice      | What it does                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Paper       | A4, Letter, A3, Tabloid (11 × 17 in) or a custom size in millimetres. The page starts with Letter in the US, Canada, Mexico and other Letter countries, and with A4 everywhere else. |
| Orientation | Portrait, landscape, or whichever fits more on each sheet.                                                                                                                           |
| Margin      | The blank edge around each sheet, 6 mm unless you change it. Most home printers cannot print right to the edge of the paper.                                                         |

Components of the same size sit in a grid with no gap between them, so neighbours share a cut line: cut each line once, right across the sheet. Each size starts on a row of its own. Anything larger than the paper, such as a big board, is shrunk to fit a sheet of its own, and the page says so; print it larger at a copy shop if you need it full size.

## Bleed and crop marks

A cut is rarely exactly on the line. With **Bleed** set to a few millimetres, each component's picture runs on past its cut, so a cut a little off shows more picture rather than a white edge. Print shops usually ask for 3 mm (⅛ in, or 3.175 mm, in the US).

- Rectangles carry on their edges as a mirror image, so colours, patterns and pictures run on as they were. Their corners print square; round them off with a corner punch after cutting.
- Round and other shapes get a slightly larger copy of themselves behind them.
- Components with bleed sit apart, their bleeds meeting halfway between two cuts, so each needs its own cut.

**Cut guides** show where to cut:

| Choice         | What it prints                                                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashed outline | A faint line round each component. Not offered with bleed, where it would print over the picture.                                                                       |
| Crop marks     | Short lines in the margins, in line with every cut, around each grid. Line a ruler up with a pair of marks and cut right across the sheet. The usual choice with bleed. |
| None           | Nothing, for a print shop that adds its own.                                                                                                                            |

Crop marks need a little room in the margin; with a very small margin they get shorter, or are left out.

## What to print

The list beside the sheets has every component in the box. Tick or untick a component to print it or not, or open its designs to tick single cards. The search box finds components by name or by their text, so reprinting the three cards you just changed is a search and a few ticks.

| Choice | What it does                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Copies | **Every copy** prints as many as the box holds. **One of each variant** prints each variant once, such as one coin instead of twenty. |
| Sides  | **Fronts and backs**, **Fronts only**, or **Backs only**, for a sheet of card backs printed once and used for every reprint.          |

## Printing on both sides

With fronts and backs, each sheet of fronts is followed by a sheet of their backs, placed so that each back lands behind its front when the printer prints on both sides. Tell the page which edge your printer turns the paper over, as its print dialog calls it: **long edge** (the usual one) or **short edge**. A sheet with nothing two-sided on it is followed by an empty page, to keep fronts and backs in step.

## Exporting pictures

**Export images…** saves a picture of each chosen design, for a print shop that wants one file per card, a web page, or another program. It uses the same choices as the sheets: the ticked components and designs, the sides, and the bleed. Each design is drawn once, whatever the copies say.

Pick a resolution, 150, 300 (what print shops usually ask for) or 600 dpi, and press **Export**. The page draws the pictures one by one and downloads a ZIP file named after the project, with a folder for each component:

- `action-card/action-card.harvest.png` for a component with one side, or `action-card/action-card.harvest-front.png` and `action-card/action-card.harvest-back.png` for one with two.
- `action-card/back.png` once, instead of a back for every design, when all its backs look the same.

The pictures are PNGs at the component's size plus its bleed, so a 63 × 88 mm card with 3 mm bleed at 300 dpi is about 815 × 1110 pixels, with a transparent background outside round and other shapes.

For Tabletop Simulator, **Export deck sheets…** lays the chosen cards out on the grid pictures it loads as decks; see [Export decks for Tabletop Simulator](tabletop-simulator.md).

## Sharing a ready page

The page keeps your choices in its address, so a bookmark or a link opens it ready to print, for instance `?project=my-game&print&paper=letter&copies=designs&only=event-card`. Your browser also remembers the paper and the other choices for each project, but not what to print. The page shows what is in the box when you open it, including changes you saved since opening the table.
