"use strict";

const byId = id => document.getElementById(id);
const game = byId("game");
const heroReward = byId("hero-reward");
const key = "reading-lab-word-quest-v1";
const uuid = () => crypto.randomUUID?.() ?? Date.now().toString(36)+Math.random().toString(36).slice(2);
let profile = {id:uuid(), events:[], sessions:{}};
try { const saved = JSON.parse(localStorage.getItem(key)); if (saved?.id && Array.isArray(saved.events)) profile = saved; } catch {}
const imported = new Map();
const trail = ["Trailhead","Canopy","River","Ruins","Beacon"];
const wildlife = [["Tree frog","🐸"],["Toucan",null],["Butterfly","🦋"],["Jaguar","🐆"],["Toucan",null]];
const titles = ["Scout","Pathfinder","Navigator"];
let grade = 9, step = 0, level = 0, score = 0, current, hinted, answerChosen, recent = [], cleared = [];
const storage = () => {
  try { localStorage.setItem(key,JSON.stringify(profile)); }
  catch { byId("notice").textContent = "Browser storage is unavailable. Export progress before closing this page."; }
};
function element(tag, value, cls) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (cls) node.className = cls;
  return node;
}
function button(value, action) {
  const node = element("button",value);
  node.type = "button";
  node.addEventListener("click",action);
  return node;
}
function shuffle(values) {
  const list = [...values];
  for(let i=list.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [list[i],list[j]] = [list[j],list[i]];
  }
  return list;
}
const wordEvents = (events,g,word) => events.filter(e => e.grade===g && e.word===word);
const mastered = events => {
  const strong = events.filter(e=>e.correct && !e.hinted && e.level>0);
  return new Set(strong.map(e=>e.session)).size>=2 && new Set(strong.map(e=>e.context)).size>=2;
};
function session() {
  const now = Date.now();
  profile.sessions ??= {};
  if (!profile.sessions[grade] || now-profile.sessions[grade].last>30*60*1000)
    profile.sessions[grade] = {id:uuid(),last:now};
  profile.sessions[grade].last = now;
  return profile.sessions[grade].id;
}
function updateRoute() {
  byId("map").replaceChildren(...trail.map((name,i)=>{
    const li=element("li",name,cleared[i]?"lit":i===step?"active":"");
    if(i<step)li.setAttribute("aria-label",name+(cleared[i]?" · signal restored":" · practice again"));
    if (i===step) li.setAttribute("aria-current","step");
    return li;
  }));
}
function encounterScene(icon) {
  const scene = element("span","","encounter-scene");
  scene.setAttribute("aria-hidden","true");
  if (icon) scene.append(element("span",icon,"animal"));
  else {
    const sprite = element("img","","animal");
    sprite.src = "./word-quest-toucan.webp";
    sprite.alt = "";
    scene.append(sprite);
  }
  return scene;
}
function encounter() {
  const [name, icon] = wildlife[step];
  const card = element("div","","encounter");
  card.append(encounterScene(icon),element("span",name+" spotted!","encounter-label"));
  heroReward.replaceChildren(encounterScene(icon),element("span","🎁","reward-gift"));
  return card;
}
function start(g) {
  grade=g; step=0; score=0; recent=[]; cleared=[];
  const independent=profile.events.filter(e=>e.grade===g && !e.hinted).slice(-5);
  level=independent.length>=5?Math.min(2,Math.max(0,independent.at(-1).level+(independent.filter(e=>e.correct).length>=4?1:0))):0;
  for(const val of [9,10]) byId("grade"+val).setAttribute("aria-pressed",String(val===g));
  question(false);
}
function question(focus=true) {
  heroReward.replaceChildren();
  updateRoute();
  if (step>=trail.length) {
    game.replaceChildren(element("p","MISSION COMPLETE","eyebrow"),element("h2",score+" of 5 signals restored"),
      element("p","Missed words return in another mission. You can export your progress below."),
      button("Play another quest",()=>start(grade)));
    game.querySelector("button").focus();
    return;
  }
  const pool=questWords[grade].filter(row=>!recent.includes(row[0]));
  const ranked=shuffle(pool).map(row=>{
    const history=wordEvents(profile.events,grade,row[0]);
    return {row,weight:mastered(history)?20:history.length && !history.at(-1).correct?0:5+Math.min(history.length,5)};
  }).sort((a,b)=>a.weight-b.weight);
  current=ranked[0].row; recent.push(current[0]); hinted=false; answerChosen=false;
  const [word,meaning,gloss,first,second,reason] = current;
  const history=wordEvents(profile.events,grade,word);
  const context=level===0?0:(history.filter(e=>e.context>0).at(-1)?.context===1?2:1);
  const isRoot=level===2 && Boolean(questRoots[word]) && step%2===0;
  const sentence=context===2?second:first;
  const title=element("h2",word);
  title.tabIndex=-1;
  const task=element("p",isRoot?"What does the word part "+questRoots[word][0]+" mean?":"What does this word mean here?");
  const options=element("div","","choices");
  const help=element("div","","hint");
  help.setAttribute("role","status");
  const feedback=element("div","","feedback");
  feedback.setAttribute("role","status");
  const controls=element("div","","actions");
  controls.append(button("Read aloud",()=>{
    if (!("speechSynthesis" in window)) { help.textContent="Read-aloud is unavailable in this browser.";return; }
    window.speechSynthesis.cancel();
    const speech=new SpeechSynthesisUtterance(word+". "+sentence);
    speech.lang="en-US";window.speechSynthesis.speak(speech);
  }),button("Show clue",()=>{if(!answerChosen) hinted=true;help.textContent="Look for where "+reason+".";}),button("Spanish gloss",()=>{
    if(!answerChosen) hinted=true;
    help.textContent="En español: "+gloss+(isRoot?". Word part: "+questRoots[word][1]:"");
  }));
  const distractors=isRoot?shuffle(["after","below","against","many","small","together"]).filter(v=>v!==questRoots[word][1]):
    shuffle(questWords[grade].filter(row=>row!==current).map(row=>row[1]));
  const right=isRoot?questRoots[word][1]:meaning;
  const choices=shuffle([right,...distractors.slice(0,level===0?1:level===1?2:3)]);
  const finish = correct => {
    const event={id:uuid(),word,grade,level,correct,hinted,context,session:session()};
    profile.events.push(event); storage(); cleared[step]=correct; if (correct) score++;
    feedback.replaceChildren(element("strong",correct?"Signal restored!":"Try this word on your next quest."),
      element("p",word+" means "+meaning+". Look for where "+reason+"."));
    updateRoute();
    if (correct) feedback.append(encounter());
    const next=button(step===trail.length-1?"See quest results":"Next trail marker",()=>{
      const last=profile.events.filter(e=>e.grade===grade).slice(-5);
      if (last.length>=5 && last.filter(e=>e.correct&&!e.hinted).length>=4) level=Math.min(2,level+1);
      else if (last.length>=2 && last.slice(-2).every(e=>!e.correct)) level=Math.max(0,level-1);
      step++;question();
    });
    feedback.append(next);next.focus();showMetrics();
  };
  for (const choice of choices) options.append(button(choice,()=>{
    if(answerChosen)return;
    answerChosen=true;
    for(const option of options.children)option.disabled=true;
    if(level!==2 || isRoot || choice!==right) {finish(choice===right);return;}
    const evidence=element("div","","choices");
    evidence.append(element("p","Which clue helped you decide?"));
    const otherClues=shuffle(questWords[grade].filter(row=>row!==current).map(row=>row[5])).slice(0,2);
    for(const label of shuffle([reason,...otherClues]))
      evidence.append(button(label,()=>{if(evidence.dataset.done)return; evidence.dataset.done="yes";for(const n of evidence.querySelectorAll("button"))n.disabled=true;finish(label===reason);}));
    feedback.replaceChildren(evidence);evidence.querySelector("button").focus();
  }));
  game.replaceChildren(element("p",trail[step]+"  ·  "+titles[level]+"  ·  "+(step+1)+"/"+trail.length,"eyebrow"),
    title,element("p",sentence,"passage"),task,controls,help,options,feedback);
  if(focus) title.focus();
}
function download(name,content,type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const link=element("a");link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function reportRows() {
  const learners=imported.size?[...imported.values()]:[profile];
  return [9,10].flatMap(g=>questWords[g].map(([word])=>{
    const per=learners.map(p=>wordEvents(p.events,g,word));const all=per.flat();
    const independent=all.filter(e=>!e.hinted), guided=all.filter(e=>e.hinted);
    const accuracy=list=>list.length?Math.round(100*list.filter(e=>e.correct).length/list.length)+"%":"-";
    return [g,word,all.length,accuracy(independent),independent.length,accuracy(guided),guided.length,per.filter(mastered).length];
  }));
}
const headings=["Grade","Word","Attempts","Independent accuracy","Independent attempts","Hinted accuracy","Hinted attempts","Mastered by"];
const reportPdf = byId("pdf");
function showMetrics() {
  const rows=reportRows().filter(r=>r[2]>0);
  const box=byId("metrics");
  reportPdf.hidden = !rows.length;
  reportPdf.textContent = imported.size ? "Download class report PDF" : "Download progress PDF";
  if(!rows.length){box.replaceChildren(element("p","Results appear after the first answer."));return;}
  const table=element("table");
  const header=table.createTHead().insertRow();
  for(const name of headings){const th=element("th",name);th.scope="col";header.append(th);}
  const body=table.createTBody();
  for(const row of rows){const tr=body.insertRow();for(const value of row)tr.append(element("td",String(value)));}
  box.replaceChildren(element("p",imported.size?"Class view · "+imported.size+" student files":"This browser's results"),table);
}
byId("grade9").onclick=()=>start(9);
byId("grade10").onclick=()=>start(10);
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
const reduceMotion = byId("reduce-motion");
const setMotion = reduced => {
  reduceMotion.checked = reduced;
  document.documentElement.dataset.motion = reduced ? "off" : "on";
};
setMotion(motionPreference.matches);
motionPreference.addEventListener("change", event => setMotion(event.matches));
reduceMotion.onchange = () => setMotion(reduceMotion.checked);
byId("export").onclick=()=>download("word-quest-"+profile.id.slice(0,8)+".json",JSON.stringify({version:1,id:profile.id,events:profile.events}),"application/json");
byId("csv").onclick=()=>download("word-quest-class.csv",headings.join(",")+"\r\n"+reportRows().map(row=>row.join(",")).join("\r\n"),"text/csv");
reportPdf.onclick = async () => {
  const status = byId("pdf-status");
  const rows = reportRows().filter(row => row[2] > 0);
  reportPdf.disabled = true;
  status.textContent = "Preparing your PDF…";
  try {
    await downloadQuestReport(headings, rows, imported.size);
    status.textContent = "PDF ready. Check your downloads.";
  } catch {
    status.textContent = "The PDF could not be created. Please try again.";
  } finally {
    reportPdf.disabled = false;
  }
};
byId("imports").onchange=async event=>{
  let rejected=0;
  for(const file of event.target.files){
    try{
      if(file.size>2_000_000)throw Error();
      const data=JSON.parse(await file.text());
      if(data.version!==1 || typeof data.id!=="string" || data.id.length>100 || !Array.isArray(data.events))throw Error();
      const valid=data.events.filter(e=>e && (e.grade===9||e.grade===10) && questWords[e.grade].some(row=>row[0]===e.word)
        && typeof e.id==="string" && typeof e.session==="string" && typeof e.hinted==="boolean" && typeof e.correct==="boolean"
        && [0,1,2].includes(e.level) && [0,1,2].includes(e.context));
      const previous=imported.get(data.id)?.events??[];
      const unique=new Map([...previous,...valid].map(e=>[e.id,e]));
      imported.set(data.id,{events:[...unique.values()]});
    }catch{rejected++;}
  }
  byId("notice").textContent=imported.size+" "+(imported.size===1?"student file group":"student file groups")+" loaded."+(rejected?" "+rejected+" file(s) could not be read.":"");
  byId("csv").hidden=!imported.size;
  event.target.value="";showMetrics();
};
start(9);showMetrics();
