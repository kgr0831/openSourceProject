import {esc,icon,button,link} from './ui.js';

export const TITLE_MAX=100,CONTENT_MAX=3000,COMMENT_MAX=300;
// The hosted site, where the board lives; a student's PC app has no board server of its own.
export const webBoard='https://3.34.22.56/#board';
// Boards a post is written to, then views that gather posts from all of them.
export const BOARDS=[['free','자유'],['question','질문'],['info','정보'],['freshman','새내기'],['market','장터'],['promo','홍보']];
const VIEWS=[['all','전체'],['hot','HOT'],...BOARDS];
const MY_VIEWS=[['mine','내 글'],['commented','댓글 단 글'],['scraps','스크랩']];
export const boardName=id=>(BOARDS.find(([key])=>key===id)?.[1]||'자유')+'게시판';
export const writableBoard=view=>BOARDS.some(([key])=>key===view)?view:'free';

const kst=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const parts=date=>Object.fromEntries(kst.formatToParts(date).map(p=>[p.type,p.value]));
// Everytime's rules: "방금" under two minutes, "N분 전" within the hour, the time today, the date before; a post shows date and time.
export function postTime(value,now=new Date(),full=false){
  const date=new Date(value),p=parts(date),n=parts(now),minutes=Math.floor((now-date)/60000);
  const day=(p.year!==n.year?p.year.slice(2)+'/':'')+p.month+'/'+p.day,clock=p.hour+':'+p.minute;
  if(full)return day+' '+clock;
  if(minutes<2)return '방금';
  if(minutes<60)return minutes+'분 전';
  return p.year===n.year&&p.month===n.month&&p.day===n.day?clock:day;
}
export const timeTag=(value,now=new Date(),full=false)=>{const p=parts(new Date(value));return '<time datetime="'+esc(new Date(value).toISOString())+'" title="'+p.year+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute+'">'+postTime(value,now,full)+'</time>'};
// Counts show only when there is something to count, like Everytime's list.
const counts=post=>(post.likeCount||post.commentCount)?'<span class="post-counts">'+
  (post.likeCount?'<span class="count-like">'+icon('thumb')+'<span class="sr-only">공감</span>'+post.likeCount+'</span>':'')+
  (post.commentCount?'<span class="count-comment">'+icon('chat')+'<span class="sr-only">댓글</span>'+post.commentCount+'</span>':'')+'</span>':'';
const meta=(post,now,showBoard)=>'<span class="post-meta">'+timeTag(post.createdAt,now)+'<span>익명</span>'+(showBoard?'<span>'+BOARDS.find(([key])=>key===post.board)?.[1]+'</span>':'')+(post.edited?'<span>수정됨</span>':'')+(post.hidden?'<span class="post-hidden">신고로 가려짐</span>':'')+'</span>';

function postRow(post,now,activeId,showBoard){
  return '<li><a class="post-row" href="#post/'+encodeURIComponent(post.id)+'"'+(post.id===activeId?' aria-current="true"':'')+'>'+
    '<strong>'+esc(post.title)+'</strong><span class="post-preview">'+esc(post.content)+'</span><span class="post-foot">'+meta(post,now,showBoard)+counts(post)+'</span></a></li>';
}
export const stateBlock=(art,title,text,action='')=>'<div class="board-state">'+(art?'<span class="board-art" aria-hidden="true">'+icon(art)+'</span>':'')+'<h2>'+title+'</h2>'+(text?'<p>'+text+'</p>':'')+action+'</div>';
export const signInBlock=(what='board')=>what==='reviews'?stateBlock('star','숭실대 학생끼리 보는 강의평가','',button('숭실대 계정으로 로그인','board-login','primary')):
  stateBlock('board','숭실대 학생끼리 쓰는 익명 게시판','',button('숭실대 계정으로 로그인','board-login','primary'));
// 게시판 | 강의평가, the two halves of the tab.
export const boardTabs=active=>'<nav class="hub-tabs board-tabs" aria-label="게시판 메뉴">'+[['board','게시판','board'],['reviews','강의평가','star']].map(([route,label,name])=>'<a href="#'+route+'" '+(route===active?'aria-current="page"':'')+'>'+icon(name)+label+'</a>').join('')+'</nav>';

// Left pane on PC, the whole screen on a phone. Only the list screen's heading is the page's h1.
export const boardOpen=board=>!['signed-out','unavailable'].includes(board.status);
export function boardList({board,activeId,route,view='all',query='',searchOpen=false,now=new Date()}){
  const h=route==='board'?'h1':'h2',open=boardOpen(board);
  const chip=([key,label])=>'<button type="button" class="view-chip" data-action="board-view" data-value="'+key+'" aria-pressed="'+(key===view)+'">'+label+'</button>';
  const head='<div class="board-head"><'+h+' tabindex="-1">게시판</'+h+'>'+(open?'<div class="board-head-actions">'+
    button(icon('search'),'board-search','icon-button','aria-label="글 검색" aria-expanded="'+searchOpen+'" aria-controls="board-search"')+link(icon('pencil')+'<span>글 쓰기</span>','write','secondary small')+'</div>':'')+'</div>';
  const filters=open?'<div class="board-filters">'+
    (searchOpen||query?'<form id="board-search" class="board-search" role="search"><label class="sr-only" for="board-q">글 검색</label><input id="board-q" type="search" autocomplete="off" placeholder="두 글자 이상" value="'+esc(query)+'">'+
      (query?button(icon('close'),'board-search-clear','icon-button','aria-label="검색 지우기"'):'<button type="submit" class="button secondary small">검색</button>')+'</form>':'')+
    '<div class="board-views" role="group" aria-label="게시판 고르기">'+VIEWS.map(chip).join('')+'<span class="view-gap" aria-hidden="true"></span>'+MY_VIEWS.map(chip).join('')+'</div></div>':'';
  return '<section class="board-list" aria-label="글 목록">'+boardTabs('board')+head+filters+'<div class="board-items">'+boardItems({board,activeId,view,query,now})+'</div></section>';
}
// The part that changes when posts arrive, so it can be replaced without touching the heading or the form beside it.
export function boardItems({board,activeId,view='all',query='',now=new Date()}){
  const showBoard=!BOARDS.some(([key])=>key===view);
  let body;
  if(board.status==='signed-out')body=signInBlock();
  else if(board.status==='unavailable')body=stateBlock('external','게시판은 웹에서 열려요','','<a class="button primary" href="'+webBoard+'" target="_blank" rel="noopener noreferrer">'+icon('external')+'<span>웹 게시판 열기</span></a>');
  else if(board.status==='error')body=stateBlock('alert','글을 불러오지 못했어요',esc(board.error),button('다시 시도','board-retry','secondary'));
  else if(board.status==='ready'&&!board.posts.length)body=query?stateBlock('search','"'+esc(query)+'" 검색 결과가 없어요',''):
    view==='hot'?stateBlock('thumb','아직 HOT 글이 없어요','공감 10개를 받은 글이 여기에 모여요.'):
    MY_VIEWS.some(([key])=>key===view)?stateBlock('',{mine:'아직 쓴 글이 없어요',commented:'아직 댓글 단 글이 없어요',scraps:'스크랩한 글이 없어요'}[view],''):
    stateBlock('','아직 글이 없어요','',link('첫 글 쓰기','write','primary'));
  else if(board.status==='ready')body='<ul class="post-list">'+board.posts.map(p=>postRow(p,now,activeId,showBoard)).join('')+'</ul>'+
    (board.more?button(board.busy?'불러오는 중…':'더 보기','board-more','quiet board-more',board.busy?'disabled':''):'');
  else body='<p class="board-status" role="status">글을 불러오는 중…</p>';
  return body+(board.status==='ready'?link(icon('pencil')+'<span>글 쓰기</span>','write','primary board-fab'):'');
}

function commentItem(c,now){
  if(c.removed)return '<li class="comment'+(c.parentId?' reply':'')+'"><p class="comment-removed">삭제된 댓글이에요</p></li>';
  const actions=(!c.parentId?'<button type="button" class="comment-action" data-action="comment-reply" data-id="'+esc(c.id)+'" data-author="'+esc(c.author)+'">답글</button>':'')+
    (c.mine?'<button type="button" class="comment-action" data-action="comment-delete" data-id="'+esc(c.id)+'">삭제</button>':'');
  return '<li class="comment'+(c.parentId?' reply':'')+'"><div class="comment-head"><strong'+(c.author==='익명(글쓴이)'?' class="writer"':'')+'>'+esc(c.author)+'</strong><span class="comment-actions">'+actions+'</span></div>'+
    '<p class="comment-text">'+esc(c.content)+'</p>'+timeTag(c.createdAt,now,true)+'</li>';
}
export function postView({post,comment={text:'',reply:null,busy:false,error:''},now=new Date()}){
  if(post.status==='missing')return stateBlock('board','글을 찾을 수 없어요','삭제됐거나 신고로 가려진 글이에요.',link('목록으로','board','secondary'));
  if(post.status==='error')return stateBlock('alert','글을 불러오지 못했어요',esc(post.error),button('다시 시도','post-retry','secondary'));
  if(post.status!=='ready')return '<p class="board-status" role="status">글을 불러오는 중…</p>';
  const p=post.data,comments=p.comments||[];
  const items=p.mine?'<a class="menu-item" href="#write/'+encodeURIComponent(p.id)+'">'+icon('pencil')+'<span>수정</span></a><button type="button" class="menu-item danger" data-action="post-delete">'+icon('trash')+'<span>삭제</span></button>':
    '<button type="button" class="menu-item" data-action="post-report">'+icon('flag')+'<span>신고</span></button>';
  const like=p.mine?'<span class="post-action like" aria-label="공감 '+p.likeCount+'개">'+icon('thumb')+'<span>공감 '+p.likeCount+'</span></span>':
    '<button type="button" class="post-action like" data-action="post-like" aria-pressed="'+Boolean(p.liked)+'" '+(p.liked?'disabled':'')+'>'+icon('thumb')+'<span>공감 '+p.likeCount+'</span></button>';
  return '<article class="post-detail"><div class="post-author"><span class="post-avatar" aria-hidden="true">'+icon('user')+'</span><span class="post-who"><strong>익명</strong><span class="post-meta">'+timeTag(p.createdAt,now,true)+(p.edited?'<span>수정됨</span>':'')+'</span></span>'+
    '<details class="post-menu"><summary class="icon-button" aria-label="글 메뉴">'+icon('more')+'</summary><div class="menu">'+items+'</div></details></div>'+
    (p.hidden?'<p class="post-notice" role="note">신고가 쌓여 다른 학생에게는 가려졌어요.</p>':'')+
    '<button type="button" class="post-board" data-action="board-view" data-value="'+esc(p.board)+'">'+boardName(p.board)+'</button>'+
    '<h1 tabindex="-1">'+esc(p.title)+'</h1><div class="post-content">'+esc(p.content)+'</div>'+
    '<div class="post-actions">'+like+(p.mine?'<span class="post-action scrap" aria-label="스크랩 '+(p.scrapCount||0)+'개">'+icon('bookmark')+'<span>스크랩 '+(p.scrapCount||0)+'</span></span>':'<button type="button" class="post-action scrap" data-action="post-scrap" aria-pressed="'+Boolean(p.scrapped)+'">'+icon('bookmark')+'<span>스크랩 '+(p.scrapCount||0)+'</span></button>')+'</div></article>'+
    '<section class="comments" aria-labelledby="comments-title"><h2 id="comments-title" class="comments-title">댓글 '+comments.filter(c=>!c.removed).length+'</h2>'+
    (comments.length?'<ul class="comment-list">'+comments.map(c=>commentItem(c,now)).join('')+'</ul>':'')+'</section>'+
    '<form id="comment-form" class="comment-form" novalidate>'+(comment.reply?'<p class="comment-reply-to"><span>'+esc(comment.reply.author)+'에게 답글</span>'+button(icon('close'),'comment-reply-cancel','icon-button','aria-label="답글 취소"')+'</p>':'')+
    '<div class="comment-row"><label class="sr-only" for="comment-input">'+(comment.reply?'답글':'댓글')+'</label><textarea id="comment-input" rows="1" placeholder="'+(comment.reply?'답글을 입력하세요':'댓글을 입력하세요')+'"'+(comment.error?' aria-invalid="true" aria-describedby="comment-error"':'')+'>'+esc(comment.text)+'</textarea>'+
    '<button type="submit" class="icon-button comment-send" aria-label="'+(comment.reply?'답글':'댓글')+' 등록" '+(comment.busy?'disabled':'')+'>'+icon('send')+'</button></div>'+
    '<p id="comment-error" class="form-error" role="alert">'+esc(comment.error)+'</p></form>';
}

export const counter=(length,max)=>length<max*.8?'':length>max?(length-max)+'자 넘었어요':(max-length)+'자 남았어요';
export function composeView({compose,route}){
  const h=route==='write'?'h1':'h2',editing=Boolean(compose.id);
  const invalid=field=>compose.field===field?' aria-invalid="true" aria-describedby="post-error"':'';
  const boards=editing?'':'<fieldset class="board-pick"><legend>게시판</legend><div class="chip-row">'+BOARDS.map(([key,label])=>'<label class="chip-radio"><input type="radio" name="board" value="'+key+'" '+(compose.board===key?'checked':'')+'><span>'+label+'</span></label>').join('')+'</div></fieldset>';
  return '<form id="post-form" class="compose" novalidate><'+h+' tabindex="-1" class="compose-title">'+(editing?'글 수정':'글 쓰기')+'</'+h+'>'+boards+
    '<label class="field"><span>제목</span><input id="post-title" name="title" autocomplete="off" value="'+esc(compose.title)+'"'+invalid('title')+'></label>'+
    '<p class="char-count" id="post-title-count" aria-live="polite">'+counter(compose.title.length,TITLE_MAX)+'</p>'+
    '<label class="field"><span>내용</span><textarea id="post-content" name="content" rows="10" placeholder="익명으로 올라가요. 이름·학번·연락처는 쓰지 마세요."'+invalid('content')+'>'+esc(compose.content)+'</textarea></label>'+
    '<p class="char-count" id="post-content-count" aria-live="polite">'+counter(compose.content.length,CONTENT_MAX)+'</p>'+
    '<p id="post-error" class="form-error" role="alert">'+esc(compose.error)+'</p>'+
    '<div class="compose-actions"><button type="submit" class="button primary" '+(compose.busy?'disabled':'')+'>'+(compose.busy?'올리는 중…':editing?'수정':'올리기')+'</button></div></form>';
}
