// Submits changed/new URLs to IndexNow (pings Bing, which shares with other
// participating engines) so pages don't sit waiting for a crawl. Run manually
// after a push, pass slugs changed since the last submission, or --all to
// resubmit the whole sitemap. Key file lives at public/<key>.txt, same key
// used in the API call, per the IndexNow spec.
//
// Key rotated 18 December 2026. The first key (5712845d...) was published in
// the same commit as this script, so a submission sent before that deploy
// finished let Bing fetch a missing key file. Bing then cached the key as
// unauthorized and answered every later ping with 403
// "UserForbiddedToAccessSite", even once the file served correctly. A new key
// starts clean, and the check below refuses to submit until the live key file
// answers with the key, so a fresh key can't be burned the same way.
import { readFileSync } from 'node:fs'

const SITE = 'https://savvyhomie.com'
const HOST = new URL(SITE).host
const KEY = '2edbd2be70e4119a4e86cc9d2c9e8b94'
const KEY_LOCATION = `${SITE}/${KEY}.txt`

function urlsFromSitemap() {
  const xml = readFileSync('dist/client/sitemap.xml', 'utf8')
  return [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])
}

function urlsFromArgs(args) {
  return args.map((slug) => {
    if (slug.startsWith('http')) return slug
    if (slug === '/' || slug === '') return `${SITE}/`
    return `${SITE}/blog/${slug.replace(/^\/+|\/+$/g, '')}/`
  })
}

// The live key file must answer 200 with exactly the key, with no redirect,
// before anything is sent: Bing remembers a failed key check.
async function checkKeyFile() {
  const res = await fetch(KEY_LOCATION, { redirect: 'manual' })
  const body = res.status === 200 ? (await res.text()).trim() : ''
  if (body !== KEY) {
    console.error(`Key file not live yet: ${KEY_LOCATION} answered ${res.status}${body ? ' with the wrong content' : ''}.`)
    console.error('Deploy first (public/<key>.txt), then run this again. Nothing was submitted.')
    process.exit(1)
  }
}

const args = process.argv.slice(2)
const urlList = args[0] === '--all' ? urlsFromSitemap() : urlsFromArgs(args)

if (!urlList.length) {
  console.error('Usage: node scripts/submit-indexnow.mjs <slug> [<slug> ...]  OR  --all')
  process.exit(1)
}

const foreign = urlList.filter((u) => new URL(u).host !== HOST)
if (foreign.length) {
  console.error(`These URLs aren't on ${HOST}, and IndexNow would reject the batch:`, foreign)
  process.exit(1)
}

await checkKeyFile()

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({
    host: HOST,
    key: KEY,
    keyLocation: KEY_LOCATION,
    urlList,
  }),
})

console.log(`submitted ${urlList.length} url(s), status ${res.status}`)
if (res.status >= 300) console.log(await res.text())
urlList.forEach((u) => console.log(' -', u))
