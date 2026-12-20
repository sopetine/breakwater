# Breakwater

[Play in your browser](https://sopetine.github.io/breakwater/)

A top-down team shooter set in a container port. Play solo with bots or bring a second player onto the blue team. First team to ten kills wins.

![Breakwater harbor](assets/harbor.webp)

## Playing

Cargo Quay starts at Large size with night darkness set to 100%. Choose the map size on the main menu. Match settings control team sizes and nighttime darkness. Press **T** during play to change lighting. Night reduces bot detection range as well as your own peripheral vision. Allies share sight lines.

Bright ground is directly visible. Muted areas are visible only to teammates. Dark ground is outside the team’s view. In open space, sight fades gradually at the sides and behind you. Walls and containers still block sight at their edges.

The four crosshair arms spread independently along the horizontal and vertical axes as distance, movement and recoil change the shot distribution. The center marks the intended endpoint within weapon range. Amber indicates an obstructed shot and a small square marks the first obstruction. A hit briefly turns the crosshair red.

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | WASD or arrows | Left stick |
| Aim and fire | Mouse and left button | Touch and hold the map |
| Walk quietly | Shift | Walk |
| Switch weapons | 1, 2, 3 | Swap |
| Reload | R | Load |
| Grenade | Hold right button to aim, release to throw, or G | Frag at the last aim point |
| Day or night | T | Sun button |
| Pause | Esc | Pause button |

For co-op, choose **Co-op → Host room**, share the displayed URL, then press **Deploy**. The other player opens the link and selects **Join**. The host runs the match and controls restarts. Both players can pause.

Solo play uses local assets. Co-op uses PeerJS public signaling and a WebRTC data channel. A room link is intended for a trusted friend. If a connection times out, try Join again. Some networks block peer connections.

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
