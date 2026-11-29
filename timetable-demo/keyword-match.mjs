// Recommendations without AI: the words of a career goal, matched against course and program texts.
// The PC app with Codex connected still uses AI; this is what the hosted site and an unconnected PC use.
import {retrieveCareerCourses} from './career-data.mjs';
import {retrievePrograms} from './programs.mjs';

const filler = new Set(['되고', '싶어요', '싶다', '싶은', '싶습니다', '하고', '하는', '관련', '분야', '진로', '직업', '일을', '저는', '나는', '제가', '그리고', '또는', '같은', '위한', '위해', '공부', '관심', '있어요', '있는', '대한', '많은', '좋은', '전문']);
const particle = /(으로|에서|이랑|이며|이고|에게|은|는|이|가|을|를|의|에|와|과|로|도)$/u;
const jobWords = {디자이너: '디자인', 프로그래머: '프로그래밍', 엔지니어: '공학', 매니저: '관리', 마케터: '마케팅', 컨설턴트: '컨설팅'};
const normalize = value => String(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// "데이터 분석가가 되고 싶어요" → 데이터, 분석가, 분석. Particles and filler go; 개발자 also searches 개발.
export function goalKeywords(goal) {
  const words = String(goal || '').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const out = new Set();
  for (const raw of words) {
    const word = raw.length > 2 ? raw.replace(particle, '') : raw;
    if (word.length < 2 || filler.has(word) || filler.has(raw)) continue;
    out.add(word);
    if (jobWords[word]) out.add(jobWords[word]);
    else if (word.length >= 3 && /[자원가사]$/u.test(word)) out.add(word.slice(0, -1));
  }
  return [...out].slice(0, 12);
}

// 이/가 by the last syllable's final consonant; words that are not Hangul read as letters, which end in a vowel.
const subject = word => { const code = word.charCodeAt(word.length - 1) - 0xac00; return code >= 0 && code < 11172 && code % 28 ? '이' : '가'; };
const listed = words => { const shown = words.slice(0, 3); return shown.join('·') + subject(shown.at(-1)); };
// A course found by its name is a strong match; one found only in its description is a possible one.
export function careerByKeywords(body, scheduler) {
  if (typeof body?.goal !== 'string' || !body.goal.trim() || body.goal.length > 400) throw new Error('희망 진로를 1~400자로 입력해 주세요.');
  const keywords = goalKeywords(body.goal);
  if (!keywords.length) throw new Error('희망 진로를 단어로 입력해 주세요. 예: 데이터 분석, 정보보안, UX 디자인');
  const term = body.term ?? scheduler.defaultRequest.term, department = body.department ?? scheduler.defaultRequest.department;
  const courses = retrieveCareerCourses(scheduler.careerCatalog, keywords, 40);
  const evaluations = courses.map(course => {
    const inName = keywords.filter(k => normalize(course.name).includes(k));
    const inText = keywords.filter(k => normalize(course.description).includes(k));
    return {courseId: course.id, relevance: inName.length ? 'high' : 'medium',
      reason: inName.length ? '과목명에 ' + listed(inName) + ' 들어 있어요.' : '과목 설명에 ' + listed(inText.length ? inText : keywords) + ' 나와요.'};
  });
  return {evaluations, courses, goal: body.goal.trim(), term, department, catalogVersion: scheduler.catalogVersion, careerDataVersion: scheduler.careerDataVersion,
    source: 'course-evidence-keywords', model: '키워드 검색', keywords, searchedCourseCount: scheduler.careerCatalog.length, evaluatedCourseCount: courses.length,
    notice: '입력한 단어가 과목명이나 공식 과목 설명에 나오는 과목이에요. 수강 자격과 개설 여부는 학교에서 확인해 주세요.'};
}

// Open programs whose title, department, type or description mention the goal's words, best match first.
export function programsByKeywords(programs, goal) {
  const keywords = goalKeywords(goal);
  return keywords.length ? retrievePrograms(programs, keywords) : [];
}
