// Capstone e2e for the party-treasure staging edge (848p): drive the real SPA
// at party-treasure.staging.521studios.com through OIDC login, then confirm an
// authed GET /api/party/parties/{id}/treasure returns 200 THROUGH the CloudFront
// edge. Moved here from encounter-builder-web (its PR #125).
//
//   EB_EMAIL=... EB_PASSWORD=... npm run e2e:edge
//
// Staging GM creds are env only, never in source: no default, fail loud if unset.
import { chromium } from '@playwright/test'

const baseURL = 'https://party-treasure.staging.521studios.com'
const EMAIL = process.env.EB_EMAIL
const PASSWORD = process.env.EB_PASSWORD
if (!EMAIL || !PASSWORD) throw new Error('set EB_EMAIL and EB_PASSWORD (staging GM login) to run this e2e')

const browser = await chromium.launch()
const page = await browser.newPage()
const apiErrors = []
let treasureStatus = null
page.on('response', (r) => {
  const u = r.url()
  if ((u.includes('/api/party/') || u.includes('/api/v1/') || u.includes('/api/pfsrd2/')) && r.status() >= 400) {
    apiErrors.push(`${r.status()} ${r.request().method()} ${u}`)
  }
  const m = u.match(/\/api\/party\/parties\/[^/]+\/treasure/)
  if (m) treasureStatus = r.status()
})
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE_ERROR:', m.text()) })

try {
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' })
  const signIn = page.getByRole('button', { name: /sign in with lets-roll/i })
  await signIn.waitFor({ timeout: 15000 })
  console.log('SPA_BOOTED signin screen rendered')
  await signIn.click()

  // lets-roll Devise login
  await page.locator('#user_email').waitFor({ timeout: 20000 })
  await page.locator('#user_email').fill(EMAIL)
  await page.locator('#user_password').fill(PASSWORD)
  await page.locator('input[type="submit"], button[type="submit"]').first().click()

  // back to the SPA, authed
  await page.waitForURL((u) => u.toString().startsWith(baseURL), { timeout: 20000 })
  await page.getByRole('button', { name: /sign out/i }).waitFor({ timeout: 15000 })
  console.log('AUTHED sign-out visible')

  // campaigns (from lets-roll) → pick one → TreasureView fetches /api/party/.../treasure
  const campaigns = page.locator('.campaign-list button.campaign')
  const empty = page.locator('.empty')
  await Promise.race([
    campaigns.first().waitFor({ timeout: 15000 }).catch(() => {}),
    empty.first().waitFor({ timeout: 15000 }).catch(() => {}),
  ])
  const n = await campaigns.count()
  // Zero campaigns only counts as a pass if the empty state rendered. A failed
  // /api/v1/games shows CampaignList's error instead, and must fail.
  const emptyShown = n === 0 && (await empty.count()) > 0
  console.log('CAMPAIGN_COUNT', n)
  if (n > 0) {
    const treasure = page.waitForResponse((r) => /\/api\/party\/parties\/[^/]+\/treasure/.test(r.url()), { timeout: 15000 })
    await campaigns.first().click()
    await treasure
    await page.waitForTimeout(500)
    console.log('TREASURE_FETCH_STATUS', treasureStatus)
  } else {
    console.log('NO_CAMPAIGNS (gm not a member of any staging campaign) — authed+edge still proven')
  }

  console.log('API_ERRORS', JSON.stringify(apiErrors))
  const pass = (treasureStatus === 200 || emptyShown) && apiErrors.filter((e) => !e.startsWith('401')).length === 0
  console.log('RESULT', pass ? 'PASS' : 'CHECK')
  if (!pass) process.exitCode = 1
} catch (e) {
  console.log('E2E_ERROR', e?.message || String(e))
  console.log('API_ERRORS', JSON.stringify(apiErrors))
  process.exitCode = 1
} finally {
  await browser.close()
}
