# er-diagram — a Claude skill

Turns any description of a data model — SQL DDL, Mermaid / DBML / PlantUML, plain English, or a screenshot or PDF of someone else's schema — into a clean, readable ER diagram. The result is an interactive HTML page, optionally exported as SVG and PNG.

- **Right angles only.** Relation lines run horizontally and vertically with 90° turns: no diagonals, no spaghetti.
- **Grouped by meaning.** Tables are arranged into labelled subject areas ("Catalog", "Billing", …), and line colour follows the parent table's group.
- **Arc jumps at crossings.** Where two lines cross without connecting, one hops over the other, so you can always tell which line goes where.

Claude only writes a small `model.json`. Layout, routing, arc jumps and the page are produced by a bundled script, so the diagram stays clean no matter how messy the source. This is an [Agent Skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview) for Claude Code and the Claude apps.

## Examples

### 1. From SQL DDL

> "Make a proper ERD from this Postgres schema." *(11 `CREATE TABLE` statements)*

Shows: groups proposed by the skill, a self-relation (`categories.parent_id`), junction tables living next to their parent, `1:1` from a unique FK.

![Online course platform ERD](examples/01-online-courses/erd.png)

<sub>Source: [schema.sql](examples/01-online-courses/schema.sql) · model: [model.json](examples/01-online-courses/model.json) · interactive page: [erd.html](examples/01-online-courses/erd.html) · vector: [erd.svg](examples/01-online-courses/erd.svg)</sub>

### 2. From a plain-English description

> "Draw an ERD for a small clinic booking system: doctors with a specialty who may report to a head doctor, patients booking appointments, online appointments have no room, one visit note per appointment, prescriptions per note."

Shows: optional ends (`0..1`, `0..N`) drawn with circles, an optional self-relation ("reports to"), field comments.

<img src="examples/02-clinic/erd.png" alt="Clinic booking system ERD" width="420">

<sub>Source: [request.md](examples/02-clinic/request.md) · model: [model.json](examples/02-clinic/model.json) · interactive page: [erd.html](examples/02-clinic/erd.html) · vector: [erd.svg](examples/02-clinic/erd.svg)</sub>

### 3. Redrawing a Mermaid diagram

> "Clean up this ER diagram from our old wiki." *(Mermaid `erDiagram`, 19 entities)*

Shows: cardinalities copied exactly from the source (`||--|{` becomes `1:1..N`), arc jumps where lines cross, tables without relations moved into a note below the diagram.

![Warehouse and fulfilment ERD](examples/03-warehouse/erd.png)

<sub>Source: [schema.mmd](examples/03-warehouse/schema.mmd) · model: [model.json](examples/03-warehouse/model.json) · interactive page: [erd.html](examples/03-warehouse/erd.html) · vector: [erd.svg](examples/03-warehouse/erd.svg)</sub>

The HTML page adds zoom and pan, a light/dark theme that follows the system, and click-to-focus: click a table and only its relations stay highlighted.

## Visual language

| Element | Meaning |
|---|---|
| Dashed coloured frame | A group of tables that belong to one subject area |
| Line colour | The group of the parent table (the "one" side) |
| Single bar `┼` | Exactly one |
| Crow's foot | Many |
| Circle | Zero (optional) — `0..1`, `0..N` |
| Double bar | At least one — `1..N` |
| Arc | Lines cross here but are **not** connected |
| Bold field name | Part of the primary key; keys `PK`, `FK`, `UK` are shown in their own column |

## Privacy & security

**Your schema never leaves your machine.** The diagram is built by a local Node.js script; nothing is uploaded to an online renderer.

| Step | Where it runs | Network |
|---|---|---|
| Extracting the model from your source | Claude (your normal conversation) | — |
| Layout and line routing | `scripts/erd.js` + bundled `elkjs`, locally in Node.js | None |
| SVG export | `scripts/erd.js`, locally | None |
| PNG export (optional) | Local headless Chromium via Playwright, if already installed | None — the SVG is rendered from memory |
| Viewing the HTML page | Your browser | Loads the Inter / JetBrains Mono / Space Grotesk web fonts from Google Fonts |

- **Nothing is downloaded at build time.** The layout engine (elkjs, Eclipse Layout Kernel, EPL-2.0) is vendored in `scripts/vendor/` and loaded from there. Only if that file were missing would the script fall back to an `elkjs` package from `node_modules`.
- **Nothing is installed without asking.** If Node.js is missing, the skill tells you and installs it only with your consent. Playwright is never installed by the skill; without it the PNG step is skipped with a warning.
- **The script only reads your `model.json` and writes the output files you name.** It does not execute anything from the model; all text is HTML-escaped before it goes into the page.
- **Fully offline:** the only outbound request is the web-font stylesheet in the HTML page. Offline, the page falls back to system fonts and works as normal. SVG and PNG files make no requests at all.

## Contents

| Path | Purpose |
|---|---|
| `SKILL.md` | Instructions for Claude: checking Node.js, choosing the output, extracting the model, grouping tables, the `model.json` format, building and checking the result |
| `scripts/erd.js` | Reads `model.json`, validates tables, fields and cardinalities, lays out the graph with elkjs (layered, orthogonal routing, groups as compound nodes), adds arc jumps and crow's-foot markers, writes the HTML page (fragment or `--standalone`) and optionally `--svg` / `--png`; fails if any diagonal segment remains |
| `scripts/vendor/elk.bundled.js` | elkjs layout engine, bundled so no install is needed |
| `scripts/vendor/ELKJS-LICENSE.md` | Eclipse Public License 2.0 for elkjs |
| `references/ui-strings.md` | Interface strings, for diagrams requested in a language other than English |
| `assets/example-model.json` | A complete worked `model.json` (sales CRM) |
| `examples/` | The examples above: source, `model.json`, HTML, SVG and PNG |
| `.claude-plugin/` | Plugin and marketplace manifests, icon |

**Requirements:** Node.js (any current LTS). Optional: Playwright with Chromium for PNG export.

## Install

**As a Claude Code plugin:**

```
/plugin marketplace add igorkosarev/er-diagram-skill
/plugin install er-diagram@kosarev-skills
```

One line, Claude Code 2.1.275+:

```
/plugin install er-diagram --marketplace igorkosarev/er-diagram-skill
```

**As a plain skill:**

```
git clone https://github.com/igorkosarev/er-diagram-skill ~/.claude/skills/er-diagram
```

**Claude apps (web, desktop):** download the repository as ZIP (Code → Download ZIP), then upload it in Settings → Capabilities → Skills.

Then just ask: *"Make a proper ERD from this schema"*, *"Redraw this DB diagram"*, *"ERD from this description"*.

## License

[MIT](LICENSE) © Igor Kosarev. The bundled elkjs is © Kiel University and others, under the [Eclipse Public License 2.0](scripts/vendor/ELKJS-LICENSE.md).
