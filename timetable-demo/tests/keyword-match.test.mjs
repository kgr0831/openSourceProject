import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {goalKeywords,careerByKeywords,programsByKeywords} from '../keyword-match.mjs';
import {careerCatalog,careerDataVersion} from '../career-data.mjs';
import {validateCareerList,groupCareerCourses} from '../public/career-model.mjs';
import {createProgramSource,prepareProgramData} from '../program-data.mjs';
import {createTimetableServer} from '../server.mjs';
import {scheduler} from './fixtures/schedule.mjs';
import {programSnapshot,programNow} from './fixtures/programs.mjs';

const live={...scheduler,careerCatalog,careerDataVersion};

test('a career goal becomes search words: particles and filler go, job titles also search their field',()=>{
  assert.deepEqual(goalKeywords('데이터 분석가가 되고 싶어요'),['데이터','분석가','분석']);
  assert.deepEqual(goalKeywords('AI 개발자'),['ai','개발자','개발']);
  assert.deepEqual(goalKeywords('UX 디자이너'),['ux','디자이너','디자인']);
  assert.deepEqual(goalKeywords('정보보안 전문가'),['정보보안']);
  assert.deepEqual(goalKeywords('저는 관련 분야'),[]);
});

test('career courses by keywords are real catalog courses, stored and grouped like the AI list',()=>{
  const list=careerByKeywords({goal:'데이터 분석가가 되고 싶어요'},live);
  assert.equal(list.source,'course-evidence-keywords');
  assert.ok(list.courses.length>10&&list.courses.length<=40);
  assert.equal(list.evaluations[0].relevance,'high');
  assert.match(list.evaluations[0].reason,/^과목명에 .*데이터.* 들어 있어요\.$/);
  assert.ok(list.evaluations.every(e=>/(이|가) (들어 있어요|나와요)\.$/.test(e.reason)),'the particle follows the last word');
  assert.doesNotThrow(()=>validateCareerList(structuredClone(list)));
  const groups=groupCareerCourses(list,[]);
  assert.ok(groups.major.length+groups.general.length>0);
  assert.throws(()=>careerByKeywords({goal:'되고 싶어요'},live),/단어로/);
  assert.throws(()=>careerByKeywords({goal:''},live),/1~400/);
});

test('open programs rank by the goal words, descriptions included',()=>{
  const data=prepareProgramData(programSnapshot(),programNow),open=data.programs.filter(p=>p.status==='open');
  assert.deepEqual(programsByKeywords(open,'컴퓨터비전 개발자').map(p=>p.title),['컴퓨터비전 실습 워크숍','AI 개발 멘토링'],'title matches on more words rank first');
  assert.deepEqual(programsByKeywords(open,'영상 인식').map(p=>p.title),['컴퓨터비전 실습 워크숍'],'found through its description');
  assert.deepEqual(programsByKeywords(open,'되고 싶어요'),[]);
});

test('the server answers keyword searches, shares its collection, and a PC reads that copy when it has none',async t=>{
  const server=createTimetableServer({scheduler:live,port:0,programSource:{load:async()=>programSnapshot()},programNow:()=>programNow});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await server.closeServices();await new Promise(resolve=>server.close(resolve))});
  const base=`http://127.0.0.1:${server.address().port}`;
  const career=await fetch(base+'/api/career/match?'+new URLSearchParams({goal:'정보보안 전문가'})).then(r=>r.json());
  assert.equal(career.source,'course-evidence-keywords');assert.ok(career.courses.some(c=>c.name.includes('보안')));
  assert.equal((await fetch(base+'/api/career/match?goal=')).status,400);
  const found=await fetch(base+'/api/programs/open?q='+encodeURIComponent('AI 개발자')).then(r=>r.json());
  assert.equal(found.query,'AI 개발자');assert.ok(found.programs.length>=1);
  const snapshot=await fetch(base+'/api/programs/snapshot').then(r=>r.json());
  assert.equal(snapshot.schemaVersion,1);
  // A PC source with no local file falls back to the server copy, and keeps it for a while.
  let calls=0;const counting=http.createServer((req,res)=>{calls++;res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(programSnapshot()))});
  await new Promise(resolve=>counting.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>counting.close(resolve)));
  const pc=createProgramSource({file:'C:/no/such/programs.json',url:`http://127.0.0.1:${counting.address().port}/api/programs/snapshot`});
  assert.equal((await pc.load()).schemaVersion,1);await pc.load();
  assert.equal(calls,1);
  assert.equal(await createProgramSource({file:'C:/no/such/programs.json'}).load(),null,'an explicit file never reaches out');
});
