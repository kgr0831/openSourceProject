import {esc,icon,button,link} from './ui.js';
import {boardTabs,signInBlock,stateBlock,timeTag,counter} from './board-ui.js';

// 강의평가: the same five questions Everytime asks, answered from fixed choices so they can be counted.
export const QUESTIONS=[['assignment','과제',['많음','보통','없음']],['teamwork','조모임',['많음','보통','없음']],['grading','성적',['너그러움','보통','깐깐함']],
  ['attendance','출석',['복합적','직접호명','지정좌석','전자출결','반영안함']],['exams','시험',['네 번 이상','세 번','두 번','한 번','없음']]];
export const REVIEW_MIN=20,REVIEW_MAX=1000;
// Everytime counts letters without spaces toward the minimum.
export const reviewCount=text=>{const n=text.replace(/\s/g,'').length;return n<REVIEW_MIN?REVIEW_MIN-n+'자 더 써 주세요':counter(text.length,REVIEW_MAX)};
// A catalog id carries its term ("ssu-2026-2-21501050"); reviews gather under the subject number so every term's reviews meet.
export const subjectId=id=>String(id).split('-').at(-1);
const kindLabel=kind=>kind==='major'?'전공':kind==='general'?'교양':'';
export const instructors=course=>[...new Set((course?.offerings||[]).map(o=>o.instructor).filter(Boolean))];

export function stars(value,size=''){
  const n=Math.round(value*2)/2;
  return '<span class="stars'+(size?' '+size:'')+'" role="img" aria-label="별점 '+value+'점">'+[1,2,3,4,5].map(i=>'<span class="star'+(i<=n?' on':i-.5===n?' half':'')+'">'+icon('star')+'</span>').join('')+'</span>';
}
const ratingBadge=summary=>summary?'<span class="rating-badge">'+icon('star')+'<span>'+summary.average.toFixed(1)+'</span><small>('+summary.count+')</small></span>':'';

function courseRow(course,summary){
  const names=instructors(course);
  return '<li><a class="review-course" href="#course/'+encodeURIComponent(subjectId(course.id))+'"><span class="review-course-copy"><strong>'+esc(course.name)+'</strong>'+
    '<span class="post-meta">'+[kindLabel(course.kind),names.slice(0,2).join(', ')+(names.length>2?' 외':''),course.credits?course.credits+'학점':''].filter(Boolean).map(t=>'<span>'+esc(t)+'</span>').join('')+'</span></span>'+
    ratingBadge(summary)+icon('chevron')+'</a></li>';
}
function reviewItem(r,now,withCourse){
  return '<li class="review">'+(withCourse?'<a class="review-course-link" href="#course/'+encodeURIComponent(r.courseId)+'">'+esc(r.courseName)+'</a>':'')+
    '<div class="review-head"><span class="review-rating">'+stars(r.rating,'small')+'<b>'+r.rating+'</b></span>'+'<span class="post-meta"><span>'+esc(r.term.replace('-','년 ')+'학기')+' 수강</span>'+(r.professor?'<span>'+esc(r.professor)+'</span>':'')+'</span>'+
    (r.mine?'<button type="button" class="comment-action" data-action="review-delete" data-id="'+esc(r.id)+'">삭제</button>':withCourse?'':'<button type="button" class="comment-action" data-action="review-report" data-id="'+esc(r.id)+'">신고</button>')+'</div>'+
    (r.hidden?'<p class="post-notice" role="note">신고가 쌓여 다른 학생에게는 가려졌어요.</p>':'')+
    '<p class="review-text">'+esc(r.content)+'</p></li>';
}

// 강의평가 home: find a course (this term's catalog, my timetable first) and the newest reviews.
export function reviewsHome({status,query,courses,mine,mineLabel='내 시간표 과목',summary,recent,now=new Date()}){
  const head='<div class="board-head"><h1 tabindex="-1">강의평가</h1></div>';
  if(status==='signed-out')return boardTabs('reviews')+head+signInBlock('reviews');
  if(status==='unavailable')return boardTabs('reviews')+head+stateBlock('external','강의평가는 웹에서 열려요','');
  const q=query.trim(),found=q?courses.filter(c=>c.name.includes(q)||instructors(c).some(n=>n.includes(q))).slice(0,40):mine;
  const list=found.length?'<ul class="review-courses">'+found.map(c=>courseRow(c,summary[subjectId(c.id)])).join('')+'</ul>':
    q?'<p class="board-status">"'+esc(q)+'"에 맞는 과목이 없어요.</p>':'';
  return boardTabs('reviews')+head+'<div class="reviews-layout"><section class="review-find" aria-labelledby="review-find-title"><h2 id="review-find-title" class="section-title">'+(q?'검색 결과':mine.length?mineLabel:'과목 찾기')+'</h2>'+
    '<label class="program-open-search">'+icon('search')+'<span class="sr-only">과목·교수 이름으로 찾기</span><input id="review-q" type="search" autocomplete="off" placeholder="과목·교수 이름" value="'+esc(query)+'"></label>'+
    '<div id="review-results">'+list+'</div></section>'+
    '<section class="review-recent" aria-labelledby="review-recent-title"><h2 id="review-recent-title" class="section-title">최근 강의평</h2>'+
    (status==='loading'?'<p class="board-status" role="status">불러오는 중…</p>':recent.length?'<ul class="review-list">'+recent.map(r=>reviewItem(r,now,true)).join('')+'</ul>':'<p class="board-status">아직 강의평이 없어요.</p>')+'</section></div>';
}
export const reviewResults=({query,courses,mine,summary})=>{
  const q=query.trim(),found=q?courses.filter(c=>c.name.includes(q)||instructors(c).some(n=>n.includes(q))).slice(0,40):mine;
  return found.length?'<ul class="review-courses">'+found.map(c=>courseRow(c,summary[subjectId(c.id)])).join('')+'</ul>':q?'<p class="board-status">"'+esc(q)+'"에 맞는 과목이 없어요.</p>':'';
};

// One course: the average, the most common answer to each question, then every review.
export function coursePage({id,course,data,status,professor='',now=new Date()}){
  if(status==='signed-out')return signInBlock('reviews');
  if(status==='unavailable')return stateBlock('external','강의평가는 웹에서 열려요','');
  if(status==='error')return stateBlock('alert','강의평을 불러오지 못했어요','',button('다시 시도','course-retry','secondary'));
  if(status!=='ready')return '<p class="board-status" role="status">불러오는 중…</p>';
  const name=course?.name||data.reviews[0]?.courseName||'과목',names=[...new Set([...instructors(course),...data.reviews.map(r=>r.professor).filter(Boolean)])];
  // Each professor teaches it their own way, so a chosen professor gets their own average and answers.
  const reviews=professor?data.reviews.filter(r=>r.professor===professor):data.reviews,visible=reviews.filter(r=>!r.hidden||r.mine);
  const shown=visible.filter(r=>!r.hidden),count=shown.length,average=count?Math.round(shown.reduce((n,r)=>n+r.rating,0)/count*10)/10:0;
  const answers=Object.fromEntries(QUESTIONS.map(([key])=>[key,shown.reduce((m,r)=>(r[key]&&(m[r[key]]=(m[r[key]]||0)+1),m),{})]));
  const filter=names.length>1?'<div class="board-views course-professors" role="group" aria-label="교수">'+[['','전체'],...names.map(n=>[n,n])].map(([value,label])=>'<button type="button" class="view-chip" data-action="course-professor" data-value="'+esc(value)+'" aria-pressed="'+(value===professor)+'">'+esc(label)+'</button>').join('')+'</div>':'';
  // Like Everytime, a summary of answers appears once three students have answered.
  const top=count<3?'':QUESTIONS.map(([key,label])=>{const counts=Object.entries(answers[key]||{}).sort((a,b)=>b[1]-a[1]);return counts.length?'<span><small>'+label+'</small> '+esc(counts[0][0])+'</span>':''}).join('');
  return '<header class="course-head"><div class="course-title"><h1 tabindex="-1">'+esc(name)+'</h1>'+(data.reviews.length?link(icon('pencil')+'<span>강의평 쓰기</span>','review-write/'+encodeURIComponent(id),'primary small'):'')+'</div><p class="post-meta">'+[names.join(', '),kindLabel(course?.kind),course?.credits?course.credits+'학점':''].filter(Boolean).map(t=>'<span>'+esc(t)+'</span>').join('')+'</p></header>'+
    filter+(visible.length?'<section class="course-summary" aria-label="강의평 요약"><div class="course-average"><strong>'+average.toFixed(1)+'</strong><span>'+stars(average)+'<small>강의평 '+count+'개'+(professor?' · '+esc(professor):'')+'</small></span></div>'+(top?'<p class="post-meta answer-line">'+top+'</p>':'')+'</section>'+
      '<ul class="review-list">'+visible.map(r=>reviewItem(r,now,false)).join('')+'</ul>':
      stateBlock('star','아직 강의평이 없어요','',link('첫 강의평 쓰기','review-write/'+encodeURIComponent(id),'primary')));
}

// Terms a student could have taken the course in, newest first: 2026-2, 2026-여름, 2026-1, 2025-겨울, 2025-2 …
export function recentTerms(current,count=9){
  const order=['1','여름','2','겨울'];let [year,term]=String(current).split('-');year=Number(year);let i=Math.max(0,order.indexOf(term));
  const out=[];for(let k=0;k<count;k++){out.push(year+'-'+order[i]);if(--i<0){i=3;year--}}
  return out;
}
// A review is usually for a finished term: the newest regular term before this one.
export const defaultReviewTerm=current=>recentTerms(current).slice(1).find(t=>/-(1|2)$/.test(t));
export function reviewForm({id,course,form,terms}){
  const names=instructors(course),invalid=field=>form.field===field?' aria-invalid="true" aria-describedby="review-error"':'';
  const radios=(name,options,value)=>options.map(o=>'<label class="chip-radio"><input type="radio" name="'+name+'" value="'+esc(o)+'" '+(value===o?'checked':'')+'><span>'+esc(o)+'</span></label>').join('');
  return '<form id="review-form" class="compose review-form" novalidate><h1 tabindex="-1" class="compose-title">강의평 쓰기</h1><p class="review-form-course">'+esc(course?.name||form.courseName||'과목')+'</p>'+
    '<fieldset class="star-pick"'+invalid('rating')+'><legend>별점</legend><div class="star-row">'+[1,2,3,4,5].map(n=>'<label class="star-option"><input type="radio" name="rating" value="'+n+'" '+(form.rating===n?'checked':'')+'><span class="star'+(form.rating>=n?' on':'')+'">'+icon('star')+'</span><span class="sr-only">'+n+'점</span></label>').join('')+'</div></fieldset>'+
    '<div class="two-fields"><label class="field"><span>언제 수강했나요?</span><select name="term"'+invalid('term')+'>'+terms.map(t=>'<option value="'+t+'" '+(form.term===t?'selected':'')+'>'+t.replace('-','년 ')+'학기</option>').join('')+'</select></label>'+
    (names.length?'<label class="field"><span>교수</span><select name="professor"'+invalid('answers')+'><option value="">교수 고르기</option>'+names.map(n=>'<option '+(form.professor===n?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>':'')+'</div>'+
    QUESTIONS.map(([key,label,options])=>'<fieldset class="board-pick"><legend>'+label+'</legend><div class="chip-row">'+radios(key,options,form[key])+'</div></fieldset>').join('')+
    '<label class="field"><span>총평</span><textarea id="review-content" name="content" rows="6" placeholder="이 강의에 대한 총평. 인신공격은 신고로 가려져요."'+invalid('content')+'>'+esc(form.content)+'</textarea></label>'+
    '<p class="char-count" id="review-content-count" aria-live="polite">'+reviewCount(form.content)+'</p>'+
    '<p id="review-error" class="form-error" role="alert">'+esc(form.error)+'</p>'+
    '<div class="compose-actions"><button type="submit" class="button primary" '+(form.busy?'disabled':'')+'>'+(form.busy?'올리는 중…':'등록')+'</button></div></form>';
}
