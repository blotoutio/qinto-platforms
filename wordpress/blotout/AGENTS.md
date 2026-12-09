# Blotout for WordPress: notes for agents

- Read `README.md` first. Run every check in it before calling a change done.
- Send only Qinto's eleven standard events. Sign-in and sign-up send identify plus alias, never an event.
- The store must not get slower. Do not start a Woo session for a guest, write to the database on page views, add autoloaded options or add network calls on a normal page. Keep the scripts in `assets/js/` under their size test, and load a script only on the pages that need it.
- Keep the JavaScript readable: full names, one statement per line, one short comment per function. No build step.
- Private data (this visitor's events or details) goes only on a response marked no-cache, or through `/sync`.
- Fixes must hold for any merchant and any country. Never hardcode one store's layout or a country list.
- The plugin goes through wordpress.org review: escape output, sanitize input, use the `blotout` text domain, and list any new external call or cookie in `readme.txt`.
