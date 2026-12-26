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

**From the scorekeeper's phone.** Cast the phone's screen to the TV, press the code button and choose **Open the TV screen**. Turn the phone on its side. Tap a name to put in a score, and the save button appears when everyone's is in, so you never have to leave the screen. Casting shows whatever is on the phone, so switching to another app shows that instead. This works without Supabase too.

**From a computer.** Choose **Send a TV link**, open it in Chrome on the computer and cast that tab. The scorekeeper's phone stays free. The same link works in a TV's own browser, on a laptop plugged into the TV, or on a spare phone or tablet you cast.

There are two views, **Tonight** and **All time**, and it stays on one until you change it. Use the buttons at the top or the left and right arrow keys. All time can show **Playing now**, which is only the players in the current game (or, between games, the last one), or **Everyone**. Once you've sent a TV link, there's also a switch on the scorekeeper's Game screen that turns the TV within a few seconds. It updates by itself, keeps the screen awake where the browser allows it, and shows a code for people to scan. Like the codes, a TV link stops at 4 AM.

## Letting people enter their own score

Off until you switch it on, with the code or in Setup. Each person scans, picks their name once, and sends in their score each round from their own phone. Two phones can't enter for the same name. Scores land in your round marked "from their phone". You can still enter or change anyone's score, whether or not they send one in, and one you've put in yourself is never replaced. You save the round.

If you ran the setup script before this was added, the app asks you to copy it and run it once more. Your games stay.

## Who can see what

- The page and its code are public. Your players and scores aren't in here.
- Only the phone that made the setup script can change scores. Its key never leaves the phone except in requests to your own project, and the project keeps only a hash of it.
- Someone with a code sees tonight's games and players' names as you typed them. They also see all-time stats, unless you switch **Show them all-time stats** off; then the project doesn't send them. A TV link always gets both.
- They aren't sent earlier games, and they can't change anything. If you let people enter their own score, they can send in one score for the round being played, for the name they picked. The project checks that, and your phone works the score out again from the cards.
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

The tests need Playwright (`bugs`, `new`, `saves`, `ideas`, `leave`, `del`, `monkey`, `e2e`, `offline`), plus `axe-core` for `look`. `live.cjs` and `join.cjs` run the whole thing against a real Postgres and PostgREST, started by `tests/server.sh`; they and `tv` also need `jsqr` and `pngjs`. `logic` and `crosscheck` need only Node.

## Credits

Lettering is [Lilita One](https://fonts.google.com/specimen/Lilita+One) and [Barlow](https://fonts.google.com/specimen/Barlow), both under the SIL Open Font License. Codes are drawn by [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT). This is a home-made scorekeeper, not made by or connected with the makers of Flip 7.
