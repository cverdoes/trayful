# Play with others

Playtesters can join your table from their own computers, each with a private hand the others cannot see. Trayful still runs on your computer; the others open a link to it.

## On the same network

1. Start the table with `--share`:

   ```sh
   pnpm trayful play ../my-game --share
   ```

   Trayful prints invite links to the table it opened, such as `http://192.168.1.20:4317/join/…`, one for each of your computer's network addresses.

2. Send one of the links to your playtesters. Anyone who has it can join that table, and only that table, so keep it within the group.
3. Each playtester opens the link, picks a name and is at the table. Their names appear in the toolbar, with how many cards each holds.

Your computer's firewall may ask whether to let Trayful accept connections; allow it for private networks.

## Anywhere, through a tunnel

When your playtesters are elsewhere, `--tunnel` gives the table a public address. Your computer accepts no connections from the network; everything goes through the tunnel, and the address stops working when you stop Trayful. There are three kinds:

| Tunnel                | Address                                                        | What you need                                                                                                         |
| --------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `--tunnel`            | A new `https://some-random-words.trycloudflare.com` each start | [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), no account |
| `--tunnel tailscale`  | The same `https://<computer>.<tailnet>.ts.net` every time      | [Tailscale](https://tailscale.com/download), signed in; free                                                          |
| `--tunnel cloudflare` | Your own name, such as `https://play.mygame.com`               | `cloudflared`, and a domain on Cloudflare                                                                             |

An invite link keeps working from one session to the next, so with an address that stays the same, the link you send once is the link your playtesters use every time, and their browsers remember who they are.

### A quick tunnel

```sh
pnpm trayful play ../my-game --tunnel
```

Trayful prints an invite link such as `https://some-random-words.trycloudflare.com/join/…`. The address changes every time you start, so send the new link each time. Playtesters who come back on the new address [pick who they are](#coming-back) when they join.

### Tailscale Funnel

[Tailscale Funnel](https://tailscale.com/kb/1223/funnel) serves the table at your computer's name in your tailnet. Install Tailscale, sign in, then:

```sh
pnpm trayful play ../my-game --tunnel tailscale
```

The first time, Tailscale asks you to allow Funnel for your tailnet, and Trayful prints the link to do so. Playtesters need nothing but the link. Trayful turns the funnel off when you stop it. Funnel uses your computer's port 443, so only one funnel can run at a time.

### A named Cloudflare tunnel

With a domain on Cloudflare, a [named tunnel](https://developers.cloudflare.com/tunnel/get-started/) answers at a name of your choosing, such as `play.mygame.com`:

1. In the Cloudflare dashboard, create a tunnel and copy its token.
2. Give it a public hostname, `play.mygame.com`, for the service `http://localhost:4317` (or the port you start Trayful on).
3. Start Trayful with the token in `TRAYFUL_TUNNEL_TOKEN` and the name in `--public-url`:

   ```sh
   TRAYFUL_TUNNEL_TOKEN=… pnpm trayful play ../my-game --tunnel cloudflare --public-url https://play.mygame.com
   ```

### A tunnel of your own

Any other tunnel or proxy works too, such as [ngrok](https://ngrok.com): start it yourself, and give its address with `--public-url` so the invite links use it. Trayful asks its own address through it at start, and refuses to go on if the request arrives as if from your computer: a tunnel must keep the public `Host` header or add `X-Forwarded-For`, or everyone with a link would be the host.

## Coming back

A browser remembers its player for the address it joined on. When the address changes, or a playtester comes back on another browser, the join screen lists the players of that table who are away: they pick **I'm Anna**, you get a question at the table, and when you say **Yes, it's Anna** they are back with Anna's seat and hand. Only you can confirm it, since anyone with the invite link could pick a name.

Next to an away player's name in the toolbar, you can also:

- **Copy a link that brings them back**: a link that signs them back in on any browser, once. Send it to them before the next session.
- **Put their hand on the table**, face down, when they are not coming back. **Undo** takes it back.

## While you play

- **Your hand** is the strip along the bottom of the screen. Drag a card from the table, or straight off a pile, onto it to take it into your hand. Only you see what is there.
- Drag a card **out of your hand** onto the table to play it face up, or onto a pile to put it on top. Hold **Alt** while you drop it to play it face down. Double-click a card in your hand to play it into the middle of your view.
- Drag the **top edge of your hand** to make it taller or shorter; the cards grow with it. This browser remembers the height. Double-click the edge to reset it.
- Press **H** to shrink your hand to a small bubble in the lower left corner that shows how many cards you hold, and **H** again, or a click on the bubble, to open it. You can still drop cards on the bubble. This browser remembers which you chose.
- When someone else moves something, a note at the bottom says who did what, without naming hidden cards.
- **Invite players** in the toolbar's **More** menu makes links to any table: pick the table, then copy a link. **New link** replaces that table's link if it got out to the wrong people; guests already at the table stay. Only you, the host, see it, and only you can make, copy or delete tables and print.
- **Undo** takes back your own last move, not other players' moves.

Face-down cards are hidden from everyone: no one can find out which card it is from the page, not even by looking at what the browser was sent. See [Players and hands](../reference/players-and-hands.md) for exactly what each player sees.

## With an agent

An agent connected over MCP joins the table under a name of its own, such as **Claude**, and may claim a free seat; it then has its own hand. Ask it to "deal three cards to each of us, Bob and you included", and it deals into `hand:bob` and its own hand, such as `hand:claude`; it can play from its hand, but never sees yours. Several agents can join one table, each under its own name, as players of their own.

## With an engine

A program can run the game too: it knocks, you let it in from a prompt, and it asks players questions and moves pieces. See [Run your game with an engine](game-engine.md).
