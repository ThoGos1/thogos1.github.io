# Enzyme reaction mind map

An interactive map of enzyme-catalysed reactions: pick a start and a target molecule to see routes, click a
molecule or reaction for details, or open the reaction database table. No build step and no libraries:
open `index.html` in a browser. To publish it, put the whole folder on GitHub Pages.

## Files

| File | What it holds |
| --- | --- |
| `index.html` | The page: tabs, route finder, key, map area, database table and the rules page |
| `style.css` | All styling, with light and dark colours as variables at the top |
| `js/data.js` | The data: molecule boxes (`NODES`), reactions (`RX`), structures (`STRUCT`), islands (`ISLANDS`) |
| `js/structures.js` | Draws skeletal structures from the text notation in `STRUCT` |
| `js/mechanisms.js` | Electron-pushing mechanisms (`MECH`) and their numbered steps (`STEPS`) |
| `js/app.js` | Builds the map, side panel, route finder, table and tabs |

The scripts must stay in this order, as in `index.html`: each one uses the ones before it.

## Changing the chemistry

- **Add a molecule:** add a row to `NODES` and a structure to `STRUCT` with the same id.
- **Add a reaction:** add a row to `RX`. The field order is written in the comment above it.
- **Structure notation:** items are separated by spaces and drawn as a zigzag. `.` is a carbon (its CH, CH2 or CH3
  label is worked out from the bonds), `=.` is a carbon double-bonded to the previous item, `.(=O)` adds a
  substituent, `.(+)` a positive charge, and ` | ` separates the rows of a vertically stacked structure.
- **Mechanism:** add an entry to `MECH` and the numbered steps to `STEPS`, using the same reaction id. Reactions
  without an entry show "(NO KNOWN MECHANISM)".
