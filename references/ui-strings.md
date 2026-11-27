# Interface strings

Use this only when the user asked for the diagram in a language other than English. Put the translations into the `"ui"` object of `model.json` and set `"lang"` to the language code. Any key you leave out stays in English.

| Key | English default |
|---|---|
| `one` | one |
| `many` | many |
| `zero` | zero (optional) |
| `crossing` | crossing, no connection |
| `hint` | Click a table to keep only its relations. Line colour follows the parent table's group. |
| `fit` | Fit |
| `zoomIn` | Zoom in |
| `zoomOut` | Zoom out |
| `canvas` | Diagram: drag to pan, Ctrl + wheel to zoom |

Example:

```json
{ "lang": "de", "ui": { "one": "eins", "many": "viele", "fit": "Einpassen" } }
```
