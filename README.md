# Ludo online

Run locally (Node 18 or later): `npm install`, then `npm start`, and open http://localhost:3000

Put it online: push this folder to a GitHub repository, then create a web service on a Node host
that supports WebSockets (Render, Railway, Fly.io). Build command `npm install`, start command `npm start`.
Share the host's HTTPS address and the room code.

Notes
- Rooms are held in memory, so a restart or a sleeping free instance ends games. Run one instance only.
- There is no authentication. Anyone who has a room code can join, and a modified client could tamper with a game.
