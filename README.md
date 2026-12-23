# Flip 7 scorekeeper

Keeps score for the card game Flip 7, remembers your players, and builds stats over time. People at the table can scan a code to watch the game live on their own phones.

The address is `https://gntatro-bv.github.io/Flip7/`. Add it to your home screen and it opens like an app, with or without a signal.

## Letting people watch

Out of the box, games are saved only on the phone you score from. To save them online and show a code to scan, open **Setup** and follow the three steps:

1. Make a free project at [Supabase](https://supabase.com/dashboard/projects).
2. Copy the setup script from the app, paste it into the project's **SQL Editor**, and press **Run**.
3. Paste the project's address and its publishable key into the app, and press **Connect**.

After that, the button at the top right shows a code. You get a new random one each time you open it, and every code stops working at 4 AM.

A new phone takes over by doing the same steps with the same project. The games come with it.

Free Supabase projects pause after about a week without use. Open the project in Supabase to wake it. Scores you enter in the meantime stay on the phone and go up afterwards.

## On a TV

Press the code button and choose **Send a TV link**, then open that link in the TV's browser, or on a laptop plugged into the TV. It has two screens, **Tonight** and **All time**. Switch with the buttons at the top or the left and right arrow keys. It updates by itself, keeps the screen awake where the browser allows it, and shows a code for people to scan. Like the codes, the link stops at 4 AM.

## Who can see what

- The page and its code are public. Your players and scores aren't in here.
- Only the phone that made the setup script can change scores. Its key never leaves the phone except in requests to your own project, and the project keeps only a hash of it.
- Someone with a code sees tonight's games, players' first names as you typed them, and all-time stats. They aren't sent earlier games, and they can't change anything.
- **Stop all codes** in Setup cuts off everyone watching.

## Working on it

Plain files in `site/`, no build step. Pushing to `main` puts it online.

| File | What it does |
| --- | --- |
| `site/logic.js` | Scoring, rules and stats |
| `site/app.js` | The screens, for the scorekeeper and for people watching |
| `site/cloud.js` | Saving online, working offline, and the links in the codes |
| `site/setup.sql` | The script Setup hands out |
| `site/sw.js` | Opening with no signal |

The tests need Playwright (`bugs`, `new`, `saves`, `ideas`, `leave`, `monkey`, `e2e`, `offline`), plus `axe-core` for `look`. `live.cjs` runs the whole thing against a real Postgres and PostgREST, started by `tests/server.sh`; it and `tv` also need `jsqr` and `pngjs`. `logic` and `crosscheck` need only Node.

## Credits

Lettering is [Lilita One](https://fonts.google.com/specimen/Lilita+One) and [Barlow](https://fonts.google.com/specimen/Barlow), both under the SIL Open Font License. Codes are drawn by [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT). This is a home-made scorekeeper, not made by or connected with the makers of Flip 7.
