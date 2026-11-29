// 학점계산기: Soongsil's 4.5 scale. P/NP count toward credits (P) but not the average; F counts in the average but earns nothing.
export const GRADES=[['A+',4.5],['A0',4],['B+',3.5],['B0',3],['C+',2.5],['C0',2],['D+',1.5],['D0',1],['F',0],['P',null],['NP',null]];
export const CREDIT_CHOICES=[0.5,1,2,3,4];
const point=grade=>GRADES.find(([g])=>g===grade)?.[1];
const round2=n=>Math.round(n*100)/100;

function average(courses){
  const graded=courses.filter(c=>point(c.grade)!==undefined&&point(c.grade)!==null&&c.credits>0);
  const credits=graded.reduce((sum,c)=>sum+c.credits,0);
  return credits?round2(graded.reduce((sum,c)=>sum+c.credits*point(c.grade),0)/credits):null;
}
const earned=courses=>courses.filter(c=>c.grade&&c.grade!=='F'&&c.grade!=='NP').reduce((sum,c)=>sum+(c.credits||0),0);

export function gpaSummary(semesters){
  const all=semesters.flatMap(s=>s.courses);
  return {gpa:average(all),majorGpa:average(all.filter(c=>c.major)),credits:earned(all),
    semesters:semesters.map(s=>({id:s.id,label:s.label,gpa:average(s.courses),credits:earned(s.courses)}))};
}

const key='ssu-gpa-v1';
let seq=0;
export const newId=()=>Date.now().toString(36)+(seq++).toString(36);
export const blankCourse=()=>({id:newId(),name:'',credits:3,grade:'',major:false});
// Stored as plain JSON in this browser; anything unreadable starts a fresh first semester instead of failing.
export function loadGpa(storage){
  try{
    const data=JSON.parse(storage.getItem(key));
    if(Array.isArray(data?.semesters)&&data.semesters.length&&data.semesters.every(s=>typeof s.label==='string'&&Array.isArray(s.courses)))
      return {active:data.semesters.some(s=>s.id===data.active)?data.active:data.semesters[0].id,semesters:data.semesters.map(s=>({id:String(s.id),label:s.label.slice(0,20),
        courses:s.courses.slice(0,30).map(c=>({id:String(c.id||newId()),name:String(c.name||'').slice(0,60),credits:CREDIT_CHOICES.includes(Number(c.credits))?Number(c.credits):3,grade:GRADES.some(([g])=>g===c.grade)?c.grade:'',major:Boolean(c.major)}))}))};
  }catch{}
  const first={id:newId(),label:'1학년 1학기',courses:[blankCourse()]};
  return {active:first.id,semesters:[first]};
}
export function saveGpa(storage,data){try{storage.setItem(key,JSON.stringify(data));return true}catch{return false}}
// The label after the last one: 1학년 1학기 → 1학년 2학기 → 2학년 1학기 …
export function nextSemesterLabel(label){
  const m=/^(\d)학년 (\d)학기$/.exec(label||'');
  if(!m)return '새 학기';
  return m[2]==='1'?m[1]+'학년 2학기':(Number(m[1])+1)+'학년 1학기';
}
