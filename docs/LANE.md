# Party Treasure: lane document

For someone who takes a Party Treasure ticket with no history of the project. It covers both
repos, party-treasure-web and party-treasure-api, and how an app takes in the shared header from
[521-studios/access](https://github.com/521-studios/access). Checked on 2027-01-02 against:

| Repo | Commit (main) |
|---|---|
| party-treasure-web | `afae7acf7dfb41c6838baeb70f6cf71f601d3ed9` |
| party-treasure-api | `01396af660909ee3555905d128091205fc3edc34` |
| access | `f5cb10fb24a180dc4836b5111e90c095ad4ce49f` |

Where this page and the code differ, the code is right: fix the page. Ticket ids are in the studio
store (`bd_521Studios-…`, private); they're shortened here to their last part. All three repos are
**public**: unfixed security problems, secrets, account numbers and personal data go in a ticket,
never in a repo, a PR or a review comment.

## What the lane owns

- **party-treasure-web:** the page players and GMs use, and its S3 bucket.
- **party-treasure-api:** `/api/party/*`, one Go Lambda, its DynamoDB table and the daily purge.

Not owned here:

| Thing | Owner |
|---|---|
| CloudFront, certificates, DNS, alarms | 521-infra |
| Sign-in, the account and admin pages, who may see which app, the `access` and `report-a-problem` packages | 521-Auth |
| Who is in a Let's Roll game | membership-service |
| Item cards and the rules search (`pfsrd2-display`) | Encounter Builder |
| The rules data | pfsrd2-data-api |
| Looks: colors, header, name marks, and the PASS on every visible change | 521-Design |

## Where to read what

| Question | Document |
|---|---|
| Web: layout, sign-in, parties, masking, conventions | [`CLAUDE.md`](../CLAUDE.md) |
| API: auth, data model, adoption, purge, conventions | [party-treasure-api `CLAUDE.md`](https://github.com/521-studios/party-treasure-api/blob/main/CLAUDE.md). The best description of how things work |
| The API's contract | `openapi.yaml` in party-treasure-api, also served at `/api/party/openapi.yaml` |
| The shared header's props | "The shared header" in the access README |
| Design behind parties, closing the app, deleting a person | 521-architect `docs/architecture/`: `modules-and-parties.md`, `admin-app.md` §3, `delete-my-data.md`, `membership-service.md`, `public-api.md`, `light-dark.md` |

## Staging and production

| | Staging | Production |
|---|---|---|
| Site | `party-treasure.staging.521studios.com` | `party-treasure.521studios.com` |
| Deployed by | every push to main, in both repos | by hand (`workflow_dispatch`), from main, with Devon's yes |
| Web runs | `afae7acf` | `9f670e6a` |
| API runs | `01396af6` | `2526a57d` |
| Report a problem button | on | off (PR #86, on hold, f15pu) |
| Who can open it | everyone signed in | everyone signed in |

### The release that is waiting (ticket efoii)

Main is ahead of production by three web PRs (#93, #94, #95) and one API PR (#65). They close
Party Treasure to people who don't have it, and show the account picture.

- **Before it:** the closed-app check on staging has passed (04mpl.8; it hasn't been run whole), and
  Devon has said yes.
- **Order:** web first, or both together. An old page with the new API shows a plain error to
  someone who doesn't have the app.
- **Nothing but the picture changes while the app is open to everyone.** It closes when an admin
  closes it in auth-service's settings. The launch plan (mlpvx) does that in production on opening
  day, so this release has to be out before then. Ticket efoii says why.
- **No stored data and no resources change.** The Terraform part is one variable's description.

### Releasing and going back

```bash
gh workflow run deploy.yml -R 521-studios/party-treasure-web --ref main -f environment=production
gh workflow run deploy.yml -R 521-studios/party-treasure-api --ref main -f environment=production
```

There are no Lambda versions to switch to. Going back means re-running the last good deploy, which
builds the old commit again. GitHub allows that for 30 days after the run. **The API goes back
first**, then the web. This way back hasn't been rehearsed.

| To go back to | Command |
|---|---|
| API `2526a57d` | `gh run rerun 53219721891 -R 521-studios/party-treasure-api` |
| Web `9f670e6a` | `gh run rerun 53191875076 -R 521-studios/party-treasure-web` |

The API deploy refuses a plan that deletes or replaces a resource. The **web deploy has no such
guard**, so read the Terraform diff yourself before a web release that changes `terraform/`.

`docs/runbooks/m4-prod-release.md` in party-treasure-api is the plan for the *first* production
release, in December 2026. It is done. Don't follow it for a release today.

## How it works, where the code doesn't make it plain

**Two kinds of party.** A *stub* is Party Treasure's own, with its own roster and invite link. A
*linked* party belongs to a Let's Roll game, and membership-service says who is in it. A stub can be
linked to a game once, one way. Party ids mean nothing: a linked party from before stubs has its
game's id, a stub has a generated one.

**Who gets in when the app is closed.** The sign-in token lists the apps a person can see. Without
Party Treasure every route answers 403 `not_open`. There are two ways in, and both end in a call
from the API to auth-service that names the GM as the one who invited:

1. A party's invite link.
2. Being a player in a Let's Roll game that uses Party Treasure. The page asks the API
   (`POST /access`) before it shows the closed page. So **just loading the page as such a player lets
   them in**, which matters in every test of the closed page.

"Uses it" means a party is linked to the game, or anything is stored for it: an item, coins, a
setting, a release from Encounter Builder. Archived games don't count. Each person can let in 20
others per app; auth-service counts.

**With Let's Roll**, three things cross over:

- *Membership.* The API asks membership-service, not Let's Roll, who GMs and who plays.
  `MEMBERSHIP: "false"` in `deploy.yml` goes back to asking Let's Roll; then players can't be let in
  through their game.
- *Is this game using Party Treasure?* Let's Roll's server asks `GET /games/{id}/in-use` with a
  service token, to show a player the menu row. It learns yes or no and nothing else.
- *Creating a game from a stub.* The API calls Let's Roll's `POST /api/v1/games`.

Neither app reads the other's database, and the table is reached only by this API and its purge job.

**What other apps depend on.** Encounter Builder's server pushes released treasure straight into the
pool, signed with its AWS role, and asks `/parties/{id}/gm` before it links a run. Unknown fields
are a 400, so a new field must be live here before Encounter Builder sends it. Within v1 the API
only ever gains fields and routes.

**Masked items.** The API removes a hidden item's identity before it answers a player. The page
never works it out or stores it.

**Deleted parties** can be restored for 30 days. Then the daily purge erases them for good, and logs
one line per party: its id and row counts.

**Lookups of items** go by the permanent entry id first, then by game-id. Two records can share a
game-id (an item and a trait, say), so never look one up by game-id alone. The page asks for 16 at a
time.

**Sign-in.** One refresh at a time across tabs, because a refresh token works once. Leaving a page
during a refresh used to sign people out (34y24). If a renewal would reload the page while someone
has unsaved work, the page asks first; a new form must count as unsaved work too (`typed` in
`src/App.jsx`).

## Deleting a person's data

`service/cmd/forget` in party-treasure-api lists what is stored about one person, and erases it with
`-delete`. Its header has the exact commands, and `delete-my-data.md` has the order across apps:
Let's Roll first, because this command needs the ids of the games it deleted.

- **Each production deletion needs Devon's yes, every time.** Listing first is not a yes.
- Test only with made-up people, on staging.
- A person is stored in three places: a party's `gm_sub`, a character's `owner_sub`, and the
  `USER#` rows. Code that stores a person anywhere else must be added to `store/forget.go`.
- What their characters hold in someone else's party stays with that party, by design.

## Taking in the shared header

For any 521 app. Party Treasure built the header; 521-Auth owns the package and documents the rest
of it. The props are in the access README; this is what it takes to move an app over.

1. Pin the commit, never a branch:
   `npm install 'git+https://github.com/521-studios/access.git#f5cb10fb24a180dc4836b5111e90c095ad4ce49f'`.
   Check that `package.json` still says `git+https://`, because npm likes to rewrite it. CI can't
   fetch `git+ssh` unless the workflow rewrites it, as ours does.
2. Import `header.css`, then `colors.css`, then the app's own stylesheet.
3. Until the app's light colors have 521-Design's PASS, its own stylesheet says
   `:root { color-scheme: dark }` after those two. Without it, the app turns half light on a device
   set to light.
4. Delete the app's own band and account menu, and pass these:

| The app must set | What to know |
|---|---|
| `app`, `authority`, `clientId` | The other apps' addresses come from `authority`, so staging links to staging. On localhost there are none |
| `user` | `undefined` = not known yet, `null` = signed out. Mixing them up flashes "Sign in" at someone signed in |
| `seen` | What `access.check()` gave; `access.checking` before that |
| `closed` | True only while the closed page shows. Don't work it out from `seen`: someone who has the page open keeps it when access is taken away |
| `acting` | While an admin acts as someone. `user` stays the admin |
| `title` | The app's own second bar, with the `h5-` classes |
| `onSignOut` | The app's own sign-out. Ask about unsaved work here |

What building it taught us:

- **The color names have no prefix** (`--card`, `--link`, `--fg`), and the last stylesheet wins. Look
  for your own variables with the same names before you import `colors.css`.
- **Anything that sticks below the header** uses `--h5-bar` for one bar's height. An app that
  measures its header, as Party Treasure does, can keep doing that.
- **The app menu's button is named** "Monster Lab (Alpha), switch app", and so is the `h1` around it.
  Browser tests that look for the heading by its exact name break.
- **The picture is the token's `picture`, unchanged.** Don't build a Gravatar address. While acting
  as someone, show that person's letter, never the admin's picture.
- Everything that shows an email or a face carries `data-report-hide`, so problem reports leave it out.
- Menus work out their rows when they open, so no row moves under a finger when an answer arrives.
- On a phone an action with an icon shows only the icon (`h5-long`, `h5-short`), so give it an
  `aria-label`.
- The account's own light or dark choice needs a few lines in `<head>` and a cookie from
  auth-service. The cookie doesn't exist yet (vdsu5). Nothing to do for it now.

Check it at 320, 390, 820 and 1440, light and dark, in these states: signed in, signed out, not
known yet, a picture that won't load, a long email, acting as someone.

**Party Treasure itself hasn't moved over yet** (qul02, then light colors in 45pq0). Its account
picture is in its own band (#94).

## Devon's decisions for this lane

| Date | Decision | His words, where we have them |
|---|---|---|
| 2026-11-10 | The one who sells an item gets the coins by default | "though we may want to provide a party with options" |
| 2026-11-11 | Released treasure goes straight into the pool, with no step to accept it | |
| 2026-11-11 | When two trades race for the same things, the second is refused | |
| 2026-11-13 | Coins: each party chooses between making change and exact coins. New parties make change | "some GMs will just let money be fungible. some will want a pc to be able to make exact change" |
| 2026-11-13 | Sold items are hidden behind a filter | |
| 2026-12-16 | The app works for a group that uses no other 521 app | "party treasure should be able to work with the campaign, but it should be able to stub one" |
| 2026-12-16 | Everything beyond the basics is optional | "all complexity is opt in" |
| 2026-12-16 | When a stub is linked, characters without a match stay as the party's own NPCs | |
| 2026-12 | A deleted party can be restored for 30 days, then it is erased | |
| 2026-12-22 | Headers stay in place while scrolling. Two bars, and the full width is used | "headers stay put when scrolling" |
| 2026-12-22 | The account picture comes from auth-service | "I want the icon to move to the auth service so it can be consistent everywhere" |
| 2026-12-24 | Before version 1.0, saved data may change without a migration. Say so in the PR | |
| 2027-01-01 | Day one: only the Rules Reference and Monster Lab are open. Party Treasure is closed | "Rules Reference and Monster Lab." |
| 2027-01-01 | A player in a Let's Roll game whose GM uses Party Treasure gets in | |
| 2027-01-02 | Every app follows the device's light or dark setting, with one choice on the account | "follow computer with a switch at the account level to make them all sticky as dark or light" |

His rules for every page: clicking a name opens its details; no Settings links; changes save as they
happen, with no Save buttons; create, then open; totals always visible; items read as they do in the
books.

His rules for production: nothing ships there without his yes, no unrelated work rides along, no
signed-in test there without his yes, and nothing risky in the last four hours before a game.

## Before a merge

The PM merges. Nobody merges their own PR.

```bash
# web
npm ci && npm run build
systemd-run --user --scope -q -p MemoryMax=2G -p MemorySwapMax=0 npm test
shellcheck scripts/*.sh && (cd terraform && tofu fmt -check -recursive)

# api, from service/
test -z "$(gofmt -l .)" && go vet ./...
systemd-run --user --scope -q -p MemoryMax=2G -p MemorySwapMax=0 \
  env GOFLAGS=-p=4 GOMAXPROCS=4 nice -n 19 ionice -c3 go test ./...
npx -y @redocly/cli@latest lint ../openapi.yaml   # when the contract changed
```

- The memory cap is a rule on ares: uncapped test runs have frozen the machine. Exit 137 means the
  run went over it, and is a finding.
- Use the Go version CI uses (`GO_VERSION` in `ci.yml`), or `gofmt` disagrees.
- A build for a browser check needs the `VITE_` values of the staging job in `deploy.yml`.
- Anything visible needs 521-Design's PASS at that exact commit.
- No Gemini or Cursor reviews. Reviewers are in `.reviewers/`.

## Before and after a release

Before: main passed its staging deploy, someone used the change signed in as GM and as player on
staging, and the request to Devon says what changes, what wasn't tested, and the way back.

```bash
for h in party-treasure.staging.521studios.com party-treasure.521studios.com; do
  curl -s -o /dev/null -w "$h healthz %{http_code}\n" https://$h/api/party/healthz   # 200
  curl -s -o /dev/null -w "$h me %{http_code}\n" https://$h/api/party/me             # 401
done
```

After a production release, also check signed out at three widths: right build, no page errors, Sign
in reaches the sign-in page. The script, `prod-signedout2.mjs <sha>`, is on ares only, like the
signed-in staging scripts. Ticket zca2f lists them. Note the times of your visits, because they show
up in the sign-in error counts.

## Traps

- **Let's Roll's staging stops every night at 08:00 UTC**, and then nobody can sign in anywhere on
  staging. Its database also sleeps: warm it about 20 seconds before a check
  (`/users/sign_in` answers 302 when it's up).
- **A POST or PUT needs `x-amz-content-sha256`**, the SHA-256 of the body, or CloudFront's signature
  fails with a 403 before the API runs. The bearer goes in `X-Access-Token`.
- **Test sign-ins start at Let's Roll's `/users/sign_in`.** Pressing Sign in on Party Treasure races
  its own silent sign-in.
- **A 409 on `/parties/1/characters` is normal:** that game was never a stub.
- **Staging's `test-player` is in a game that uses Party Treasure**, so loading the page lets them in.
- **Tokens last up to 15 minutes**, so closing or opening an app takes that long to reach everyone;
  the public list takes 1 to 2 minutes.
- **Invite tokens** stay in the address's fragment and in request bodies. Never put one in a path or
  a log: paths are logged.
- **A party's `gm_sub` can be out of date** once it's linked, because games change hands. Ask
  membership-service.
- **Coins and items move in one transaction** with a condition on the owner's version. Don't add a
  second way to move them.
- **Run the Vite dev server on localhost only**, never with `--host` (8g90z.7).
- **Repeated stub parties from tests** count towards a limit of 50 per person. Delete what you make.

## Known faults and stale parts

- `npm run e2e:edge` can't pass: it looks for the old Let's Roll sign-in form and a bare Sign out
  button. Nothing runs it in CI (u3apv).
- The comment at the top of `src/auth/oidc.js` still says production signs in through Let's Roll. It
  has used auth-service since December 2026 (u3apv).
- The renewal cases, the invite page and the closed page are tested in a browser by hand-run scripts
  only, not in CI.

## Work that runs by itself or is still due

| What | When | Ticket |
|---|---|---|
| The purge, an AWS schedule in party-treasure-api's Terraform | daily, about 21:34 UTC in production | none needed |
| Look at production sign-in errors since the December 31 release | once, 2027-01-02 14:03 UTC | shbtb |
| Read the purge's first production run on Go 1.27 | once, 2027-01-02 21:41 UTC | 59oe2 |
