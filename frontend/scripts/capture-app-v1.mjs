import {createServer} from 'vite'
import {chromium,expect} from '@playwright/test'
import fs from 'node:fs/promises'
import path from 'node:path'
import {execFileSync} from 'node:child_process'

const arg=name=>process.argv[process.argv.indexOf(name)+1]
const root=path.resolve(process.argv.includes('--root')?arg('--root'): '..')
const output=path.resolve(process.argv.includes('--output')?arg('--output'):'app-v1-qa')
const baseline=process.argv.includes('--baseline')
const favoritesOnly=process.argv.includes('--favorites-only')
await fs.mkdir(output,{recursive:true})
const server=await createServer({root:path.join(root,'frontend'),configFile:path.join(root,'frontend/vite.config.ts'),server:{host:'127.0.0.1',port:6189,strictPort:true},logLevel:'error'})
await server.listen()
const browser=await chromium.launch({headless:true,...(process.env.BETTON_QA_CHROMIUM?{executablePath:process.env.BETTON_QA_CHROMIUM}:{})})
const report={source:execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),actualApp:true,bridge:'synthetic Telegram host',data:'read-only deterministic API fixtures, no backend',baseline,screens:[],errors:[],requests:[]}
let latestPage
const fixtures=[
 ['Team Liquid — Team Spirit','esports','Team Liquid','Team Spirit',1.74,2.10,12435,28,48620],
 ['Реал Мадрид — Бавария','sport','Реал Мадрид','Бавария',1.95,1.87,9842,36,31266],
 ['NAVI — G2 Esports','esports','NAVI','G2 Esports',2.05,1.68,7618,22,26145],
 ['Новак Джокович — Карлос Алькарас','sport','Новак Джокович','Карлос Алькарас',2.30,1.62,6421,18,19840],
 ['Какой исход наступит в тестовом событии с длинным названием?','unique','Первый длинный исход','Второй длинный исход',1.85,2.05,500,12,2100],
].map(([question,category,a,b,oa,ob,off,count,volume],i)=>({id:i+1,question,category,outcomes:[a,b],description:'Тестовые данные визуального QA',creator_id:90002,creator:{id:90002,display_name:'Тестовый автор'},status:'open',visibility:'public',accepting_bets:true,mechanism:'p2p',close_at:'2026-11-03T23:00:00Z',best_offers:[{odds:oa,available:100},{odds:ob,available:100}],activity:{volume,active_offers_nano:String(off*1e9),offers_count:count,unique_participants:12}}))
const privateMarket={...fixtures[0],id:6,category:'crypto',question:'Частное пари · BTC выше $100 000?',outcomes:['Да','Нет'],visibility:'unlisted',creator_id:90001}
fixtures.push(privateMarket)
const directory=[{user_id:90003,name:'Анна · тестовый гарант',bio:'Проверяю результат по заранее согласованным источникам. Спорные случаи обсуждаем до принятия условий.',topics:'Криптовалюты · Спорт',status:'approved',available:true,completed:24,disputes:0,rating:4.8,review_count:20,rating_distribution:{},reviews:[]},{user_id:90004,name:'Иван · тестовый гарант',bio:'Работаю с официальными протоколами и публичными источниками.',topics:'Спорт',status:'approved',available:true,completed:12,disputes:0,rating:4.9,review_count:10,rating_distribution:{},reviews:[]}]
const privateCase={protocol_version:3,market_id:6,question:privateMarket.question,state:'review',revision:3,creator_id:90001,guarantor_id:90003,guarantor_name:directory[0].name,creator_confirmed:0,criteria:'Цена закрытия BTC/USD выше 100 000.',source:'Официальный источник, согласованный сторонами.',description:'',outcomes:['Да','Нет'],close_at:'2026-11-03T10:00:00Z',ends_at:'2026-11-03T11:00:00Z',result_due_at:'2026-11-04T11:00:00Z',deadline:'2026-11-02T10:05:00Z',extension_by:null,proposed_outcome:null,decision_reason:null,consent:false,participant:true,messages:[{id:1,user_id:90001,kind:'terms',revision:3,created_at:'2026-11-02T09:00:00Z',text:JSON.stringify({question:'Частное пари · BTC выше $100 000?',criteria:['Цена выше порога','Цена не выше порога'],close_at:'2026-11-03T10:00:00Z'})}],reward:{mode:'percent',fixed_ton:'0',percent:'5',accepted_by:[],proposed_by:90003},reward_payments_supported:true}
const privateTerms={...privateCase,event_type:'guarantor',rules:privateCase.criteria,resolution_method:privateCase.source,criteria:['Цена выше 100 000','Цена не выше 100 000'],timing_version:'start-v1',moderator_edited:false}
const user={id:90001,username:'visual_qa',display_name:'Тестовый участник',telegram_username:'visual_qa',balance:125.4,balance_nano:125400000000,reserved:0,reserved_nano:0,in_positions:0,in_positions_nano:0,is_admin:false}
async function setup(width,height,mode='unsupported',dpr=1,privateState='review'){
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr,colorScheme:'light',locale:'ru-RU',timezoneId:'UTC',hasTouch:true})
 await context.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname
  if(url.hostname==='telegram.org')return route.fulfill({body:'',contentType:'text/javascript'})
  if(url.hostname!=='127.0.0.1'){report.errors.push('External request blocked: '+url.hostname);return route.abort()}
  if(p.startsWith('/tests/')||p.startsWith('/v2/')||p.startsWith('/@')||p.startsWith('/node_modules/')||p.startsWith('/src/'))return route.continue()
  report.requests.push({method:req.method(),path:p})
  let data
  if(p==='/auth/telegram')data=user
  else if(p==='/health')data={status:'ok'}
  else if(p==='/markets')data=fixtures
  else if(/^\/markets\/\d+$/.test(p))data=fixtures.find(m=>m.id===Number(p.split('/')[2]))
  else if(/^\/markets\/\d+\/trades$/.test(p))data=[]
  else if(/^\/markets\/\d+\/chat$/.test(p))data={items:[],has_more:false,next_before_id:null}
  else if(/^\/ux-v3\/events\/\d+\/terms$/.test(p))data=p.includes('/6/')?privateTerms:null
  else if(p==='/markets/6/guarantor')data=privateState==='review'?privateCase:{...privateCase,state:privateState,creator_confirmed:3,consent:true,reward:{...privateCase.reward,accepted_by:[90001,90003]}}
  else if(p==='/guarantors')data=directory
  else if(p==='/creators/90001')data={creator:{id:90001,display_name:'Тестовый создатель'}}
  else if(/^\/markets\/\d+\/orders\/quote$/.test(p)){const body=req.postDataJSON(),amount=Number(body.money),odds=body.outcome===1?2.1:1.74,matched=body.kind==='limit'&&Number(body.odds)>odds?0:amount;data={limit_odds:body.odds,kind:body.kind,requested:{matched,remaining:amount-matched,payout:matched*odds,average_odds:matched?odds:null,worst_odds:matched?odds:null,fills:matched?[{odds,matched}]:[]},available:{matched:100,worst_odds:odds,payout:100*odds}}}
  else if(p==='/feed/stats')data={active_offers_nano:'36816000000000',scope:'public'}
  else if(p==='/users/90001/account')data=user
  else if(/^\/markets\/\d+\/chat\/read$/.test(p))data={last_read_message_id:0}
  else if(p==='/guarantors/me')data=null
  else if(p==='/guarantors/me/heartbeat')data={ok:true}
  else if(p==='/notifications'||p==='/creators/top'||p==='/guarantors'||p==='/guarantor-cases')data=[]
  else if(p.startsWith('/chat/'))data={count:0,unread:0,unread_replies:0}
  else if(/^\/markets\/\d+\/orderbook$/.test(p))data={sides:[[{odds:1.74,available:100}],[{odds:2.1,available:100}]],available_to_me:[[{odds:1.74,available:100}],[{odds:2.1,available:100}]],queued:[100,100]}
  else if(p==='/favicon.ico')return route.fulfill({status:204})
  else {report.errors.push('Unhandled fixture request: '+req.method()+' '+p);return route.fulfill({status:404,json:{detail:'QA fixture not defined'}})}
  if(req.method()!=='GET'&&!['/auth/telegram','/guarantors/me/heartbeat'].includes(p)&&!/^\/markets\/\d+\/orders\/quote$/.test(p)&&!/^\/markets\/\d+\/chat\/read$/.test(p)){report.errors.push('Unexpected write prevented: '+p);return route.abort()}
  return route.fulfill({json:data,headers:{'x-total-count':String(Array.isArray(data)?data.length:1)}})
 })
 await context.addInitScript(({height,mode})=>{
  localStorage.setItem('betton.theme','light');localStorage.setItem('betton.locale','ru')
  const listeners=new Map(),back=new Set()
  const emit=name=>{for(const f of listeners.get(name)||[])f()}
  const host={initData:'QA_SYNTHETIC_NOT_AUTH',initDataUnsafe:{user:{id:90001,first_name:'Тестовый участник'}},viewportStableHeight:height,isFullscreen:false,safeAreaInset:{top:0,bottom:0,left:0,right:0},contentSafeAreaInset:{top:0,bottom:0,left:0,right:0},isVersionAtLeast:()=>mode!=='unsupported',ready(){},expand(){},disableVerticalSwipes(){},colorScheme:'light',themeParams:{},setHeaderColor(){},setBackgroundColor(){},onEvent:(n,f)=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(f)},offEvent:(n,f)=>listeners.get(n)?.delete(f),BackButton:{show(){},hide(){},onClick:f=>back.add(f),offClick:f=>back.delete(f)},requestFullscreen(){window.__APP_QA__.fullscreenRequests++;if(mode==='success'){host.isFullscreen=true;host.safeAreaInset={top:24,bottom:20,left:0,right:0};host.contentSafeAreaInset={top:46,bottom:0,left:0,right:0};emit('fullscreenChanged')}else emit('fullscreenFailed')}}
  window.Telegram={WebApp:host}
  window.__APP_QA__={host,emit,back:()=>{for(const f of [...back])f()},fullscreenRequests:0}
 },{height,mode})
 const page=await context.newPage()
 page.setDefaultTimeout(15000)
 latestPage=page
 page.on('pageerror',e=>report.errors.push(e.message))
 await page.clock.setFixedTime(new Date('2026-11-02T10:00:00Z'))
 return {page,context}
}
async function ready(page){await page.locator('img').evaluateAll(async images=>{await Promise.all(images.map(img=>img.decode().catch(()=>{})))});await page.evaluate(()=>document.fonts.ready);await page.locator('[data-source-art],[data-icon-art]').evaluateAll(async elements=>{const urls=[...new Set(elements.map(el=>getComputedStyle(el).backgroundImage.slice(4,-1).replace(/^[\"']|[\"']$/g,'')))];await Promise.all(urls.map(src=>{const image=new Image();image.src=src;return image.decode()}))});await page.locator('[data-visual="v1"]').waitFor();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))}
async function capture(page,name,kind){
 await ready(page)
 const audit=await page.evaluate(()=>{
  const root=document.querySelector('[data-visual="v1"]'),surface=root?.firstElementChild,feed=document.querySelector('[data-figma-frame="819:45192"]'),event=document.querySelector('[data-figma-frame="908:19752"]')
  const bounds=e=>{if(e&&getComputedStyle(e).display==='none')return null;const b=e?.getBoundingClientRect();return b?{x:b.x,y:b.y,width:b.width,height:b.height,bottom:b.bottom}:null}
  const main=(feed??event)?.querySelector('main'),nav=feed?.querySelector('nav[aria-label="Основная навигация"]')??event?.querySelector('section[aria-label="Быстрая ставка"],section[aria-label="Свой коэффициент"]'),cards=[...feed?.querySelectorAll('article')||[]]
  const rawArea=main?.getBoundingClientRect(),navArea=nav?.getBoundingClientRect()
  const area=rawArea?{top:rawArea.top,bottom:navArea?Math.min(rawArea.bottom,navArea.top):rawArea.bottom}:null
  const cardBounds=cards.map(bounds)
  const navLabelOverflow=feed&&nav?[...nav.querySelectorAll('button')].flatMap(button=>{
   const label=button.lastElementChild,b=label?.getBoundingClientRect(),n=nav.getBoundingClientRect(),t=button.getBoundingClientRect()
   return b&&(b.bottom>n.bottom+1||b.y<n.y-1||b.width>t.width+1)?[label.textContent]:[]
  }):[]
  const eventBlocks=event&&main?[...main.children].filter(el=>getComputedStyle(el).display!=='none').map(bounds).filter(b=>b.height>0):[]
  const eventOverlap=eventBlocks.some((b,i)=>i>0&&eventBlocks[i-1].bottom>b.y+1)
  const equivalent=area?cardBounds.reduce((sum,b)=>sum+Math.max(0,Math.min(area.bottom,b.bottom)-Math.max(area.top,b.y))/b.height,0):null
  return {eventOverlap,overflow:document.documentElement.scrollWidth>innerWidth+1,broken:[...document.images].filter(i=>!i.complete||!i.naturalWidth).map(i=>i.getAttribute('src')),root:bounds(root),surface:bounds(surface),header:bounds((feed??event)?.querySelector('header')),scroll:bounds(main),nav:bounds(nav),navLabelOverflow,cardBounds,visibleCardEquivalent:feed?equivalent:null,fullCards:feed&&area?cardBounds.filter(b=>b.y>=area.top-1&&b.bottom<=area.bottom+1).length:null,footer:bounds(document.querySelector('[data-figma-frame] footer')),fullscreen:document.documentElement.getAttribute('data-betton-fullscreen'),compact:document.documentElement.getAttribute('data-betton-compact')}
 })
 await page.screenshot({path:path.join(output,name+'.png')})
 report.screens.push({name,kind,viewport:page.viewportSize(),...audit})
 if(audit.eventOverlap)report.errors.push(name+': event blocks overlap vertically')
 if(audit.overflow)report.errors.push(name+': horizontal page overflow')
 if(audit.broken.length)report.errors.push(name+': broken images')
 if(audit.footer&&audit.surface&&audit.footer.bottom>audit.surface.bottom+1)report.errors.push(name+': footer outside safe surface')
 if(kind!=='navigation-proposal'&&audit.nav&&audit.surface&&audit.nav.bottom>audit.surface.bottom+1)report.errors.push(name+': navigation outside safe surface')
 if(kind!=='navigation-proposal'&&audit.nav&&audit.scroll&&audit.scroll.bottom>audit.nav.y+1)report.errors.push(name+': scroll overlaps navigation')
 if(audit.navLabelOverflow.length)report.errors.push(name+': navigation label clipped: '+audit.navLabelOverflow.join(', '))
}
async function verifyFavorites(){
 const {page,context}=await setup(390,844)
 const market='Team Liquid — Team Spirit', legacyFeed='Реал Мадрид — Бавария', legacyDetail='NAVI — G2 Esports'
 const named=(name)=>page.getByRole('button',{name,exact:true})
 const card=(name)=>page.getByRole('article').filter({has:named(name)})
 const favorites=async()=>{await named('Меню').click();await page.getByRole('dialog',{name:'Меню BetTON'}).getByRole('button',{name:'Избранное',exact:true}).click()}
 await context.addInitScript(()=>{
  if(sessionStorage.getItem('favorites.qa.seeded'))return
  sessionStorage.setItem('favorites.qa.seeded','1')
  localStorage.setItem('betton.favorites.v1','["2"]')
  localStorage.setItem('betton.saved-events.v1','["3"]')
 })
 try{
  await page.goto('http://127.0.0.1:6189/v2/')
  await named('Пропустить').click()
  await named(market).click()
  await named('Сохранить на этом устройстве').click()
  await expect(named('Убрать из сохранённых на этом устройстве')).toHaveAttribute('aria-pressed','true')
  await named('Назад').click()
  await favorites()
  for(const name of [market,legacyFeed,legacyDetail])await expect(named(name)).toBeVisible()
  await card(market).getByRole('button',{name:'Удалить из избранного'}).click()
  await expect(named(market)).toHaveCount(0)
  await card(legacyDetail).getByRole('button',{name:'Удалить из избранного'}).click()
  await expect(named(legacyDetail)).toHaveCount(0)
  await named('Показать все').click()
  await named(market).click()
  await expect(named('Сохранить на этом устройстве')).toHaveAttribute('aria-pressed','false')
  await named('Назад').click()
  await card(market).getByRole('button',{name:'В избранное'}).click()
  await named(market).click()
  await expect(named('Убрать из сохранённых на этом устройстве')).toHaveAttribute('aria-pressed','true')
  await page.reload()
  await favorites()
  await expect(named(market)).toBeVisible()
  await expect(named(legacyFeed)).toBeVisible()
  await expect(named(legacyDetail)).toHaveCount(0)
  report.favorites={passed:true,route:'/v2/',persistence:true,migration:true}
 }finally{await context.close()}
}
try{
 if(!baseline)await verifyFavorites()
 if(!favoritesOnly){
 for(const width of [320,360,390,430])for(const height of [550,600,700,844]){
  const {page,context}=await setup(width,height)
  await page.goto('http://127.0.0.1:6189/v2/')
  for(let step=0;step<4;step++){
   await page.getByRole('heading',{level:1}).waitFor()
   await capture(page,`onboarding-${step+1}-${width}x${height}`,'onboarding')
   if(step===2){
    if(height<=600){await page.locator('[data-onboarding-illustration]').evaluate(el=>{const main=el.closest('main');main.scrollTop=main.scrollHeight});await capture(page,`onboarding-3-scrolled-${width}x${height}`,'onboarding-scroll');await page.locator('[data-onboarding-illustration]').evaluate(el=>el.closest('main').scrollTop=0)}
    for(const [index,kind] of ['public','private','guarantor'].entries()){
     await page.getByRole('button',{name:/Подробнее/}).nth(index).click()
     await capture(page,`detail-${kind}-${width}x${height}`,'detail')
     if(height<=600){await page.locator('[data-figma-frame] main').evaluate(el=>el.scrollTop=el.scrollHeight);await capture(page,`detail-${kind}-scrolled-${width}x${height}`,'detail-scroll')}
     await page.getByRole('button',{name:'Понятно',exact:true}).click()
     if(!baseline)await page.waitForFunction(kind=>document.activeElement?.getAttribute('data-event-type')===kind,kind)
    }
   }
   await page.getByRole('button',{name:step===3?'Начать':'Далее',exact:false}).click()
  }
  await page.getByText('Team Liquid — Team Spirit',{exact:true}).first().waitFor()
  await capture(page,`feed-${width}x${height}`,'feed')
  await page.getByRole('button',{name:'Меню',exact:true}).click()
  await capture(page,`drawer-${width}x${height}`,'drawer')
  await page.evaluate(()=>window.__APP_QA__.back())
  await page.getByRole('dialog',{name:'Меню BetTON'}).waitFor({state:'hidden'})
  if(width===390&&height===600){
   await page.getByRole('button',{name:'Меню',exact:true}).click()
   const drawer=page.getByRole('dialog',{name:'Меню BetTON'})
   await drawer.evaluate(el=>el.scrollTop=el.scrollHeight)
   await capture(page,'drawer-scrolled-390x600','drawer-scroll')
   await drawer.evaluate(el=>el.scrollTop=0)
   await drawer.dispatchEvent('pointerdown',{pointerType:'touch',isPrimary:true,pointerId:1,clientX:230,clientY:200})
   await drawer.dispatchEvent('pointermove',{pointerType:'touch',isPrimary:true,pointerId:1,clientX:150,clientY:220})
   await drawer.dispatchEvent('pointerup',{pointerType:'touch',isPrimary:true,pointerId:1,clientX:80,clientY:205})
   await drawer.waitFor({state:'hidden'})
   await page.locator('[data-figma-frame="819:45192"] main').evaluate(el=>el.scrollTop=el.scrollHeight)
   await capture(page,'feed-scrolled-390x600','feed-scroll')
   await page.getByRole('button',{name:'Меню',exact:true}).click()
   await page.getByRole('dialog',{name:'Меню BetTON'}).getByRole('button',{name:'Поиск событий',exact:false}).click()
   await page.getByRole('searchbox').fill('Тест')
   await page.evaluate(()=>{Object.defineProperty(window.visualViewport,'height',{configurable:true,get:()=>350});window.visualViewport.dispatchEvent(new Event('resize'))})
   await capture(page,'keyboard-model-390x600','keyboard-model')
   if(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--betton-viewport-height'))!=='350px')report.errors.push('Keyboard model did not reduce App height')
  }
  await context.close()
 }
 for(const width of [320,390])for(const height of [600,844]){
  const {page,context}=await setup(width,height)
  await page.goto('http://127.0.0.1:6189/v2/')
  await page.getByRole('button',{name:'Пропустить',exact:true}).click()
  await page.getByRole('button',{name:'Team Liquid — Team Spirit',exact:true}).click()
  await page.getByRole('heading',{name:'Событие',exact:true}).waitFor()
  await page.getByText('Исполненных сделок за этот период нет',{exact:true}).waitFor()
  for(const [pane,label] of [['chart','График'],['book','Предложения'],['info','Информация'],['discussion','Обсуждение']]){
   await page.getByRole('button',{name:label,exact:true}).click()
   if(pane==='discussion')await page.getByText(/^Сообщений пока нет\./).waitFor()
   await capture(page,`event-${pane}-${width}x${height}`,'event')
   await page.locator('[data-figma-frame="908:19752"] main').evaluate(el=>el.scrollTop=el.scrollHeight)
   await capture(page,`event-${pane}-scrolled-${width}x${height}`,'event-scroll')
  }
  await page.getByRole('button',{name:'Назад',exact:true}).click()
  await page.getByRole('button',{name:'Team Liquid — Team Spirit',exact:true}).waitFor()
  await context.close()
 }
 for(const dpr of [3]){
  const {page,context}=await setup(390,844,'unsupported',dpr)
  await page.goto('http://127.0.0.1:6189/v2/')
  await capture(page,'onboarding-1-retina-390x844','retina')
  await page.getByRole('button',{name:'4 из 4',exact:true}).click()
  await capture(page,'onboarding-4-retina-390x844','retina')
  await context.close()
 }
 if(!baseline){
  const {page,context}=await setup(390,700)
  await page.goto('http://127.0.0.1:6189/v2/')
  await page.getByRole('button',{name:'Пропустить',exact:true}).click()
  await page.getByRole('button',{name:'Поиск событий',exact:true}).click()
  await page.getByRole('searchbox',{name:'Поиск событий'}).fill('Team')
  await capture(page,'feed-search-390x700','search')
  await page.getByRole('button',{name:'Поиск событий',exact:true}).click()
  await page.getByRole('button',{name:'Меню',exact:true}).click()
  const cdp=await context.newCDPSession(page)
  const touch=async(type,x,y)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))}
  await touch('touchStart',230,190);await touch('touchMove',140,191)
  await capture(page,'drawer-drag-midway-390x700','native-chromium-touch')
  await touch('touchMove',70,310);await touch('touchEnd',70,310)
  await page.getByRole('dialog',{name:'Меню BetTON'}).waitFor({state:'hidden'})
  await page.getByRole('button',{name:'Team Liquid — Team Spirit',exact:true}).click()
  await page.getByText('Исполненных сделок за этот период нет',{exact:true}).waitFor()
  const handle=page.getByRole('button',{name:'Раскрыть панель ставки',exact:true})
  const hb=await handle.boundingBox()
  await touch('touchStart',hb.x+hb.width/2,hb.y+hb.height/2);await touch('touchMove',hb.x+hb.width/2,hb.y-90);await touch('touchEnd',hb.x+hb.width/2,hb.y-90)
  await page.getByRole('dialog',{name:'Быстрая ставка',exact:true}).waitFor()
  await page.getByRole('textbox',{name:'Сумма, TON',exact:true}).fill('25')
  await page.getByRole('button',{name:'Заключить ставку',exact:true}).waitFor({state:'visible'})
  await capture(page,'event-ticket-expanded-390x700','ticket')
  const closeHandle=page.getByRole('button',{name:'Свернуть панель ставки',exact:true}),cb=await closeHandle.boundingBox()
  await touch('touchStart',cb.x+cb.width/2,cb.y+cb.height/2);await touch('touchMove',cb.x+cb.width/2,cb.y+100);await touch('touchEnd',cb.x+cb.width/2,cb.y+100)
  await page.getByRole('dialog',{name:'Быстрая ставка',exact:true}).waitFor({state:'hidden'})
  await handle.click();await page.getByRole('dialog',{name:'Быстрая ставка',exact:true}).waitFor()
  if(await page.getByRole('textbox',{name:'Сумма, TON',exact:true}).inputValue()!=='25')report.errors.push('Collapsed ticket lost amount')
  await page.getByRole('button',{name:'Свой коэффициент',exact:true}).click()
  await page.getByRole('dialog',{name:'Свой коэффициент',exact:true}).waitFor()
  await page.waitForFunction(()=>[...document.querySelectorAll('[role="dialog"] button')].some(b=>b.textContent.trim()==='Проверить заявку'&&!b.disabled))
  await capture(page,'event-ticket-own-390x700','ticket-mode')
  const outcomes=page.getByRole('group',{name:'Исход ставки',exact:true})
  await outcomes.getByRole('button',{name:/Team Spirit/}).click()
  await page.waitForFunction(()=>Number(document.querySelector('input[aria-label="Ваш коэффициент"]')?.value)===2.1)
  await page.getByRole('textbox',{name:'Ваш коэффициент',exact:true}).fill('2.3')
  await outcomes.getByRole('button',{name:/Team Liquid/}).click()
  await page.waitForFunction(()=>Number(document.querySelector('input[aria-label="Ваш коэффициент"]')?.value)===1.74)
  await outcomes.getByRole('button',{name:/Team Spirit/}).click()
  await page.waitForFunction(()=>Number(document.querySelector('input[aria-label="Ваш коэффициент"]')?.value)===2.3)
  await capture(page,'event-ticket-both-outcomes-390x700','outcome-switch')
  await outcomes.getByRole('button',{name:/Team Liquid/}).click()
  await page.waitForFunction(()=>[...document.querySelectorAll('[role="dialog"] button')].some(b=>b.textContent.trim()==='Проверить заявку'&&!b.disabled))
  await page.getByRole('button',{name:'Проверить заявку',exact:true}).click()
  await page.getByRole('button',{name:'Создать заявку',exact:true}).waitFor()
  await capture(page,'event-ticket-own-review-390x700','own-review-without-submit')
  await page.getByRole('button',{name:'Закрыть',exact:true}).click()
  await page.getByRole('button',{name:'Свернуть панель ставки',exact:true}).click()
  await page.getByRole('dialog',{name:'Свой коэффициент',exact:true}).waitFor({state:'hidden'})
  await handle.click()
  const restoredOwn=page.getByRole('dialog',{name:'Свой коэффициент',exact:true})
  await restoredOwn.waitFor()
  if(await restoredOwn.getByRole('textbox',{name:'Сумма, TON',exact:true}).inputValue()!=='25')report.errors.push('Own collapse lost amount')
  if(await restoredOwn.getByRole('textbox',{name:'Ваш коэффициент',exact:true}).inputValue()!=='1.74')report.errors.push('Own collapse lost odds')
  await restoredOwn.getByRole('group',{name:'Исход ставки',exact:true}).getByRole('button',{name:/Team Spirit/}).click()
  await page.waitForFunction(()=>Number(document.querySelector('input[aria-label="Ваш коэффициент"]')?.value)===2.3)
  await restoredOwn.getByRole('group',{name:'Исход ставки',exact:true}).getByRole('button',{name:/Team Liquid/}).click()
  await page.waitForFunction(()=>Number(document.querySelector('input[aria-label="Ваш коэффициент"]')?.value)===1.74)
  await page.getByRole('button',{name:'Быстрая ставка',exact:true}).click()
  if(await page.getByRole('textbox',{name:'Сумма, TON',exact:true}).inputValue()!=='25')report.errors.push('Mode switch lost amount')
  await page.getByRole('button',{name:'Свернуть панель ставки',exact:true}).click()
  await page.getByRole('button',{name:'Обсуждение',exact:true}).click()
  const composer=page.getByRole('textbox',{name:'Написать сообщение',exact:true})
  await composer.fill('Черновик обсуждения — не отправлять')
  if(await handle.isVisible())report.errors.push('Ticket remains visible while discussion is focused')
  if(await composer.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))<16)report.errors.push('Mobile discussion input font below 16px')
  await capture(page,'event-discussion-composer-390x700','embedded-discussion')
  await page.evaluate(()=>document.activeElement?.blur())
  if(!await page.getByRole('button',{name:'Раскрыть панель ставки',exact:true}).isVisible())report.errors.push('Discussion lost selected ticket')
  await page.getByRole('button',{name:'Открыть всё →',exact:true}).click()
  await capture(page,'event-full-discussion-390x700','full-discussion')
  await page.evaluate(()=>window.__APP_QA__.back())
  await page.getByRole('heading',{name:'Событие',exact:true}).waitFor()
  await page.getByRole('button',{name:'Назад',exact:true}).click()
  await page.getByRole('button',{name:privateMarket.question,exact:true}).click()
  await page.getByText('Что будет дальше',{exact:true}).waitFor()
  await capture(page,'private-overview-390x700','private-context')
  await page.getByRole('button',{name:'Условия и согласование',exact:false}).click()
  if(await page.getByRole('dialog',{name:'Согласование с гарантом'}).count())report.errors.push('Agreement replaced the event with a modal')
  for(const [tab,label] of [['chat','Чат'],['terms','Условия'],['history','История']]){
   await page.getByRole('button',{name:label,exact:true}).click()
   await page.locator('[data-agreement="embedded"]').scrollIntoViewIfNeeded()
   await capture(page,`private-agreement-${tab}-390x700`,'embedded-agreement')
  }
  await page.evaluate(()=>{sessionStorage.setItem('betton.create.ux-v3.90001',JSON.stringify({eventType:'guarantor'}));sessionStorage.setItem('betton.create.ux-v3.90001.guarantor',JSON.stringify({step:'guarantor',draft:{eventType:'guarantor',question:'Частное пари · BTC выше $100 000?',outcomeA:'Да',outcomeB:'Нет'}}))})
  await page.getByRole('button',{name:'Назад',exact:true}).click()
  await page.getByRole('button',{name:'Создать',exact:true}).click()
  await page.getByRole('button',{name:'Выбрать',exact:true}).first().click()
  await capture(page,'create-guarantor-picker-390x700','guarantor-picker')
  await context.close()
 }
 if(!baseline)for(const width of [320,360,390,430])for(const height of [550,600,700,844]){
  const {page,context}=await setup(width,height)
  await page.goto('http://127.0.0.1:6189/v2/')
  await page.getByRole('button',{name:'Пропустить',exact:true}).click()
  await page.getByRole('button',{name:'Team Liquid — Team Spirit',exact:true}).click()
  await page.getByRole('button',{name:'Раскрыть панель ставки',exact:true}).click()
  const quick=page.getByRole('dialog',{name:'Быстрая ставка',exact:true})
  await quick.getByRole('textbox',{name:'Сумма, TON',exact:true}).fill('25')
  const cta=quick.getByRole('button',{name:'Заключить ставку',exact:true})
  await cta.waitFor({state:'visible'})
  await capture(page,`event-quick-${width}x${height}`,'ticket-matrix')
  const payout=page.getByText('Выплата до сбора',{exact:true})
  await payout.scrollIntoViewIfNeeded()
  const pb=await payout.boundingBox(),ab=await cta.boundingBox()
  if(!pb||!ab||pb.y<0||pb.y+pb.height>ab.y||ab.y+ab.height>height+1)report.errors.push(`Quick calculation/action outside usable area: ${width}x${height}`)
  if(height<=600)await capture(page,`event-quick-calculation-${width}x${height}`,'ticket-matrix-scroll')
  await page.getByRole('button',{name:'Свой коэффициент',exact:true}).click()
  const own=page.getByRole('dialog',{name:'Свой коэффициент',exact:true})
  await own.waitFor()
  await page.waitForFunction(()=>[...document.querySelectorAll('[role="dialog"] button')].some(b=>b.textContent.trim()==='Проверить заявку'&&!b.disabled))
  if(await own.getByRole('textbox',{name:'Сумма, TON',exact:true}).inputValue()!=='25')report.errors.push(`Own mode lost draft: ${width}x${height}`)
  await capture(page,`event-own-${width}x${height}`,'ticket-matrix-own')
  const confirm=own.getByRole('button',{name:'Проверить заявку',exact:true}),ob=await confirm.boundingBox()
  if(!ob||ob.y+ob.height>height+1)report.errors.push(`Own action outside usable area: ${width}x${height}`)
  await context.close()
 }
 for(const mode of ['success','denied']){
  const {page,context}=await setup(390,844,mode)
  await page.goto('http://127.0.0.1:6189/v2/')
  await capture(page,`onboarding-fullscreen-${mode}`,'fullscreen')
  await page.getByRole('button',{name:'Пропустить',exact:true}).click()
  await page.getByText('Team Liquid — Team Spirit',{exact:true}).first().waitFor()
  await capture(page,`feed-fullscreen-${mode}`,'fullscreen')
  if(await page.evaluate(()=>window.__APP_QA__.fullscreenRequests)!==1)report.errors.push(mode+': fullscreen request count')
  await page.getByRole('button',{name:'Меню',exact:true}).click()
  await capture(page,`drawer-fullscreen-${mode}`,'fullscreen')
  await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab')
  const trapped=await page.evaluate(()=>Boolean(document.activeElement?.closest('[role="dialog"]')))
  if(!trapped)report.errors.push(mode+': focus escaped drawer')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog',{name:'Меню BetTON'}).waitFor({state:'hidden'})
  await page.getByRole('button',{name:'Team Liquid — Team Spirit',exact:true}).click()
  await page.getByText('Исполненных сделок за этот период нет',{exact:true}).waitFor()
  await capture(page,`event-fullscreen-${mode}`,'event-fullscreen')
  await page.locator('[data-figma-frame="908:19752"] main').evaluate(el=>el.scrollTop=el.scrollHeight)
  await capture(page,`event-fullscreen-scrolled-${mode}`,'event-fullscreen-scroll')
  await context.close()
 }
 if(!baseline){
  const {page,context}=await setup(390,700,'unsupported',1,'collecting')
  await page.goto('http://127.0.0.1:6189/v2/');await page.getByRole('button',{name:'Пропустить',exact:true}).click();await page.getByRole('button',{name:privateMarket.question,exact:true}).click()
  await page.getByRole('button',{name:/Условия и согласование/}).click()
  await page.getByRole('heading',{name:'Условия и согласование',exact:true}).click()
  if(!await page.locator('[data-agreement="embedded"]').isVisible())report.errors.push('Agreement heading collapses content')
  await page.locator('[data-agreement="embedded"]').scrollIntoViewIfNeeded()
  await capture(page,'private-agreement-collecting-390x700','confirmed-agreement')
  const stake=page.getByRole('button',{name:'Раскрыть панель ставки',exact:true})
  if(!await stake.isEnabled())report.errors.push('Consented collecting event cannot open stake')
  await stake.click();await page.getByRole('dialog',{name:'Быстрая ставка',exact:true}).waitFor()
  await capture(page,'private-collecting-stake-390x700','collecting-trading')
  await context.close()
 }
 if(!baseline){
  const {page,context}=await setup(1280,844)
  await page.goto('http://127.0.0.1:6189/v2/');await page.getByRole('button',{name:'Пропустить',exact:true}).click()
  await page.evaluate(()=>{sessionStorage.setItem('betton.create.ux-v3.90001',JSON.stringify({eventType:'guarantor'}));sessionStorage.setItem('betton.create.ux-v3.90001.guarantor',JSON.stringify({step:'conditions',draft:{eventType:'guarantor',question:'Тестовое событие для календаря',outcomeA:'Да',outcomeB:'Нет'}}));window.__DATEPICKER_CALLS__=0;HTMLInputElement.prototype.showPicker=function(){window.__DATEPICKER_CALLS__++}})
  await page.getByRole('button',{name:'Создать',exact:true}).click()
  const date=page.getByLabel('Дата и время начала',{exact:true})
  await date.click();await date.fill('2026-11-03T12:00')
  if(await date.inputValue()!=='2026-11-03T12:00'||!await page.evaluate(()=>window.__DATEPICKER_CALLS__))report.errors.push('Desktop native date field failed')
  await capture(page,'create-desktop-native-date-1280x844','desktop-date')
  await context.close()
 }
 if(!baseline)for(const height of [600,700,844])for(const variant of [1,2,3]){
  const {page,context}=await setup(390,height+80)
  await page.goto(`http://127.0.0.1:6189/v2/tests/visual-v1/navigation/index.html?v=${variant}`)
  if(await page.locator('.proto-picker-item').evaluateAll(items=>items.some(el=>el.scrollHeight>el.clientHeight+1)))report.errors.push('Prototype picker labels clipped')
  await capture(page,`navigation-${variant}-initial-390x${height}`,'navigation-proposal')
  await page.locator('main').evaluate(el=>el.scrollTop=180)
  await page.waitForTimeout(220)
  await capture(page,`navigation-${variant}-scrolled-390x${height}`,'navigation-proposal')
  await context.close()
 }
 }
} catch(error){report.errors.push(error.stack||String(error));if(latestPage&&!latestPage.isClosed())await latestPage.screenshot({path:path.join(output,'failure-last-page.png')}).catch(()=>{})}
finally{
 await fs.writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2))
 await browser.close();await server.close()
}
console.log(JSON.stringify({source:report.source,screens:report.screens.length,favorites:report.favorites,errors:[...new Set(report.errors)]}))
if(report.errors.length&&!baseline)process.exitCode=1
