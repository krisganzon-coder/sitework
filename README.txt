Sitework - installable web app

1. Upload every file in this folder to the same folder on any HTTPS static host
   (GitHub Pages, Netlify, Cloudflare Pages, your own web server).
2. Open the site's address on your phone or computer.
   Android / desktop Chrome or Edge: use the Install option in the browser menu.
   iPhone / iPad Safari: Share, then Add to Home Screen.
3. After the first load it works offline. Saved jobs stay on that device and browser.

To release an update, change the version in sw.js (survey-toolkit-v1 to v2).

GPS and compass need this version
---------------------------------
Browsers only give location and compass data to a page served from its own
https:// address, and often block both when the page is embedded inside another
page (as it is inside the Claude app). The copy hosted in Claude can therefore
refuse them. Host these files yourself and open that address directly on your phone.

Free static hosts that accept this folder as-is: GitHub Pages, Netlify, Cloudflare Pages.

On the phone, open the address in Safari (iPhone) or Chrome (Android), then:
  1. Open the GPS tab and press "Start GPS and compass".
  2. Allow Location when asked. On iPhone also allow Motion and Orientation.
  3. If you tapped Don't Allow: iPhone, Settings > Privacy & Security > Location
     Services > your browser > While Using; then quit and reopen the browser.
     Android, tap the lock icon in the address bar > Permissions > allow Location
     and Motion sensors.
  4. Hold the phone flat for the compass. A computer has no compass.
Then use Share > Add to Home Screen (iPhone) or Install (Android) for an app icon.
