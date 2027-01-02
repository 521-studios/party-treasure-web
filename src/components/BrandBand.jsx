import { useState } from 'react'
import { ReportButton } from '@521studios/report-a-problem'
import '@521studios/report-a-problem/style.css'
import { callReports } from '../api/reports.js'
import Menu from './Menu.jsx'
import { adminLink, appLinks, accountLinks } from '../links.js'
import { initials } from '../treasure.js'

// The shared orange band every 521 app carries (okpe, TEAM.md "Design: common patterns"):
// the app's name, which opens the app switcher, on the left; the account menu on the
// right once signed in, with the Report a problem button between the email and the picture
// (tpp4w, 521-Design). data-report-hide keeps an email out of a report's picture. accountBase is auth-service's host, or null where there's none.
// can(name) says which apps this person can see.
export default function BrandBand({ config, accountBase, campaign, signedIn, email, picture, imp, can, onSignOut }) {
  const apps = appLinks({ letsRollURL: config.letsRollURL, ebURL: config.ebURL, labURL: config.labURL, rulesURL: config.rulesURL, campaign, can })
  const account = accountLinks({ accountBase, clientId: config.clientId, returnTo: window.location.href })
  return (
    <header className="brand-band">
      <Menu
        heading="h1"
        className="apps"
        trigger={
          <>
            Party Treasure&nbsp;<span className="release-tag">(Alpha)</span>
          </>
        }
      >
        <AppRows apps={apps} accountHref={account[0]?.href} adminHref={adminLink({ accountBase, imp, can })} />
      </Menu>
      {signedIn ? (
        <div className="band-right">
          {email ? <span className="email" data-report-hide>{email}</span> : null}
          {config.reports ? (
            <ReportButton
              app="party-treasure"
              version={config.build}
              call={callReports}
              context={{ game_id: campaign?.id }}
              adminHref={config.ebURL && `${config.ebURL}/?view=reports`}
            />
          ) : null}
          <Menu
            className="account"
            align="right"
            label={`Account menu${email ? ` (${email})` : ''}`}
            trigger={<AccountAvatar picture={imp ? null : picture} email={imp ? imp.email : email} />}
          >
            {email ? (
              <p className="menu-head" data-report-hide>
                {email}
                {imp ? <span className="note">viewing as {imp.email || `user ${imp.sub}`}</span> : null}
              </p>
            ) : null}
            <ul>
              {account.map((a) => (
                <li key={a.name}>
                  <a href={a.href}>{a.name}</a>
                </li>
              ))}
              <li className={account.length ? 'divided' : undefined}>
                <button type="button" onClick={onSignOut}>
                  <span>
                    Sign out
                    {config.sso ? <span className="note">of every 521 app in this browser</span> : null}
                  </span>
                </button>
              </li>
            </ul>
          </Menu>
        </div>
      ) : null}
    </header>
  )
}

// Mounted while the menu is open, and keeps the rows it opened with: none moves under the pointer.
export function AppRows(props) {
  const [{ apps, accountHref, adminHref }] = useState(props)
  return (
    <ul>
      {apps.map((a) => (
        <li key={a.name}>
          <a href={a.href} aria-current={a.current ? 'page' : undefined}>
            <span className="check" aria-hidden="true">{a.current ? '✓' : ''}</span>
            <span>
              {a.name}
              {a.tag ? <span className="release-tag">&nbsp;{a.tag}</span> : null}
              {a.note ? <span className="note">{a.note}</span> : null}
            </span>
          </a>
        </li>
      ))}
      {accountHref ? (
        <li className={apps.length ? 'divided' : undefined}>
          <a href={accountHref}>
            <span className="check" aria-hidden="true" />
            <span>Your account</span>
          </a>
        </li>
      ) : null}
      {adminHref ? (
        <li>
          <a href={adminHref}>
            <span className="check" aria-hidden="true" />
            <span>Admin</span>
          </a>
        </li>
      ) : null}
    </ul>
  )
}

// The picture auth-service sends (an upload or a Gravatar), or a letter when there's none or it won't load.
function AccountAvatar({ picture, email }) {
  const [failed, setFailed] = useState(null)
  return (
    <span className="avatar account-avatar" aria-hidden="true">
      {picture && picture !== failed ? <img src={picture} alt="" data-report-hide onError={() => setFailed(picture)} /> : initials(email || '?')[0]}
    </span>
  )
}
