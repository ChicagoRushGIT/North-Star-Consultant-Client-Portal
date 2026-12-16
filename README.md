# North Star Sports Consultants · website and client portal

This folder holds two things that go live together on one Netlify site:

- **The website** (`public/index.html` and `public/img/`): northstarsportsconsultants.com.
- **The client portal** (`public/portal/`): a private area at `/portal/` where each client sees
  - an **accountability chart**: their people down the side, the deadlines North Star sets across the top, marked Done, Late, Missed or Not needed
  - a **calendar** of meetings, events and deadlines, with a link that shows it in Google Calendar
  - **guidance** notes from North Star for each deadline

## Who can do what

| Login | Sees | Can |
|---|---|---|
| North Star consultants (Michael, Murray, David) | every client | everything: deadlines, guidance, meetings, people, clients, logins and passcodes |
| Client logins (Lee, Harry, Will) | only their own organization | mark chart cells, read guidance, view the calendar and add it to Google Calendar |

Everyone signs in with **their name and their own passcode**. Changes save straight away and show for everyone.

---

## One-time setup (about 15 minutes)

The portal needs Netlify Functions, so the site is deployed from GitHub (drag-and-drop deploys don't run functions). It's the same setup as the Rush accountability chart.

### 1. Put the files on GitHub
1. github.com → **New repository** → name it `northstar-site` → **Private** → Create.
2. Click **uploading an existing file**, open the unzipped `northstar-site` folder and drag **everything inside it** in: `public`, `netlify`, `netlify.toml`, `package.json`, `.gitignore` and this README.
3. **Commit changes**.

### 2. Connect it to Netlify
1. Netlify → **Add new site → Import an existing project → GitHub** → pick `northstar-site`.
2. Leave the build settings alone (`netlify.toml` sets them) → **Deploy**.

### 3. Set your owner passcode
1. In the site: **Site configuration → Environment variables → Add a variable**.
2. Key `OWNER_PASSCODE`, value: a passcode only you know (at least 8 characters).
3. **Deploys → Trigger deploy → Deploy site**.

### 4. Give everyone else a passcode
1. Go to `your-site/portal/`, sign in as **Michael Cockroft** with the owner passcode.
2. **Settings → Portal logins → Edit** next to each person, type a passcode (6+ characters), **Save**.
3. Give each person their passcode in person or by text. They sign in with their full name and passcode.

### 5. Your domain
**Domain management → Add a domain** → `northstarsportsconsultants.com`, then follow Netlify's DNS steps. The portal is then at `northstarsportsconsultants.com/portal/`, and the website's **Client login** link goes there.

---

## Day to day

- **New client:** Settings → Clients → add a name. Then add their people, their deadlines and their logins.
- **Deadlines and guidance:** Settings → Deadlines & guidance. Tick who each deadline applies to. Each one becomes a column on the chart and a gold item on the calendar.
- **Meetings:** Calendar → **Add meeting or event** (or double-click a day). Clients can add any meeting to their own Google Calendar with one click.
- **Google Calendar sync:** Calendar tab → copy the calendar link → in Google Calendar on a computer, **Other calendars → + → From URL** → paste. Everything in the portal then appears in Google Calendar automatically. Google refreshes subscribed calendars every few hours, so a brand-new meeting can take a little while to appear.
- **A calendar link was shared with the wrong person:** Settings → **Make a new calendar link**.
- **Someone forgot their passcode:** Settings → Portal logins → Edit → type a new one.
- **Backups:** Accountability tab → **Export CSV** at the end of each quarter.

## Good to know

- **Where the data lives:** Netlify Blobs on your Netlify site. GitHub only holds the code, so portal edits never need a GitHub upload. The first load copies the starting data in `netlify/seed/portal.json`; after that the live data is what counts.
- **Passcodes** are stored scrambled (hashed), never as plain text. The owner passcode lives only in the Netlify environment variable.
- **Sign-in** lasts until the browser tab is closed.
- **Changing the website:** edit `public/index.html` on GitHub (or ask Claude for an updated file and upload it). Netlify redeploys automatically and portal data is untouched.
