# Breakwater

[Play in your browser](https://sopetine.github.io/breakwater/)

A top-down team shooter with two maps, Dust2 2×2 and Cargo Quay. Play solo with bots or invite a friend to the opposing team. First team to ten kills wins.

![Breakwater harbor](assets/harbor.webp)

## Playing

Dust2 2×2 starts at Large size with night darkness set to 100%. Choose Cargo Quay or change the map size on the main menu. The 2×2 name refers to the layout. Set team sizes separately in Match settings.

The Dust2 2×2 layout is adapted from the supplied `de_dust2_2x2.bsp`. It has one site, A. The 2D projection joins overlapping passages at ground level and simplifies angled walls and doors. Both maps use team deathmatch.

Press **T** during play to change lighting. Night reduces bot detection range as well as your own peripheral vision. Allies share sight lines.

In **Match settings**, choose Classic, Fine, Coarse or Off for film grain. Strength ranges from 0% to 16%. The default is Classic at 5%. The browser saves both settings locally.

Bright ground is directly visible. Muted areas are visible only to teammates. Dark ground is outside the team’s view. Enemies fade gradually at the edges of your peripheral vision. Behind cover, only exposed parts of their bodies and weapons are visible. Firing keeps your blind side hidden.

The ellipse shows where shots are likely to land. It rotates with your aim and widens with distance, movement and recoil. The dot marks your aim point within weapon range. Amber means cover is in the way, with a small square marking the first obstruction. A hit briefly turns the ellipse red.

### Weapons

- **1 · M4A1** fires continuously while you hold the trigger. Fire in short bursts to limit recoil.
- **2 · Pump shotgun** fires eight pellets per shell. Tap once per shot. The six-shell magazine and 0.82-second pump cycle reward close-range ambushes.
- **3 · Sniper rifle** can take down a 100 HP opponent with one centered hit. Hold the left button or touch the map to focus the 2× scope around the cursor. Stand still for a green rim, then release to shoot. Switching weapons cancels the shot.

With the sniper equipped, you keep normal vision until you aim. A quick tap has very wide spread. Focusing takes 0.55 seconds, limits movement to 35% speed and hides the rest of the battlefield, including shared sight from teammates. Moving still costs accuracy. The bolt takes 1.35 seconds to cycle.

### Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | WASD or arrows | Left stick |
| Aim and fire | Mouse and left button | Touch the map |
| Walk quietly | Shift | Walk |
| Switch weapons | 1, 2, 3 | Swap |
| Reload | R | Load |
| Grenade | Hold right button to aim, release to throw, or G | Frag at the last aim point |
| Day or night | T | Sun button |
| Pause | Esc | Pause button |

### Versus

1. The host chooses **Versus → Host room** and presses **Deploy** to play Blue. Set both bot counts to zero before deploying for a one-on-one match.
2. Use **Copy link** in the lobby or **Pause → Copy room link** during play. The host’s address bar also contains the invite link. Keep the host tab open.
3. Your friend opens that link and selects **Join** to play Red. They can also paste the link or room code in Versus. Both screens show the same room code.

Joining before deployment waits for the host. Joining later uses the current map, score and pause state. Each side shares sight only with its own teammates. Both players can pause. The host controls restarts.

Solo play uses local assets. Versus tries a direct WebRTC connection using PeerJS. If that stalls for 3.5 seconds or WebRTC is unavailable, the guest automatically tries the host’s standby [itty-sockets relay](https://ittysockets.com/docs/limits). The HUD shows **Relay** when this path is active. A relay can add latency and depends on public service availability.

The guest HUD shows the time in milliseconds from sending a control update to receiving the host’s reply. Movement, aim, weapon switches and firing effects run locally. The host confirms positions, hits, damage and scores. A high reading can still delay other players and hit confirmation.

If the host stops confirming controls for a second, the guest returns to the last confirmed position and sees **Waiting for host**. Play resumes automatically when confirmations return. Keep the host tab active if the browser suspends background tabs.

Share the invite only with a trusted friend. The browsers use the room code to encrypt game data for the relay with Web Crypto (AES-GCM). Use HTTPS or localhost. Older six-character invitations support direct connections only. If an older room times out, refresh both clients and create a new room.

## Local development

Serve the repository over HTTP and open [localhost](http://127.0.0.1:8848/).

```sh
python3 -m http.server 8848 --bind 127.0.0.1
```

Run the tests with Node.js.

```sh
node --test tests/*.test.js
```

## Credits

Adapted from [sopetine/cs2d](https://github.com/sopetine/cs2d/tree/6184f0c0ddcd2f24db79e57ff235d36c96f45bf8). Cargo Quay is a new layout. Harbor artwork and concrete texture were generated for this project. The game draws the containers, crates, soldiers, shadows and lighting in code.

Bundled libraries include [Phaser 3.90.0](vendor/phaser.LICENSE) and [PeerJS 1.5.4](vendor/peerjs.LICENSE).
