import {esc,icon,button} from './ui.js';
import {GRADES,CREDIT_CHOICES,gpaSummary} from './gpa.mjs';

const value=n=>n===null?'-':n.toFixed(2);
// The three numbers first, then one semester's courses as rows; each semester tab carries its own average.
export function gpaView({data,canImport}){
  const sum=gpaSummary(data.semesters),active=data.semesters.find(s=>s.id===data.active)||data.semesters[0];
  const tile=(label,v,sub,strong)=>'<div class="gpa-tile"><span>'+label+'</span><strong'+(strong?' class="accent"':'')+'>'+v+'</strong>'+(sub?'<small>'+sub+'</small>':'')+'</div>';
  const tabs='<div class="gpa-terms" role="group" aria-label="학기">'+sum.semesters.map(s=>'<button type="button" class="view-chip gpa-term" data-action="gpa-term" data-value="'+esc(s.id)+'" aria-pressed="'+(s.id===active.id)+'"><span>'+esc(s.label)+'</span><small>'+value(s.gpa)+'</small></button>').join('')+
    button(icon('plus'),'gpa-add-term','icon-button','aria-label="학기 추가"')+'</div>';
  const row=c=>'<li class="gpa-row" data-id="'+esc(c.id)+'">'+
    '<label class="gpa-name"><span class="sr-only">과목명</span><input data-gpa="name" value="'+esc(c.name)+'" placeholder="과목명" autocomplete="off"></label>'+
    '<label><span class="sr-only">학점</span><select data-gpa="credits">'+CREDIT_CHOICES.map(n=>'<option value="'+n+'" '+(c.credits===n?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'+
    '<label><span class="sr-only">성적</span><select data-gpa="grade"><option value="">성적</option>'+GRADES.map(([g,p])=>'<option value="'+g+'" '+(c.grade===g?'selected':'')+'>'+g+(p===null?' (평점 제외)':'')+'</option>').join('')+'</select></label>'+
    '<label class="gpa-major"><input type="checkbox" data-gpa="major" '+(c.major?'checked':'')+'><span>전공</span></label>'+
    button(icon('close'),'gpa-remove','icon-button','aria-label="'+esc(c.name||'이 과목')+' 지우기"')+'</li>';
  return '<div class="gpa-page"><div class="board-head"><h1 tabindex="-1">학점계산기</h1></div>'+
    '<section class="gpa-tiles" aria-label="평점 요약">'+tile('전체 평점',value(sum.gpa),'/ 4.5',true)+tile('전공 평점',value(sum.majorGpa),'/ 4.5')+tile('취득 학점',String(sum.credits),'학점')+'</section>'+
    tabs+'<section class="gpa-sheet" aria-label="'+esc(active.label)+' 과목"><div class="gpa-sheet-head"><input class="gpa-label" data-gpa-term="label" value="'+esc(active.label)+'" aria-label="학기 이름">'+
    (data.semesters.length>1?button('학기 삭제','gpa-remove-term','quiet small'):'')+'</div>'+
    '<div class="gpa-row gpa-head" aria-hidden="true"><span>과목</span><span>학점</span><span>성적</span><span>전공</span><span></span></div>'+
    '<ul class="gpa-rows">'+active.courses.map(row).join('')+'</ul>'+
    '<div class="gpa-tools">'+button(icon('plus')+'<span>과목 추가</span>','gpa-add','secondary small')+(canImport?button(icon('build')+'<span>내 시간표에서 불러오기</span>','gpa-import','secondary small'):'')+'</div></section>'+
    '</div>';
}
export {value as gpaValue};
