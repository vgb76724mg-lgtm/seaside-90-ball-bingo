# Arcades on Acid: Seaside 90-Ball Bingo v1

100% free play: fun points only. No money, no cash-out and no betting.

## Run it
    cd /workspace/bingo_90ball
    npm install        # already done
    npm start          # PORT=8090 by default
- TV / host: http://localhost:8090/tv. The QR code on screen uses your Wi-Fi IP, so phones on the same Wi-Fi can scan it and join.
- Phone ticket: /ticket?room=ABCD. You can also open /ticket and type the 4-letter code.
- Solo play on one screen: /play

## Tests
    npm test           # unit tests: ticket generator, 6-ticket strip, Fisher-Yates draw, claim checks, QR
    npm run e2e        # Playwright: real server + TV + 2 phones over WebSockets -> verify/bingo_v1_verify.png

## Custom caller voices
Put MP3s in public/voice/ and map them in public/voice/voiceSlots.json under "slots", e.g. {"11": "/voice/legs_eleven.mp3"}.
You can also map them in the TV's Host Settings drawer.
Keys: 1-90, eyesDown, win1, win2, win3, bogus, checking, welcome. If a key has no file, the built-in British synth voice is used.

## Characters
The PNGs in public/avatars/ are copies of our Perp Boy cast. The originals were not touched.
Add an entry to shared/avatars.js to add another character.
