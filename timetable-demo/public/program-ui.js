import {esc,heading,field,button,link,icon} from './ui.js';
import {visibleProgramRecommendations,programEvidenceLabels,koreanProgramDate} from './program-model.mjs';

// Open programs straight from the school's list, no AI: soonest deadline first, filtered by what is typed.
const deadline=date=>/^\d{4}-\d{2}-\d{2}$/.test(date||'')?date.slice(5,7)+'/'+date.slice(8)+' 마감':'마감일 원문 확인';
export function programOpenResults({open,limit=20}){
  const found=open?.programs||[];
  if(!found.length)return '<p class="program-status">'+(open?.query?'"'+esc(open.query)+'"에 맞는 모집 중 프로그램이 없어요.':'지금 모집 중인 프로그램이 없어요.')+'</p>';
  return '<ul class="program-open-list">'+found.slice(0,limit).map(p=>'<li><a class="program-open-row" href="'+esc(p.sourceUrl)+'" target="_blank" rel="noopener noreferrer"><strong>'+esc(p.title)+'</strong><span class="post-meta">'+[p.department,p.category].filter(Boolean).map(t=>'<span>'+esc(t)+'</span>').join('')+'</span><span class="program-deadline">'+deadline(p.applicationEndDate)+icon('external')+'</span></a></li>').join('')+'</ul>'+
    (found.length>limit?button('더 보기 ('+(found.length-limit)+')','program-open-more','quiet'):'');
}
export function programOpenList(options){
  if(!options.open?.ready||!options.open.programs.length&&!options.open.query)return '';
  return '<section class="program-open" aria-labelledby="program-open-title"><div class="program-open-head"><h2 id="program-open-title">'+(options.open.query?'"'+esc(options.open.query)+'" 관련 모집 중':'지금 모집 중')+'</h2><span>'+options.open.programs.length+'건</span></div>'+
    '<label class="program-open-search">'+icon('search')+'<span class="sr-only">희망 진로나 관심 분야로 찾기</span><input id="program-open-search" type="search" autocomplete="off" placeholder="희망 진로나 관심 분야 (예: 데이터 분석)" value="'+esc(options.query||'')+'"></label>'+
    '<div id="program-open-results">'+programOpenResults(options)+'</div></section>';
}

export function programView({goal,busy,loading,meta,error,list,includeUpcoming,storageError,open,openQuery,openLimit}){
  const recommendations=visibleProgramRecommendations(list,meta),stale=list&&(!meta?.ready||list.dataVersion!==meta?.dataVersion||list.asOfDate!==koreanProgramDate());
  const disabled=busy||loading||!meta?.ready||!!storageError;
  const status=error||meta?.message||(loading?'비교과 모집 정보를 확인하고 있어요.':'비교과 모집 정보를 불러와 주세요.');
  const cards=recommendations.map(p=>'<article class="program-card card"><div class="program-badges"><span class="chip">'+(p.status==='upcoming'?'모집 예정':'모집 중')+'</span><span class="chip">'+esc(p.category||'비교과 프로그램')+'</span></div><h2>'+esc(p.title)+'</h2><p class="program-department">'+esc(p.department)+'</p><p class="program-reason">'+esc(p.reason)+'</p><dl class="program-facts"><dt>신청기간</dt><dd>'+esc(p.applicationStartDate)+' ~ '+esc(p.applicationEndDate)+'</dd><dt>활동기간</dt><dd>'+esc(p.activityPeriod||'원문 확인 필요')+'</dd></dl><small>'+esc(programEvidenceLabels[p.evidenceType])+' · '+(p.relevance==='high'?'진로 관련성 높음':'진로 관련성 보통')+'</small><details><summary>프로그램 설명·신청대상</summary><p>'+esc(p.description||'공개 상세 설명을 확보하지 못해 제목과 운영부서를 기준으로 추천했어요.')+'</p><p>신청대상: '+esc(p.target||'원문 확인 필요')+'</p>'+(p.targetDetails?'<p>'+esc(p.targetDetails)+'</p>':'')+'<p>신청 자격과 정확한 일시·여석은 학교에서 확인해 주세요.</p></details><div class="program-card-actions"><a class="button secondary" href="'+esc(p.sourceUrl)+'" target="_blank" rel="noopener noreferrer">학교 원문 보기</a><a class="button primary" href="'+esc(p.applicationUrl)+'" target="_blank" rel="noopener noreferrer">'+(p.status==='upcoming'?'학교에서 모집 확인':'학교에서 신청하기')+'</a></div></article>').join('');
  const results=list?'<section class="program-results" aria-label="비교과 추천 결과"><div class="program-result-heading"><h2>추천 프로그램</h2><p>희망 진로: '+esc(list.goal)+'</p><small>검색 대상 '+Number(list.searchedProgramCount||0)+'건 · 관련 후보 '+Number(list.evaluatedProgramCount||0)+'건 검토</small></div>'+(stale?'<p class="program-status" role="status">저장된 추천의 모집 정보가 변경되었어요. 다시 검색해 주세요.</p>':cards?'<div class="program-grid">'+cards+'</div>':'<p class="program-status">관련 프로그램을 찾지 못했어요. 모집 예정 프로그램을 포함하거나 진로를 다르게 입력해 보세요.</p>')+'</section>':'';
  return heading('진로에 맞는 비교과 찾기')+programOpenList({open,query:openQuery,limit:openLimit})+
    '<section class="card program-search" aria-label="비교과 진로 검색">'+field('희망 진로','<textarea id="program-goal" maxlength="400" '+(busy?'disabled':'')+' placeholder="예: AI 개발자로 성장하고 싶어요">'+esc(goal)+'</textarea>')+
    '<label class="program-option"><input type="checkbox" id="program-upcoming" '+(includeUpcoming?'checked ':'')+(busy?'disabled':'')+'> 모집 예정 프로그램도 포함</label><div class="program-search-actions">'+button(busy?'관련 프로그램을 찾는 중…':'비교과 프로그램 추천받기','program-evaluate','primary',disabled?'disabled':'')+button('모집 정보 새로고침','program-refresh','secondary',busy||loading?'disabled':'')+'</div><p class="program-status" role="status">'+esc(status)+'</p>'+(meta?.ready?'<small>모집 중 '+meta.openCount+'건 · 모집 예정 '+meta.upcomingCount+'건 · 정보 확인 '+esc(meta.collectedAt?.slice(0,16).replace('T',' '))+'</small>':'')+
    '<p class="program-help">진로와 공개된 프로그램 정보만 AI에 전달해요. 추천만으로 신청되거나 시간표에 추가되지는 않아요.</p>'+link('Codex 연결 관리','ai')+'</section>'+
    (storageError?'<p role="alert">'+esc(storageError)+'</p>':'')+((list||storageError)?button('저장된 비교과 추천 지우기','program-clear','quiet',busy?'disabled':''):'')+results;
}
