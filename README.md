# Send to the car

The web page that sends a picture or a short clip (up to 10 seconds) from a phone to a car's cluster, HUD or centre screen.
It can also make the car's dash colour mask from a photo of the dash (`dashcolour.js`).
Plain files, served by GitHub Pages.

Open it with the link from the car's QR code: this page's address, then everything from the `#` on. That part holds the
car's private key: never share or publish it. Browsers do not send it to the web server.

Uploads are encrypted on the phone (AES-256-GCM) and pass through a relay the car follows.

Unofficial: not made or supported by ANIMOTION or BMW. Based on the last MIT-licensed version of the phone page
(December 2026), with the clip maker fixed for iPhones. MIT, see `LICENSE`.
