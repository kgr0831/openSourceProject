import {evaluateCareer} from './career.mjs';
import {createProgramSource,prepareProgramData} from './program-data.mjs';
import {evaluatePrograms} from './programs.mjs';
import {careerByKeywords,programsByKeywords} from './keyword-match.mjs';
import http from 'node:http';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {CodexBridge,openBrowser} from './codex.mjs';
import * as liveScheduler from './schedule.mjs';
import {checkCourseCompatibility} from './course-compatibility.mjs';
import {addEmptyGuidance} from './empty-guidance.mjs';
import {courseFacets} from './public/course-filters.mjs';
import {ortoolsProvider} from './ortools-provider.mjs';
import {friendlyError} from '../lms-parser/errors.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
function reply(res,status,data,type='application/json; charset=utf-8'){
  res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'"});
  res.end(type.startsWith('application/json')?JSON.stringify(data):data);
}
async function readJson(req){
  if(!req.headers['content-type']?.startsWith('application/json'))throw new Error('요청 형식이 올바르지 않습니다.');
  const chunks=[];let bytes=0;
  for await(const chunk of req){bytes+=chunk.length;if(bytes>65536)throw new Error('입력이 너무 깁니다.');chunks.push(chunk)}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw new Error('입력을 확인해 주세요.')}
}
const files={'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/planner.js':['planner.js','text/javascript; charset=utf-8'],'/planner-core.mjs':['planner-core.mjs','text/javascript; charset=utf-8'],'/lms.js':['lms.js','text/javascript; charset=utf-8'],'/lms-calendar.mjs':['lms-calendar.mjs','text/javascript; charset=utf-8']};
files['/ui.js']=['ui.js','text/javascript; charset=utf-8'];
files['/career-model.mjs']=['career-model.mjs','text/javascript; charset=utf-8'];
files['/program-model.mjs']=['program-model.mjs','text/javascript; charset=utf-8'];
files['/program-ui.js']=['program-ui.js','text/javascript; charset=utf-8'];
files['/board-ui.js']=['board-ui.js','text/javascript; charset=utf-8'];
for(const module of ['review-ui.js','gpa-ui.js','gpa.mjs'])files['/'+module]=[module,'text/javascript; charset=utf-8'];
files['/solver-ui.js']=['solver-ui.js','text/javascript; charset=utf-8'];
for(const module of ['timetable-warning-ui.js','travel-warnings.mjs','campus-walking-routes.mjs',
  'course-credits.mjs','course-filters.mjs','course-times.mjs','course-flow-ui.js','relaxation-options.mjs']){
  files['/'+module]=[module,'text/javascript; charset=utf-8'];
}
files['/calendar-logic.mjs']=['calendar-logic.mjs','text/javascript; charset=utf-8'];
files['/calendar-display.mjs']=['calendar-display.mjs','text/javascript; charset=utf-8'];
files['/calendar-view.js']=['calendar-view.js','text/javascript; charset=utf-8'];
files['/calendar.css']=['calendar.css','text/css; charset=utf-8'];
files['/lms.css']=['lms.css','text/css; charset=utf-8'];
files['/walking-route-times.mjs']=['walking-route-times.mjs','text/javascript; charset=utf-8'];
// The board (community-api) trusts the school sign-in through a one-minute pass naming the hashed LMS account.
export function boardPass(accountKey,secret,time=Date.now()){
  const expiry=String(Math.floor(time/1000)+60);
  return `${accountKey}.${expiry}.${createHmac('sha256',secret).update(`board-pass\0${accountKey}.${expiry}`).digest('base64url')}`;
}
const calendarAssets=new Map([
  ['calendar.js','all/global.js'], ['theme.js','themes/monarch/global.js'], ['ko.js','locales/ko/global.js'],
  ['skeleton.css','skeleton.css'], ['theme.css','themes/monarch/theme.css'], ['palette.css','themes/monarch/palettes/blue.css']
]);
export function createTimetableServer({port=4317,bridge=new CodexBridge(),scheduler=liveScheduler,programSource=createProgramSource(),programNow=()=>new Date(),lmsSessions=process.env.LMS_SESSIONS==='1',now=()=>Date.now(),
  boardSecret=process.env.BOARD_PASS_SECRET||'',communityApi=process.env.COMMUNITY_API_URL||'',
  createLms=async()=>{const {LmsCalendarService,hostedSession}=await import('./lms-service.mjs');return new LmsCalendarService(lmsSessions?{windowLogin:false,createSession:hostedSession}:{})}}={}) {
const {defaultRequest,getCourses,catalogInfo,generateCandidates,validateRequest,validateAiResult,outputSchema,applyIntent,intentSchema}=scheduler;
let recommendationBusy=false,lmsPromise=null,lms=null;
async function recommendWithGuidance(request,options){
  const result=await generateCandidates(request,options);
  return addEmptyGuidance(result,{...options,getCourses,generateCandidates});
}
async function getLms(){
  if(!lmsPromise)lmsPromise=Promise.resolve().then(createLms).then(app=>{lms=app;app.resume();return app}).catch(()=>{lmsPromise=null;throw new Error('LMS 구성 요소를 준비하지 못했어요. 시간표 데모 시작 파일을 다시 실행해 주세요.')});
  return lmsPromise;
}
// On a student's PC there is one school session. With lmsSessions (a hosted server) each signed-in visitor has a seat,
// found by a cookie that only the LMS routes receive. A seat holds a school session, never a password.
// ponytail: eight seats fit one hidden browser on a 2 GB server; raise it with the server, or queue sign-ins instead.
const seats=new Map(),seatLimit=8,seatIdle=30*60*1000,signIns=[];
const blankLms={revision:0,connection:'disconnected',windowLogin:false,remembered:false,accountKey:null,accountName:null,courses:[],notice:null,job:null,result:null};
const seatCookie=(sid,age=86400)=>`lms_sid=${sid}; Path=/api/lms; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}`;
const seatOf=req=>{const sid=(req.headers.cookie||'').match(/(?:^|;\s*)lms_sid=([\w-]{43})(?:;|$)/)?.[1],seat=seats.get(sid);if(seat)seat.seen=now();return seat};
const seatBusy=seat=>seat.app.running||!['connected','disconnected','error'].includes(seat.app.state.connection);
async function closeSeat(seat){seats.delete(seat.sid);await seat.app.close().catch(()=>{})}
async function openSeat(){
  if(seats.size>=seatLimit){
    // Make room: a seat that never signed in goes first, then the one unused for longest. Work in progress is never cut off.
    const free=[...seats.values()].filter(seat=>!seatBusy(seat)).sort((a,b)=>(a.app.state.connection==='connected')-(b.app.state.connection==='connected')||a.used-b.used)[0];
    if(!free)return null;
    await closeSeat(free);
  }
  const seat={sid:randomBytes(32).toString('base64url'),app:await createLms(),seen:now(),used:now()};
  seats.set(seat.sid,seat);return seat;
}
const seatSweep=setInterval(()=>{for(const seat of seats.values())if(now()-seat.seen>seatIdle&&!seatBusy(seat))closeSeat(seat)},60000);seatSweep.unref();
// A sign-in is relayed to the school, so guessing is slowed here: per account, per address and overall, in ten minutes.
function allowSignIn(address,userId){
  const time=now(),who=createHash('sha256').update(String(userId)).digest('hex').slice(0,16);
  while(signIns.length&&time-signIns[0].time>600000)signIns.shift();
  if(signIns.length>=120||signIns.filter(entry=>entry.address===address).length>=20||signIns.filter(entry=>entry.who===who).length>=5)return false;
  signIns.push({time,address,who});return true;
}
const server=http.createServer(async(req,res)=>{
  const activePort=server.address()?.port||port,localUrl=`http://127.0.0.1:${activePort}`;
  const allowedHosts=new Set([`127.0.0.1:${activePort}`,`localhost:${activePort}`]);
  if(!allowedHosts.has(req.headers.host))return reply(res,403,{error:'허용되지 않은 접근입니다.'});
  const url=new URL(req.url,localUrl);
  if(req.headers.origin && ![`http://127.0.0.1:${activePort}`,`http://localhost:${activePort}`].includes(req.headers.origin))return reply(res,403,{error:'허용되지 않은 접근입니다.'});
  if(url.pathname.startsWith('/api/') && req.headers['sec-fetch-site']==='cross-site')return reply(res,403,{error:'허용되지 않은 접근입니다.'});
  const controller=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)controller.abort()});
  try {
    // On a developer's PC the board API runs beside this server; the hosted site routes it in nginx instead.
    if(communityApi&&/^\/(?:posts|auth|reviews)(?:\/|$)/.test(url.pathname)){
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const upstream=await fetch(communityApi+url.pathname+url.search,{method:req.method,headers:{'Content-Type':req.headers['content-type']||'application/json',Cookie:req.headers.cookie||''},body:chunks.length?Buffer.concat(chunks):undefined,signal:controller.signal});
      const headers={'Content-Type':upstream.headers.get('content-type')||'application/json; charset=utf-8','Cache-Control':'no-store'},cookies=upstream.headers.getSetCookie();
      if(cookies.length)headers['Set-Cookie']=cookies;
      res.writeHead(upstream.status,headers);return res.end(Buffer.from(await upstream.arrayBuffer()));
    }
    if(req.method==='GET' && files[url.pathname]){const [file,type]=files[url.pathname];return reply(res,200,await readFile(path.join(root,'public',file)),type)}
    if(req.method==='GET' && url.pathname.startsWith('/vendor/fullcalendar/')){
      const file=calendarAssets.get(url.pathname.slice('/vendor/fullcalendar/'.length));
      if(!file)return reply(res,404,{error:'파일을 찾을 수 없습니다.'});
      const type=file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8';
      try{return reply(res,200,await readFile(path.join(root,'node_modules','fullcalendar',file)),type)}
      catch(error){if(error.code==='ENOENT')return reply(res,404,{error:'캘린더 구성 요소를 먼저 설치해 주세요.'});throw error}
    }
    if(req.method==='GET' && /^\/assets\/(?:favicon\.svg|ui-(?:chevron|calendar|clock)\.svg|app-icon-(?:180|512)\.png|pretendard-(?:400|500|600|700)\.woff2|OFL-Pretendard\.txt)$/.test(url.pathname)){
      const type=url.pathname.endsWith('.svg')?'image/svg+xml':url.pathname.endsWith('.woff2')?'font/woff2':'text/plain; charset=utf-8';
      try{return reply(res,200,await readFile(path.join(root,'public',url.pathname.slice(1))),type)}
      catch(error){if(error.code==='ENOENT')return reply(res,404,{error:'파일을 찾을 수 없습니다.'});throw error}
    }
    if(req.method==='GET' && url.pathname==='/api/health')return reply(res,200,{app:'timetable-demo',version:'0.1.0',pid:process.pid});
    if(req.method==='GET' && url.pathname==='/api/programs/meta')return reply(res,200,prepareProgramData(await programSource.load(),programNow()).meta);
    // Open programs without AI, soonest deadline first: what the hosted site can show on its own.
    if(req.method==='GET' && url.pathname==='/api/programs/open'){
      // With ?q= the goal's words rank the open programs (title, type, description); without it, soonest deadline first.
      const data=prepareProgramData(await programSource.load(),programNow()),open=data.programs.filter(p=>p.status==='open'),q=(url.searchParams.get('q')||'').slice(0,400);
      const list=q.trim()?programsByKeywords(open,q):open.sort((a,b)=>String(a.applicationEndDate).localeCompare(String(b.applicationEndDate)));
      return reply(res,200,{ready:data.meta.ready,query:q.trim(),programs:list.slice(0,200).map(({id,title,department,category,applicationEndDate,sourceUrl})=>({id,title,department,category,applicationEndDate,sourceUrl}))});
    }
    // The day's collected programs as they are, so a student's PC app can use the server's collection.
    if(req.method==='GET' && url.pathname==='/api/programs/snapshot'){
      const snapshot=await programSource.load();
      return snapshot?reply(res,200,snapshot):reply(res,404,{error:'비교과 자료가 아직 없어요.'});
    }
    // Career courses by the goal's words, without AI: what the hosted site and a PC without Codex use.
    if(req.method==='GET' && url.pathname==='/api/career/match'){
      const scope={goal:url.searchParams.get('goal')??'',term:url.searchParams.get('term')||undefined,department:url.searchParams.get('department')||undefined};
      return reply(res,200,careerByKeywords(scope,scheduler));
    }
    if(req.method==='GET' && url.pathname==='/api/meta'){
      const scope={term:url.searchParams.get('term')??defaultRequest.term,department:url.searchParams.get('department')??defaultRequest.department};
      const selected=getCourses(scope);
      return reply(res,200,{courses:selected.map(({sections,...course})=>({...course,
        offerings:sections.map(s=>({courseNumber:s.courseNumber,offeredBy:s.offeredBy,available:!s.unavailableReason,meetings:s.meetings,instructor:s.instructor})),
        facets:courseFacets(sections),sectionCount:sections.length,availableSectionCount:sections.filter(section=>section.meetings.length).length})),
        defaultRequest:{...defaultRequest,...scope},catalogInfo:{...catalogInfo,...scope,careerDataVersion:scheduler.careerDataVersion,
          majorCount:selected.filter(course=>course.kind==='major').length,generalCount:selected.filter(course=>course.kind==='general').length,
          selectedCourseCount:selected.length,selectedSectionCount:selected.reduce((count,course)=>count+course.sections.length,0),
          selectedUnavailableSectionCount:selected.reduce((count,course)=>count+course.sections.filter(section=>!section.meetings.length).length,0)}});
    }
    if(req.method==='GET' && url.pathname==='/api/lms/state')return reply(res,200,lmsSessions?seatOf(req)?.app.view()||blankLms:(await getLms()).view());
    if(req.method==='GET' && url.pathname==='/api/status')return reply(res,200,{...await bridge.status(),busy:recommendationBusy||bridge.busy});
    if(req.method!=='POST')return reply(res,404,{error:'페이지를 찾을 수 없습니다.'});
    if(req.headers['x-timetable-app']!=='1')return reply(res,403,{error:'앱 화면에서 다시 시도해 주세요.'});
    const body=await readJson(req);
    if(url.pathname==='/api/course-compatibility'){
      if(body?.catalogVersion!==undefined&&body.catalogVersion!==defaultRequest.catalogVersion){
        throw new Error('과목 자료를 다시 불러와 주세요.');
      }
      return reply(res,200,checkCourseCompatibility(getCourses,body));
    }
    if(url.pathname==='/api/lms/board-pass'){
      if(!boardSecret)return reply(res,404,{error:'게시판은 웹 버전에서 열려요.'});
      const app=lmsSessions?seatOf(req)?.app:lms,account=app?.state.connection==='connected'?app.state.accountKey:null;
      if(!account)return reply(res,401,{error:'숭실대 계정으로 먼저 로그인해 주세요.'});
      return reply(res,200,{pass:boardPass(account,boardSecret,now())});
    }
    if(url.pathname.startsWith('/api/lms/')){
      const actions={'/api/lms/connect':app=>app.connect(),'/api/lms/confirm-login':app=>app.confirmLogin(),
        '/api/lms/focus-login':app=>app.focusLogin(),'/api/lms/disconnect':app=>app.disconnect({forget:true}),
        '/api/lms/collect':app=>app.start({courseIds:body?.courseIds}),'/api/lms/cancel':app=>app.cancel(),
        '/api/lms/sign-in':app=>app.signIn({userId:body?.userId,password:body?.password})};
      if(!Object.hasOwn(actions,url.pathname))return reply(res,404,{error:'요청을 찾을 수 없습니다.'});
      const signIn=url.pathname==='/api/lms/sign-in';
      // Behind the hosted proxy the visitor's address arrives in X-Real-IP; on a PC every request is the student's own.
      if(signIn&&!allowSignIn(lmsSessions&&req.headers['x-real-ip']||req.socket.remoteAddress,body?.userId))return reply(res,429,{error:'로그인 시도가 많아요. 10분 뒤 다시 시도해 주세요.'});
      let app,seat;
      if(!lmsSessions)app=await getLms();
      else{
        seat=seatOf(req);
        if(!seat&&signIn){
          seat=await openSeat();
          if(!seat)return reply(res,503,{error:'지금은 로그인한 사람이 많아요. 잠시 후 다시 시도해 주세요.'});
          res.setHeader('Set-Cookie',seatCookie(seat.sid));
        }
        if(!seat)return reply(res,400,{error:friendlyError({code:'NOT_CONNECTED'})});
        seat.used=now();app=seat.app;
      }
      try{
        await actions[url.pathname](app);
        if(seat&&url.pathname==='/api/lms/disconnect'){await closeSeat(seat);res.setHeader('Set-Cookie',seatCookie('',0));return reply(res,200,blankLms)}
        return reply(res,200,app.view());
      }catch(error){return reply(res,400,{error:friendlyError(error)})}
    }
    if(recommendationBusy&&['/api/connect','/api/cancel'].includes(url.pathname))throw new Error('추천이 끝난 뒤 계정을 변경해 주세요.');
    if(url.pathname==='/api/career'){
      if(recommendationBusy||bridge.busy)throw new Error('추천을 생성 중입니다. 잠시 기다려 주세요.');
      recommendationBusy=true;
      try{return reply(res,200,await evaluateCareer(body,bridge,scheduler,{signal:controller.signal}))}finally{recommendationBusy=false}
    }
    if(url.pathname==='/api/programs/recommend'){
      if(recommendationBusy||bridge.busy)throw new Error('추천을 생성 중입니다. 잠시 기다려 주세요.');
      recommendationBusy=true;
      try{return reply(res,200,await evaluatePrograms(body,bridge,programSource,{signal:controller.signal,now:programNow}))}finally{recommendationBusy=false}
    }
    if(url.pathname==='/api/connect')return reply(res,200,await bridge.connect());
    if(url.pathname==='/api/cancel')return reply(res,200,await bridge.cancelLogin());
    if(['/api/candidates','/api/relax','/api/alternatives'].includes(url.pathname)){
      const mode=url.pathname==='/api/relax'?'relax':url.pathname==='/api/alternatives'?'alternative':'recommend';
      return reply(res,200,await recommendWithGuidance(mode==='alternative'?body.request:body,{mode,baseline:mode==='alternative'?body.baseline:undefined,signal:controller.signal}));
    }
    if(url.pathname==='/api/recommend') {
      if(recommendationBusy)throw new Error('이미 추천을 생성하고 있습니다. 잠시 기다려 주세요.');
      recommendationBusy=true;
      try{
        let request=validateRequest(body),interpretation=null;
        if(request.note){
          const intent=await bridge.recommend({task:'요청을 수업 요일·시간·학점·과목 조건으로 해석해 주세요. 명시되지 않은 값은 null. 해석 불가능한 요청은 unsupported에 표시.',currentSettings:request,note:request.note,catalog:getCourses(request).map(({sections,...course})=>course)},intentSchema,{mode:'interpret'});
          ({request,interpretation}=applyIntent(request,intent.data));
        }
        const result=await recommendWithGuidance(request,{signal:controller.signal}),candidates=result.candidates;
        if(!result.total)return reply(res,200,{...result,interpretation,summary:'조건에 맞는 시간표를 찾지 못했어요.',recommendations:[],source:interpretation?'codex':'rules'});
        const ai=await bridge.recommend({task:`서로 다른 후보 ${Math.min(3,candidates.length)}개 추천. summary 1문장, reason은 전공·교양 선택 이유와 시간상 장단점 2~3문장. 수업 난이도·성적·과제량은 판단하지 마세요.`,request,defaultIds:result.defaultIds,note:request.note,metricDefinitions:{morningClasses:'12시 이전 시작 수업 횟수',fridayClasses:'금요일 수업 횟수',gapMinutes:'일별 수업 사이 빈 시간의 주간 합(분)',buildingChanges:'일별 건물 변경 횟수의 주간 합'},candidates:candidates.map(({sections,...c})=>({...c,courses:sections.map(s=>({courseId:s.courseId,name:s.name,kind:s.kind,credits:s.credits,topic:s.topic}))}))},outputSchema);
        return reply(res,200,{...result,interpretation,...validateAiResult(ai.data,candidates),source:'codex',model:ai.model});
      }finally{recommendationBusy=false}
    }
    return reply(res,404,{error:'요청을 찾을 수 없습니다.'});
  }catch(error){if(!res.destroyed)reply(res,error.code?.startsWith('ENGINE_')?503:400,{error:error.message||'요청을 처리하지 못했습니다.',code:error.code})}
});
server.requestTimeout=300000;
server.closeServices=async()=>{clearInterval(seatSweep);bridge.close();ortoolsProvider.close();if(lmsPromise)await lmsPromise.catch(()=>{});await lms?.close();await Promise.all([...seats.values()].map(closeSeat))};
return server;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT||4317);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid port');
  const localUrl=`http://127.0.0.1:${port}`,server=createTimetableServer({port});
  server.on('error',async error=>{
    if(error.code==='EADDRINUSE' && process.argv.includes('--open')) {
      try{const health=await fetch(`${localUrl}/api/health`,{signal:AbortSignal.timeout(2000)}).then(r=>r.json());if(health.app==='timetable-demo'){await openBrowser(localUrl);process.exit(0)}}catch{}
    }
    console.error('데모를 시작하지 못했습니다. 포트 사용 상태를 확인해 주세요.');process.exit(1);
  });
  server.listen(port,'127.0.0.1',()=>{
    console.log(`시간표 추천 데모: ${localUrl}`);
    if(process.argv.includes('--open'))openBrowser(localUrl).catch(()=>console.error('브라우저 자동 열기에 실패했습니다.'));
  });
  let closing=false;
  async function shutdown(){
    if(closing)return;closing=true;
    setTimeout(()=>process.exit(0),8000).unref();
    await server.closeServices();server.close(()=>process.exit(0));server.closeIdleConnections();
  }
  process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
}
