import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createRequire} from 'node:module';
import {createTimetableServer,boardPass} from '../server.mjs';
import {scheduler} from './fixtures/schedule.mjs';
import {programSnapshot,programNow} from './fixtures/programs.mjs';

const {readSchoolPass}=createRequire(import.meta.url)('../../community-api/src/modules/auth/school-pass.js');
const key='0123456789abcdef01234567',secret='board-test-secret';
const fakeLms=(connection='connected')=>({state:{connection,accountKey:connection==='connected'?key:null},view(){return {connection}},resume(){},close:async()=>{}});
async function start(t,options){
  const server=createTimetableServer({scheduler,port:0,...options});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await server.closeServices();await new Promise(resolve=>server.close(resolve))});
  return `http://127.0.0.1:${server.address().port}`;
}
const pass=base=>fetch(base+'/api/lms/board-pass',{method:'POST',headers:{'Content-Type':'application/json','X-Timetable-App':'1'},body:'{}'});

test('the board pass is the format the board server reads, and only for the account it names',()=>{
  const time=Date.UTC(2026,10,29,3);
  assert.equal(readSchoolPass(boardPass(key,secret,time),secret,time),key);
  assert.equal(readSchoolPass(boardPass(key,secret,time),'other',time),null);
  assert.equal(readSchoolPass(boardPass(key,secret,time),secret,time+61000),null,'a pass lasts one minute');
});

test('a pass is given only to a signed-in school account, and not at all without the shared secret',async t=>{
  const noSecret=await start(t,{createLms:async()=>fakeLms()});
  await fetch(noSecret+'/api/lms/state');
  assert.equal((await pass(noSecret)).status,404);
  const signedOut=await start(t,{boardSecret:secret,createLms:async()=>fakeLms('disconnected')});
  await fetch(signedOut+'/api/lms/state');
  assert.equal((await pass(signedOut)).status,401);
  const hostedNoSeat=await start(t,{boardSecret:secret,lmsSessions:true,createLms:async()=>fakeLms()});
  assert.equal((await pass(hostedNoSeat)).status,401);
  const signedIn=await start(t,{boardSecret:secret,createLms:async()=>fakeLms()});
  await fetch(signedIn+'/api/lms/state');
  const response=await pass(signedIn);assert.equal(response.status,200);
  assert.equal(readSchoolPass((await response.json()).pass,secret),key);
  const plain=await fetch(signedIn+'/api/lms/board-pass',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal(plain.status,403,'only the app page may ask');
});

test('locally the board API is reached through this server with its cookie both ways',async t=>{
  const seen=[];
  const upstream=http.createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{seen.push({method:req.method,url:req.url,cookie:req.headers.cookie,body});res.writeHead(201,{'Content-Type':'application/json','Set-Cookie':'connect.sid=abc; Path=/; HttpOnly'});res.end('{"ok":true}')})});
  await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>upstream.close(resolve)));
  const base=await start(t,{communityApi:`http://127.0.0.1:${upstream.address().port}`});
  const response=await fetch(base+'/posts?before=p1',{method:'POST',headers:{'Content-Type':'application/json',Cookie:'connect.sid=old'},body:'{"title":"t"}'});
  assert.equal(response.status,201);assert.match(response.headers.get('set-cookie'),/connect\.sid=abc/);
  assert.deepEqual(seen,[{method:'POST',url:'/posts?before=p1',cookie:'connect.sid=old',body:'{"title":"t"}'}]);
  const none=await start(t,{});
  assert.equal((await fetch(none+'/posts')).status,404,'no board API is configured on a student PC');
});

test('open programs are listed without AI, soonest deadline first, with only what a row needs',async t=>{
  const base=await start(t,{programSource:{load:async()=>programSnapshot()},programNow:()=>programNow});
  const data=await fetch(base+'/api/programs/open').then(r=>r.json());
  assert.equal(data.ready,true);
  assert.deepEqual(data.programs.map(p=>p.title),['컴퓨터비전 실습 워크숍','AI 개발 멘토링']);
  assert.deepEqual(Object.keys(data.programs[0]).sort(),['applicationEndDate','category','department','id','sourceUrl','title']);
  const missing=await start(t,{programSource:{load:async()=>null}});
  assert.deepEqual(await fetch(missing+'/api/programs/open').then(r=>r.json()),{ready:false,query:'',programs:[]});
});

test('post times follow the board rules and counters appear only near the limit',async()=>{
  const {postTime,counter}=await import('../public/board-ui.js');
  const now=new Date('2026-11-29T05:30:00Z'),t=value=>postTime(value,now);
  assert.equal(t('2026-11-29T05:29:30Z'),'방금');
  assert.equal(t('2026-11-29T05:18:00Z'),'12분 전');
  assert.equal(t('2026-11-29T00:05:00Z'),'09:05','earlier today in Korea');
  assert.equal(t('2026-11-28T14:59:00Z'),'11/28','23:59 the day before');
  assert.equal(t('2026-11-28T15:00:00Z'),'00:00','midnight in Korea is today');
  assert.equal(t('2025-12-31T03:00:00Z'),'25/12/31');
  assert.equal(postTime('2026-11-29T05:05:00Z',now,true),'11/29 14:05');
  assert.equal(counter(79,100),'');assert.equal(counter(80,100),'20자 남았어요');assert.equal(counter(105,100),'5자 넘었어요');
});

test('GPA on the 4.5 scale: P and NP stay out of the average, F counts but earns nothing, majors averaged apart',async()=>{
  const {gpaSummary,nextSemesterLabel,loadGpa}=await import('../public/gpa.mjs');
  const sum=gpaSummary([{id:'a',label:'1학년 1학기',courses:[{credits:3,grade:'A+',major:true},{credits:2,grade:'B+',major:false},{credits:0.5,grade:'P',major:false},{credits:3,grade:'',major:true}]},
    {id:'b',label:'1학년 2학기',courses:[{credits:3,grade:'F',major:true},{credits:1,grade:'NP',major:false}]}]);
  assert.equal(sum.gpa,2.56,'(13.5+7+0)/8');
  assert.equal(sum.majorGpa,2.25,'(13.5+0)/6');
  assert.equal(sum.credits,5.5,'F, NP and ungraded rows earn nothing');
  assert.deepEqual(sum.semesters.map(s=>s.gpa),[4.1,0]);
  assert.equal(gpaSummary([{id:'x',label:'x',courses:[{credits:3,grade:'',major:false}]}]).gpa,null);
  assert.equal(nextSemesterLabel('1학년 1학기'),'1학년 2학기');assert.equal(nextSemesterLabel('1학년 2학기'),'2학년 1학기');
  const store=new Map([['ssu-gpa-v1','{broken']]);
  assert.equal(loadGpa({getItem:k=>store.get(k)}).semesters.length,1,'unreadable data starts fresh');
});

test('review terms run newest first through the vacation terms, and a review defaults to the last regular term',async()=>{
  const {recentTerms,defaultReviewTerm,subjectId,reviewCount}=await import('../public/review-ui.js');
  assert.deepEqual(recentTerms('2026-2',5),['2026-2','2026-여름','2026-1','2025-겨울','2025-2']);
  assert.equal(recentTerms('2026-1').length,9);
  assert.equal(defaultReviewTerm('2026-2'),'2026-1');assert.equal(defaultReviewTerm('2026-1'),'2025-2');
  assert.equal(subjectId('ssu-2026-2-21501050'),'21501050','reviews gather by subject, across terms');
  assert.equal(reviewCount('가 나 다'),'17자 더 써 주세요','spaces do not count');
});
