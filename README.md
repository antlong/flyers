# Thrillerdelphia Flyer Builder

A local app for producing the shop's printed one-sheet. It runs on your computer and opens in your browser. Nothing is hosted anywhere.

## It is a website now

Version 14 runs on a server and is used in a browser. There is nothing to install on anyone's computer. You are the owner; writers get their own sign-in.

### Put it on a server (Docker, the short way)

You need a small Linux server with Docker, and a web address (for example `times.yourdomain.com`) pointed at it.

1. Copy this folder to the server.
2. Open `docker-compose.yml` and put your address in the two places marked CHANGE ME.
3. Run `docker compose up -d`.
4. Open your address in a browser within half an hour and choose your name and password. That makes the owner account, and the setup page is gone for good.

If more than half an hour passes before anyone sets it up, the page asks for a setup code instead: it is printed in the server log (`docker compose logs app`), or you can choose it yourself with `SETUP_CODE`.

HTTPS is handled by the Caddy web server in the same file. Issues, pictures, accounts and keys are kept in the `flyer-data` volume: back that up.

### Put it on a server (without Docker)

Needs Node.js 20 or newer and Chrome or Chromium on the server (the PDF is drawn with it).

    npm ci
    npm run build
    PUBLIC_URL=https://times.yourdomain.com CHROME_PATH=/usr/bin/chromium FLYER_DATA=/var/lib/flyer NO_OPEN=1 npm start

It listens on `127.0.0.1:4747`. Put a web server with HTTPS in front of it (Caddy: `caddy reverse-proxy --from times.yourdomain.com --to 127.0.0.1:4747`; nginx must pass the `Host` header through and set `X-Forwarded-For`). Do not expose port 4747 to the internet directly.

On SiteGround's Node.js projects nothing needs setting: the site's address is read from the `SITE_URL` the host provides and everything is stored under its `DATA_DIR`. Build command `npm run build`, Node 20 or newer, package manager npm.

Settings, all environment variables: `PUBLIC_URL` (the address people type; required on a server), `PORT`, `BIND` (default `127.0.0.1`), `FLYER_DATA` (where everything is stored), `CHROME_PATH`, `SETUP_CODE` (always ask for this code before the owner account can be made, instead of leaving setup open for the first half hour), `FLYER_SECRET` (encrypts the API keys with this phrase; without it a key file is made in the data folder), `ANTHROPIC_API_KEY` and `GOOGLE_API_KEY` (optional; keys can also be entered in Settings).

### The team

The **Team** button (top bar; owner and editors) lists everyone who can sign in, with their role, status and when they were last active.

- **Owner** (you): everything, including Settings, the API keys and the site's email.
- **Editor**: writes, and can also delete issues and manage the team.
- **Writer**: writes and edits issues, uses the lookups and the writers' desk, exports PDFs.
- **Viewer**: reads and exports. Nothing a viewer changes is saved.

**Add someone**: name, email and role. If the site's email is set up it sends the invite itself; either way you also get the link to copy. The link works once, for seven days, and the person chooses their own password. Nobody, including you, ever sees another person's password.

**For each person**: change their role, **Pause** (they cannot sign in, but are not removed), **Reset password** (signs them out and gives them a new link), **Copy link** or **Email again** while they have not signed in yet, **Remove**. The owner account and your own access cannot be changed from here.

**Forgot password** (on the sign-in page): sends a one-hour link to the email address on the account. It needs the site's email set up, and the person needs an address on their account (your name button, top right, sets your own).

**Email the site sends from** (owner, bottom of Team): make a mailbox on your hosting, for example `times@yourdomain.com`, and enter its outgoing (SMTP) server, port, address and password. Used only for invites and password links. The password is stored encrypted and never shown again. "Send me a test" checks it.

AI features run on the owner's Anthropic key, so the team's use of them is billed to it.

### Two people in one issue

Saving is automatic. If someone else saved the issue after you opened it, your next save is held and you are asked: **Load their version** or **Keep mine**. Whichever you do not choose stays in Earlier versions. It is not live co-editing: two people should not work in the same issue at the same moment.

### Try it on your own computer first

    npm ci
    npm run build
    npm start

Then open http://127.0.0.1:4747 and create the owner account.

## How an issue is made

- **Paste article** (top of the window) is the main way in. Paste the text, or a link to it, and add the pictures. No API key is needed and nothing is rewritten.
- **The page lays itself out.** It picks the largest text that fits. A long article carries over to side two, and the other blocks move behind it. If there is still no room, unfilled placeholder blocks are held back first, then the least important blocks. Held blocks stay in the Outline and return when there is space.
- **Side two is the life of the store**: the calendar, overheard lines, the sales chart, staff reviews, shop notes. Click a block to edit it.
- The interview, build and Assistant tools are optional and are the only parts that use AI.

## Lookups and keys

- **ISBN lookup** uses Open Library (no key). Add a Google API key in Settings and it also searches Google Books when Open Library has no record. The Google key needs the Books API enabled in Google Cloud.
- **Pull events from the store site** (on an Events block) reads the store's events page and fills the calendar. No key, no AI.
- **Fetch it** (in Paste article) reads an article from a link. Sites built in the browser, including the store's own, are opened in this computer's Chrome or Edge to be read.
- **Keys** are saved in `data/settings.json` on this computer, sent only to their own service, and never shown again. Each has a Test and a Remove button. `GOOGLE_API_KEY` and `ANTHROPIC_API_KEY` environment variables override the saved keys.
- `npm test` replays responses captured from the live services and checks every lookup.

## Where things live

- Your issues, pictures, store log and keys are kept in a **FlyerBuilderData** folder in your user folder (for example `C:\\Users\\you\\FlyerBuilderData`), not inside the app. Back that folder up.
- **Updating the app:** unzip the new version anywhere and start it. Nothing needs copying. If an older version left a `data` folder inside its app folder, copy that folder into the new app folder once and it is moved across on the next start.
- PDF export uses the Chrome or Edge already installed on the computer. If neither is found, Export PDF opens the browser's print dialog instead. Set the `CHROME_PATH` environment variable to point at a different browser.
- `PORT` changes the port (default 4747). `FLYER_DATA` points the app at a different data folder.

## How the page fits itself

- The layout engine measures the real page and looks for the arrangement that prints the most at the most readable size. The result, and what would fit more, is explained at the top of the Outline tab.
- It saves room in steps, mildest first: tighter spacing, compact masthead, smaller photos, fewer pull quotes, smaller text down to the limit you set. Only then does it hold blocks back, and it tries every held block again in case it fits.
- Each block can be marked **Must print** or **Hold this back first**, and can be **pinned to the foot of its side**.
- Printing is greyscale by default. Colour is a switch in the Design tab.

## Editing tools

Text fields fix punctuation as you type (curly quotes, real dashes, ellipses). Long text has a small toolbar: bold, italic, subhead, pull quote and Tidy (Ctrl+B and Ctrl+I work). Lists, events and overheard lines are edited as rows; "Edit as text" switches back. Ratings go in half daggers.

Settings save as you type. A change to the flyer name, address, hours, website, Horror Club perks or review link is carried into the open issue (Undo works) and into every saved issue, except where you reworded that line by hand.

## Pictures

Select the feature and the Block tab lists every picture in the article with its caption, Replace, move up or down, and Remove. The toolbar's Picture button puts one after the paragraph you are in; you can also paste or drop a picture file into the text, or drop one on any picture field. In the Paste dialog, "Leave out" drops a picture before the article is placed. Select any block and press Delete to remove it; Ctrl+Z brings it back.

The Outline tab shows a "Before you print" list: captions with no picture, an empty picture block, QR links without https, and event dates that have passed.

## Blocks

Add block is grouped: Stories, The store, Readers, Watch and listen, Layout.

- **Free to watch**: films to stream free. "Pull free films" reads the Internet Archive's feature-film collection and picks five horror films from 1968 or earlier, a different handful each issue, with a QR code to the first. Add Tubi, Pluto or Kanopy picks by hand; those services publish no list the app can read.
- **New music**: "Pull new releases" asks MusicBrainz for albums in the styles named in Settings, from the last six weeks and the next six.
- **From our readers**: letters, two-sentence horror, reader picks. "Import submissions" reads the CSV export of an online form on this computer; email addresses are never imported, and rows marked not to print are left out.
- **Reader poll**: prints tick boxes and a QR code to vote. Load the responses CSV and it prints the results as bars.
- **Cut-out slip**: a dashed coupon to write on and hand over the counter.
- **Word search**: made on this computer from your words, or from the names and titles already in the issue. The grid never changes unless the words do, so the answer key matches.
- **Classifieds**: community notices.

When an issue is too full, book lists, films, music and reader lines are shortened (never under three lines) before any block is held back whole. The Outline says which, and "Always print" stops it for a block.

**Refresh from sources** (Outline) fills the calendar, films, music and the authors list in one press. No AI.

**Next issue** (Issue menu) keeps the shape of the last issue and clears what was only true last month: the article, reviews, lists and reader lines become gaps to fill, past events drop off, the word search turns into last issue's answers, and an open poll becomes the box for its results.

## More than one sheet

Design, Length sets the issue to 1, 2, 3, 4, 6 or 8 pages. The article opens the issue and runs on for as many pages as it needs, each part saying where it continues. Everything else follows in Outline order, each page filled before the next starts. Blocks pinned to the foot stay on page one or go to the back page. With more room, text grows back to a comfortable size and nothing is shortened or held back. Print double-sided, flipping on the long edge.

## The Tabloid sheet

New issues start as Tabloid (11 x 17 in), one sheet printed on both sides. An issue made earlier keeps the paper it was made on; change it on the Design tab under Paper.

A Tabloid page is laid out like a newspaper page, not like a larger Letter page:

- **Stories as modules.** A lead article or an article of about 110 words or more gets its headline across the top and its text in two to four columns underneath. Two short stories in a row share the width, side by side. A story's Block tab has **Shape on the page** to force it across the page or keep it to one column.
- **A rail on the front page.** Short items (lists, reviews, numbers, the calendar, overheard lines) stand in a narrow column down the right-hand side, and the stories run beside it in three wider columns. The engine measures the short items at the rail's width and picks the set that fills it. Design, Paper, **Front page** chooses Automatic (a rail when it costs at most a small step in text size), Always, or No rail.
- **The front page is filled first.** After the feature, each following block that still fits comes forward; the rest goes on the back.
- **A short issue is filled, not left bare.** When there is room to spare the engine adds air, raises the text size (to 11 pt), makes headlines larger on the page with room, and ends the columns level. The Outline tab says when it has done this. Switch it off under Design, Fit.

A full Tabloid issue of mixed stories and short items holds roughly 1,900 to 2,300 words. The Stories tab shows the figure for the issue in front of you, worked back from the measured page.

If copies are folded in half, a QR code lying across the middle of a page is flagged under "Before you print".

## The writers' desk

People write every word that prints. These tools help them do it.

- **Stories tab**: every story with its writer, its length against the length it is written to, how many of its facts have been checked, and its status (idea, assigned, draft in, edited, final). At the top: words written against what the sheet holds, and how much room is left. **+ Story slot** adds an empty article to assign.
- **Assignment sheet**: the stories, writers, lengths, status and briefs as plain text to copy or save and send to your writers. Set a story's length and brief on its Block tab; the brief never prints.
- **Facts to check** (on a story's Block tab): the names, numbers, dates, titles and quoted words in the story, found by pattern on this computer with no AI, each with the sentence it came from. Tick them off as someone checks them; the ticks are kept with the story. It can miss things and may list a word that is not a fact.
- **Editor's read (AI)**: reads a draft the way an editor would and returns three things: whole sentences that could be cut (most useful when a story is over its length), sentences a reader may stumble on, and questions still open. It points and asks. Nothing changes unless you press Cut on a sentence, and Ctrl+Z puts it back. The server passes on only sentences that are in the draft word for word.

**What AI may do** (Settings): off, as it ships, AI never drafts or rewrites copy. It can search for news, turn a link into notes, ask interview questions and give an editor's read. Switching "Let AI draft and rewrite copy" on brings back Build, Notes to copy, Tighten, Better headline, Fill empty space and the art director pass, and lets AI cut a page that runs over.

## Fit to the page

For a story that is too long for its place. It opens by itself after **Paste article** when the piece runs long, and from **Fit to the page** on the Block tab, which also shows how many words over the story is.

- **Cut to fit (AI)** runs straight away: AI chooses whole sentences and paragraphs to remove so the story lands on its length. Nothing is reworded; every word that stays is as written. The cuts are shown struck through.
- **Click any sentence** to keep it or cut it. The bar beside a paragraph does the whole paragraph. The count updates as you go.
- **Edit down to fit (AI)** lets AI edit the wording to length: it cuts, and trims wordy phrases. Quotations must come through word for word, and the dialog warns if one did not, or if a figure appears that was not in the draft. You read and can change the result before using it.
- **Cut from the end** removes whole paragraphs from the bottom until it fits. No AI.
- **Fits at** is the length the story is cut to. It starts at the story's "Length to write to" and can be changed there.
- The story as first written is kept with the block. **Restore the full text** brings it back at any time.

## Proofreading and spelling

**Proofread** (Outline) checks spelling and grammar across the issue on this computer: nothing is sent anywhere and no AI is used. Each finding has Fix, Leave it and Always accept. Names of authors you track, the store's name, italic titles, [gaps] and links are left alone; a capitalised word mid-sentence is treated as a name.

In the installed program, misspelled words are underlined as you type. Right-click one for suggestions, or to always accept it. Right-click also gives cut, copy and paste.

## Public-domain art

Any picture field has **Find public-domain art**. It searches The Metropolitan Museum of Art's open collection, shows only works the museum marks as public domain, and by default only prints and drawings: engravings, woodcuts and etchings are pure black line and print cleanly. The picture is stored with the issue and its credit line is filled in.

## Earlier versions

Issue menu, **Earlier versions**. A copy of each issue is kept as you work (at most one every quarter of an hour, the newest forty). Going back keeps the current version too. Deleted issues are listed there and can be brought back.

## A clean file for the printer

Every exported PDF is made plain before it is saved, because a file that holds anything see-through can print with fine white lines across pictures and large type: the program that prints it stops sending the page as it is and cuts it into bitmap pieces, and the joins show.

- Pictures you added are greyed for real before the page is drawn (at 300 dots to the inch for the size they print at), so the browser never has to draw them on a see-through sheet.
- Any picture that still carries a transparency mask (one linked from another site, for example) has the mask folded in and removed.
- A picture that is grey is stored as grey, so it prints in black ink alone.
- The finished file is checked for masks, see-through ink, blend modes and transparency groups. The result is shown at the top of the "How to print it" box. If anything is left, it says so.

A picture with see-through areas of its own, such as a logo on a clear background, is set on white. Use a version made for a dark background if it sits on black.

## Your printer

Settings, **Printer**. Print the test sheet once, double-sided at actual size on your usual paper. It shows whether the page prints at true size, where the printable edge is, how fine lines, small type and solid black come out, whether the two sides line up, and the smallest QR code that scans at the top, middle and bottom of the sheet. Enter two answers (smallest QR size, and whether solid black shows through) and the app uses them.

After every export the app shows how to print that file (paper, actual size, which edge to flip, greyscale) and the share of each page that is black, with a warning when a page is heavy.

It also shows about what the run costs in black ink. Set the copies in a run and your black cartridge's price and rated pages in Settings, Printer (812XL: 1,100 pages; 812XXL: 2,200). A cartridge's rated pages are Letter pages at about 5% cover, so the estimate scales each page's measured black by its cover and its size. It is an estimate from a picture of the page, not a measurement of the printer.

The test sheet's top and bottom rows of QR codes sit where Epson says print quality can drop. Until you record that they scanned as easily as the middle row, codes pinned to the foot of a page are drawn at least one size above the minimum.

Set up for the Epson WorkForce Pro WF-7840: a wide-format pigment inkjet that prints up to 13 x 19 in, so Tabloid issues and Letter booklets on Tabloid sheets can be printed in-house. Its manual gives a minimum margin of 0.12 in (the flyer keeps at least 0.18 in) and says quality can drop in the top and bottom two inches of a sheet, which is why the test sheet puts QR codes there.

## Authors you follow

The News tab lists the newest and upcoming books by the authors named in Settings, checked once a day against Open Library. No AI, no key. "Put them in the issue" adds or refreshes one book list; each book can also go to a book list or start a review, and "In my store?" checks your catalog. Open Library is edited by volunteers: check titles and dates before printing.

## News searches (AI)

Every AI search for news is told today's date and the issue's date line, and works to a time range you choose on the News tab (a week to two months; a month by default). It must read each article's publication date. The app then checks those dates itself: anything older is left out unless it bears on this issue (a book or film arriving this month, say), and that reason is shown. Results are sorted newest first with their age; undated pages are flagged.

## QR codes and the printer

Codes are drawn by the app itself as sharp vector shapes: black on white, a clear margin of four squares, and each square a whole number of printer dots (never under 0.6 mm), so a 300 or 600 dpi office laser prints clean edges. Print at 100% ("Actual size"), not "Fit to page", or the squares stop landing on whole dots. Shorter links make simpler codes. The Block tab shows the printed size of each code.

## Looks, ink and paper

**Look** (Design tab) is the art direction. One click sets the typefaces, headline style and page furniture:

- **Dead Letter**: gothic nameplate (Grenze Gotisch), worn old-book headlines (IM Fell), Caslon text, centred, double rules, nothing solid.
- **Pulp**: fat slab capitals (Alfa Slab One) with hard shadows, a hollow nameplate, tilted black tags, Zilla Slab text, Creepster for subheads and pull quotes.
- **Shocker**: tall capitals with an outlined echo, a reversed nameplate, black tags, teasers over the nameplate.
- **Paper of Record**: blackletter nameplate, high-contrast serif headlines, centred decks, thick-and-thin rules.
- **Rough Cut**: woodtype with rough, worn edges on the nameplate and main headlines.
- **Classic**, **FearLit**, **Dossier**: the earlier looks, kept so old issues still open as they were.

Every look is black ink on bare paper: no second colour, no tints behind type, no fades.

**Headline sizes follow the sheet.** On 11 x 17 the main headline is never set above about 58 points in a narrow face (about 38 in a wide one such as Pulp or Rough Cut), the second story about 39, short items about 20; smaller papers scale down in proportion. A short page is filled with content, not with bigger type.

**Rough Cut's worn letters** are an effect, and effects put see-through parts in a PDF that printers turn into white lines. So at export the nameplate and main headlines of that look are redrawn as solid grey pictures at 600 dots an inch and placed exactly over the type. Everything else on the page stays real type. The file check in the print recipe still reports no transparency.

On every look the page also does these for itself, each with a switch: headlines sized by their length, a pull quote chosen from real speech in the article when it has none, the section named at the top of inside pages, and teasers for the inside pages over the nameplate. A look also sets body type, text edges and column lines; change any of them afterwards.

**Ink** is how black is laid down: Ink (solid), Toner saver (outlines only) or Engraved (hatching). None use grey tints, which office lasers print blotchy.

**Paper**: Letter, Legal, Tabloid (11 x 17) or Half letter. Each is laid out for itself. In the printer dialog choose the same paper and "Actual size".

**Booklet PDF** (top bar, issues over two pages on Letter or Half letter): pages two to a sheet in fold order, on Tabloid or Letter sheets. Print double-sided, flip on the short edge, fold and staple.

**Research blocks**: Fact box, By the numbers, Timeline, each with a line for where the facts come from. The feature has a Sources field, printed small at its end.

## Safety

- Every page and every request needs a sign-in, except the sign-in page itself. Passwords are stored only as salted scrypt hashes. Sessions are HttpOnly, SameSite=Strict cookies (Secure on HTTPS) and last 30 days.
- Five wrong passwords for a name from one address, or twenty from one address, locks sign-in for fifteen minutes.
- Requests that change anything must come from the site's own pages (Origin and Host are checked), so another website cannot act as a signed-in person.
- API keys are encrypted on disk, are never sent back to a browser, and go only to the service they belong to.
- Anything the server fetches for a lookup, or loads while drawing a page, must be on the public internet: addresses on the server itself or its private network are refused.
- The page renderer signs in with a key that exists only in the running server's memory and can only read.

## Updates

Settings, Updates. Give it either a GitHub repository (owner/name) or a link to a small file like `{"version":"9.1.0","url":"https://…","notes":"…"}`. The app then tells you when a newer version exists and links to it. Installing a new version over the old one keeps every issue: they live in `FlyerBuilderData`, outside the program.

## Tests

`npm test` runs the unit tests (lookups, events, author watch, profile sync, key sealing, update check, the Tabloid page model, the fact finder, the assignment sheet and the ink estimate) against captured real answers.

## Changing the code

- `server/` is the Node server: storage, AI calls (`ai.js` holds every prompt), PDF rendering.
- `shared/blocks.js` is the document model used by both sides.
- `client/` is the React interface. After editing it, run `npm install` (with dev dependencies) and `npm run build`.
