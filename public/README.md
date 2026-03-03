# Pokemon Hi-Lo (Standalone)

A minimal local-only hi/lo game:
- Uses **CAD** prices from `data/cards.csv` (USD is ignored).
- Uses **local images only** from `public/images/`.
- Player never sees prices (server keeps prices private).
- Round 1: "More or less than **$40 CAD**?"
- Round 2+: "More or less than the **previous card**?"
- 8-second timer per guess.

## Setup

1) Install dependencies
```bash
npm install
```

2) Put card images into:
`public/images/`

### Image naming
By default, the game derives a **slug** from the PriceCharting URL (CSV column `Name`) and expects an image file:
`public/images/<slug>.jpg` (or `.png`, `.webp`, `.jpeg`)

**Optional:** add a CSV column `ImageFile` (e.g. `mycard.png`) to use an exact filename instead of the slug.

Example:
`https://www.pricecharting.com/game/pokemon-black-bolt/serperior-ex-164`
→ `public/images/serperior-ex-164.jpg`

3) Run
```bash
npm start
```

Open: http://localhost:3000

## Check missing images
```bash
npm run missing-images
```

## CSV format

The app expects these headers (case-sensitive):
- `Name` : PriceCharting URL
- `CAD`  : CAD price like `$48.3`

Other columns are ignored.
