# Playing with others

Start the table with `--share` or `--tunnel`, and Trayful prints an invite link to send your playtesters. They open it, pick a name, and play on that table, and no other.

```sh
npx trayful play my-game --share
```

| Option               | Who can join                                                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `--share`            | Anyone on your network                                                                                                                        |
| `--tunnel`           | Anyone, anywhere; needs [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), no account |
| `--tunnel tailscale` | Anyone, anywhere, at the same address every time; needs [Tailscale](https://tailscale.com/download), signed in                                |

> **Keeping the same link.** A quick tunnel's address changes every start; `--tunnel tailscale` keeps the same one, so the link you send once keeps working. Playtesters who come back on a new address or browser pick who they are, and you confirm it.

**Invite players** in the toolbar's **More** menu makes links to any of your tables. Everyone undoes only their own moves. Only the host can make or delete tables, print, invite and connect agents.

## Your hand

Everyone has a private **hand** along the bottom of the screen.

- Drag cards onto it to keep them hidden, and drag them out to play them. Hold **Alt** to play one face down.
- Drag a card onto another in your hand to put it just before it, or after it on its right half.
- The sort button puts cards of a kind together.

> **What the others see.** Only how many cards you hold. Face-down cards stay hidden from every browser, down to the data it is sent.

See [Play with others](../howto/play-with-others.md) for every kind of tunnel, and [Players and hands](../reference/players-and-hands.md) for seats and hands in the project files.
