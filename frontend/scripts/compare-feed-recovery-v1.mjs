import { createServer } from 'vite'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

const pinned = 'b33e9b70085685e3820b3310547abfd5c98d133a'
const sourceFile = 'frontend/src/visualV1/FeedV1.tsx'
const baseline = execFileSync('git', ['show', `${pinned}:${sourceFile}`], { encoding: 'utf8' })
const output = path.resolve(process.env.FEED_RECOVERY_OUTPUT ?? 'visual-v1-qa/feed-recovery')
await fs.mkdir(output, { recursive: true })
const control = baseline.replace(
  '<p>Попробуйте изменить фильтры или поиск.</p></section>',
  '<p>Попробуйте изменить запрос или фильтры.</p>{onFiltersClick ? <Button variant="secondary" onClick={onFiltersClick}>Изменить фильтры</Button> : null}</section>',
)
assert.notEqual(control, baseline, 'Comparison control must apply to the historical file')
const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH
const variants = [
  { id: 'original', source: baseline },
  { id: 'a-generic', source: control },
  { id: 'b-guided', source: null },
]
const report = { pinned, viewport: '390×844, plus compact 320×600 and 200% zoom checks', fixtureOnly: true, cases: [] }
const user = { id:90001, username:'visual_qa', display_name:'Тестовый участник', balance:0, balance_nano:0, reserved:0, reserved_nano:0, in_positions:0, in_positions_nano:0, is_admin:false }
const market = { id:1, question:'Team Liquid — Team Spirit', category:'esports', outcomes:['Team Liquid','Team Spirit'], description:'Тестовые данные', creator_id:90002, creator:{id:90002,display_name:'Тестовый автор'}, status:'open', visibility:'public', accepting_bets:true, mechanism:'p2p', close_at:'2026-11-03T23:00:00Z' }
const query = 'команда вне списка'
async function testVariant(variant) {
  const server = await createServer({
    logLevel: 'error',
    plugins: variant.source ? [{ name:'betton-feed-recovery-control', enforce:'pre',
      transform(_code, id) { if (id.endsWith('/' + sourceFile)) return variant.source } }] : [],
    server: { host:'127.0.0.1', port:6195, strictPort:true },
  })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ headless:true, ...(executablePath ? { executablePath, args:['--no-sandbox','--disable-dev-shm-usage'] } : {}) })
    const context = await browser.newContext({ viewport:{width:390,height:844}, deviceScaleFactor:1, locale:'ru-RU', timezoneId:'UTC', colorScheme:'light', hasTouch:true })
    let scenario = 'search'
    let feedFailures = 0
    const requests = []
    const blocked = []
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), p = url.pathname
      if (url.hostname === 'telegram.org' && req.resourceType() === 'script') return route.fulfill({ contentType:'text/javascript',body:'' })
      if (url.hostname !== '127.0.0.1' || url.port !== '6195') { blocked.push('External: '+url.hostname); return route.abort() }
      if (/^\/(v2\/|src\/|node_modules\/|@)/.test(p)) return route.continue()
      if (req.method() !== 'GET' && !['/auth/telegram','/guarantors/me/heartbeat'].includes(p)) { blocked.push(req.method()+' '+p); return route.abort() }
      requests.push(p+url.search)
      let data
      if (p === '/auth/telegram' || p === '/users/90001/account') data = user
      else if (p === '/markets') {
        if (scenario === 'error' && feedFailures++ < 4) return route.fulfill({ status:503,json:{detail:'QA fixture offline'} })
        const filtered = url.searchParams.get('category') === 'sport'
        data = (scenario === 'bare' || filtered || url.searchParams.get('q')) ? [] : [market]
      } else if (p === '/feed/stats') data = { active_offers_nano:'0', scope:'public' }
      else if (['/creators/top','/notifications','/guarantor-cases'].includes(p)) data = []
      else if (p === '/health') data = { status:'ok' }
      else if (p === '/guarantors/me') data = null
      else if (p === '/guarantors/me/heartbeat') data = {ok:true}
      else if (p.startsWith('/chat/')) data = {count:0,unread:0,unread_replies:0}
      else if (p === '/favicon.ico') return route.fulfill({status:204})
      else { blocked.push('Unhandled: '+p); return route.fulfill({status:404,json:{detail:'QA fixture not defined'}}) }
      return route.fulfill({json:data,headers:{'x-total-count':String(Array.isArray(data)?data.length:1)}})
    })
    await context.addInitScript(() => {
      localStorage.setItem('betton.theme','light')
      localStorage.setItem('betton.locale','ru')
      localStorage.setItem('betton.onboarding.v1','done')
      window.Telegram = { WebApp:{ initData:'QA_SYNTHETIC_NOT_AUTH',initDataUnsafe:{user:{id:90001,first_name:'Тестовый участник'}}, viewportStableHeight:innerHeight,isFullscreen:false,ready(){},expand(){},disableVerticalSwipes(){},isVersionAtLeast(){return false},onEvent(){},offEvent(){},setHeaderColor(){},setBackgroundColor(){},colorScheme:'light',themeParams:{}} }
    })
    const page = await context.newPage()
    page.setDefaultTimeout(13_000)
    const pageErrors=[]
    page.on('pageerror', e => pageErrors.push(e.message))
    await page.clock.setFixedTime(new Date('2026-11-02T10:00:00Z'))
    const ready = () => page.getByRole('button',{name:market.question,exact:true}).waitFor()
    const open = async () => {
      await page.goto('http://127.0.0.1:6195/v2/')
      await page.evaluate(() => document.fonts.ready)
    }
    const search = async () => {
      await page.getByRole('button',{name:'Поиск событий',exact:true}).click()
      await page.getByRole('searchbox',{name:'Поиск событий'}).fill(query)
      await page.getByRole('heading',{name:variant.id==='b-guided'?'По запросу ничего не нашлось':'События не найдены',exact:true}).waitFor()
    }
    const snap = async name => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const metrics = await page.evaluate(() => ({
        scrollOverflow:document.documentElement.scrollWidth>innerWidth+1,
        brokenImages:[...document.images].filter(i=>!i.complete||!i.naturalWidth).map(i=>i.src),
        section:document.querySelector('[data-feed-empty]')?.getBoundingClientRect().toJSON(),
      }))
      assert.equal(metrics.scrollOverflow,false)
      assert.deepEqual(metrics.brokenImages,[])
      await page.screenshot({path:path.join(output,`${variant.id}-${name}.png`),animations:'disabled',caret:'hide'})
      return metrics
    }

    await open(); await ready(); await search()
    await snap('search-390x844')
    let emptyCardActionClearsQuery = false
    if(variant.id==='b-guided') {
      assert.equal(await page.getByRole('status').filter({hasText:'По запросу ничего не нашлось'}).count(),1)
      const action=page.getByRole('button',{name:'Сбросить запрос',exact:true})
      const bounds=await action.boundingBox()
      assert.ok(bounds && bounds.height>=44)
      const contrast=await action.evaluate(el=>{
        const luminance=color=>color.match(/\d+/g).slice(0,3).map(Number).map(channel=>{
          channel/=255
          return channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4
        }).reduce((sum,channel,i)=>sum+channel*[.2126,.7152,.0722][i],0)
        const style=getComputedStyle(el), fg=luminance(style.color), bg=luminance(style.backgroundColor)
        return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)
      })
      assert.ok(contrast>=4.5,`Recovery action contrast must be at least 4.5:1; got ${contrast}`)
      await action.focus()
      await page.keyboard.press('Enter')
      await ready()
      assert.equal(await page.getByRole('searchbox',{name:'Поиск событий'}).inputValue(),'')
      assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('type')),'search')
      emptyCardActionClearsQuery = true
    } else if(variant.id==='a-generic') {
      await page.getByRole('button',{name:'Изменить фильтры',exact:true}).click()
      await page.getByRole('dialog',{name:'Фильтры',exact:true}).waitFor()
      assert.equal(await page.getByRole('searchbox',{name:'Поиск событий'}).inputValue(),query)
    }

    scenario='filters'
    await open(); await ready()
    await page.getByRole('button',{name:'Спорт',exact:true}).click()
    await page.getByRole('heading',{name:variant.id==='b-guided'?'Нет событий с такими фильтрами':'События не найдены',exact:true}).waitFor()
    await snap('filters-390x844')
    let emptyCardActionResetsFilters = false
    if(variant.id==='b-guided') {
      await page.getByRole('button',{name:'Сбросить фильтры',exact:true}).click()
      await ready()
      assert.equal(await page.getByRole('button',{name:'Все',exact:true}).getAttribute('aria-current'),'page')
      emptyCardActionResetsFilters=true

      scenario='search'
      await page.setViewportSize({width:320,height:600})
      await open(); await ready(); await search(); await snap('search-320x600')
      await page.evaluate(() => { document.documentElement.style.zoom='2' })
      const zoomedAction=page.getByRole('button',{name:'Сбросить запрос',exact:true})
      await zoomedAction.scrollIntoViewIfNeeded()
      assert.equal(await zoomedAction.evaluate(el=>{
        const text=document.createRange(), bounds=el.getBoundingClientRect()
        text.selectNodeContents(el)
        return [...text.getClientRects()].every(r=>r.left>=bounds.left-1&&r.right<=bounds.right+1&&r.right<=innerWidth+1)
      }),true,'New recovery-action text remains within its button and viewport')
      await snap('search-320x600-zoom200')
      await page.getByRole('button',{name:'Сбросить запрос',exact:true}).click()
      await ready()
      await page.setViewportSize({width:390,height:844})

      scenario='bare'
      await open()
      await page.getByRole('heading',{name:'Открытых событий пока нет',exact:true}).waitFor()
      assert.equal(await page.locator('[data-feed-empty] button').count(),0)
      await snap('bare-390x844')

      scenario='favorites'
      await open(); await ready()
      await page.getByRole('button',{name:'Меню',exact:true}).click()
      await page.getByRole('button',{name:'Избранное',exact:true}).click()
      await page.getByRole('heading',{name:'Избранное пока пусто',exact:true}).waitFor()
      await snap('favorites-390x844')
      await page.getByRole('button',{name:'Вернуться к ленте',exact:true}).click()
      await ready()

      scenario='error'
      await open()
      await page.getByRole('alert').getByRole('heading',{name:'Не удалось загрузить события'}).waitFor()
      scenario='search'
      await page.getByRole('button',{name:'Повторить',exact:true}).click()
      await ready()
    }
    assert.deepEqual(pageErrors,[])
    assert.deepEqual(blocked,[])
    report.cases.push({ variant:variant.id,emptyCardActionClearsQuery,emptyCardActionResetsFilters,requests:requests.length })
    await context.close()
  } finally { await browser?.close(); await server.close() }
}
for(const variant of variants) await testVariant(variant)
await fs.writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2))
console.log(JSON.stringify({output,...report}))
