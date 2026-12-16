"use strict";

const main = document.querySelector("main");
const drills = [
  {title:"Multi-select essentials", description:"Find every answer the question asks for and check each one against the text."},
  {title:"Evidence and inference", description:"Pick details that explain an inference, especially when other details are true but irrelevant."},
  {title:"Words and comparisons", description:"Use context and comparison to explain what a writer means and how the writer shows it."}
];
let storageAvailable = true;
function createLibrary(grade, formSources, drillSource, descriptions, resources) {
  const forms = formSources.map(parseForm);
  const drillPassages = addDrillCoaching(parseForm(drillSource));
  const targets = parseTargeted(window.targetedSources[grade]);
  const {bank, earlierPassages, legacyBank, multi, original} = practiceLibraries(grade,targets,drillPassages);
  const activities = Object.fromEntries([
    ...forms.map((passages,i) => ["exam-"+(i+1), {title:"Practice Exam "+(i+1),
      description:descriptions[i] ?? "Correct answers raise the challenge. Missed answers lower it when suitable questions remain.",
      passages, total:40, mode:i === 4 ? "adaptive" : "fixed"}]),
    ...drillPassages.map((passage,i) => ["drill-"+(i+1), {...drills[i], passages:[passage],
      total:passage.items.length, mode:"drill"}]),
    ...multi.map(passage => ["multi-"+passage.id, {title:passage.title, description:passage.genre,
      passages:[passage], total:passage.items.length, mode:"drill", section:"multi-select"}]),
    ...levelingPaths.flatMap(path => path.starts.map(start => [start.id, {
      ...start, title:start.label, description:path.description, mode:"leveling",
      section:"leveling", total:levelingRounds*questionsPerRound
    }])),
    ...bank.flat().map(passage => [passage.id,{
      title:passage.title, description:stageDescriptions[passage.stage], passages:[passage],
      total:passage.items.length, mode:"drill", section:bankId(passage.stage), stage:passage.stage
    }]),
    ...targets.map(passage=>[passage.id,{title:passage.title,
      description:targetedNames[grade][passage.benchmark], passages:[passage],
      total:passage.items.length, mode:"drill", targeted:true}])
  ]);
  const items = Object.fromEntries([...forms.flat(), ...drillPassages, ...targets, ...original, ...earlierPassages, ...bank.flat()]
    .flatMap(passage => passage.items.map(item => [item.id, {...item, passage}])));
  for (const passage of legacyBank.flat()) {
    passage.items.forEach(item => { items[item.id].stage = passage.stage; });
  }
  const storageKey = "reading-lab-grade-"+grade+"-v1";
  let saved = {};
  try {
    const existing = JSON.parse(localStorage.getItem(storageKey));
    if (existing && typeof existing === "object" && !Array.isArray(existing)) saved = existing;
  } catch { storageAvailable = false; }
  return {grade, activities, items, storageKey, saved, resources, targets, bank, legacyBank};
}
const libraries = {
  9:createLibrary(9, window.readingForms, window.readingDrills, [
    "Start with a literary excerpt, a poem, two articles, and paired texts.",
    "Read about hidden contributions, public spaces, and evidence behind decisions.",
    "Read across fiction, poetry, and arguments about how communities solve problems.",
    "Study how authors use details, examples, and comparisons to make a point."
  ], [
    ["Grade 9 sample items and key","https://flfast.org/content/contentresources/en/2025_FAST_9R_Answer%20Key_CBT.pdf"],
    ["Grade 9 released test guide","https://flfast.org/content/contentresources/en/2025%20Test%20Release%20Support%20Document%20Practice%20Test%20Reading%20Grade%209_508.pdf"],
    ["Willa Cather source text","https://www.gutenberg.org/ebooks/25586"]
  ]),
  10:createLibrary(10, window.readingForms10, window.readingDrills10, [
    "Analyze shifts in perspective and compare arguments about how to measure change.",
    "Read about preservation, scientific evidence, and difficult public choices.",
    "Follow how writers use structure and competing evidence to complicate an idea.",
    "Compare how authors build meaning through imagery, rhetoric, and evidence."
  ], [
    ["Grade 10 sample items and key","https://flfast.org/content/contentresources/en/2025_FAST_10R_Answer%20Key_CBT_508.pdf"],
    ["Grade 10 released test guide","https://flfast.org/content/contentresources/en/2024%20Test%20Release%20Support%20Document_FINAL_508.pdf"],
    ["Hannah Flagg Gould source text","https://www.gutenberg.org/ebooks/11432"]
  ])
};
let library, activities, allItems, saved;
let reviewFilter = "all";
let place = {id:null, screen:"home"};
let readPosition = {id:null, top:0};

function save() {
  if (place.id && saved?.[place.id]) saved[place.id].updatedAt = new Date().toISOString();
  try { localStorage.setItem(library.storageKey, JSON.stringify(saved)); }
  catch { storageAvailable = false; }
  if (place.id && saved?.[place.id]) {
    window.ReadingLabBackend?.record(progressSnapshot(library.grade,place.id,saved[place.id]));
  }
}
function routeLink(id = "") {
  return library.grade === 9 ? "#"+id : "#grade-10"+(id ? "/"+id : "");
}
function libraryLink(activity) {
  return routeLink(activity.section ?? (activity.targeted ? "targeted" : activity.mode === "drill" ? "practice" : "exams"));
}
function escape(value) {
  return String(value).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
}
function link(text, href, extra = "", label = "") {
  return '<a class="btn '+extra+'" href="'+href+'"'+(label ? ' aria-label="'+escape(label)+'"' : '')+'>'+text+'</a>';
}
function button(text, action, extra = "") {
  return '<button class="btn '+extra+'" data-action="'+action+'">'+text+'</button>';
}
function setMain(html, focus = true) {
  main.innerHTML = html;
  if (focus) main.querySelector("h1")?.focus({preventScroll:true});
}
function home(anchor) {
  const card = (id, i) => {
    const a = activities[id], run = saved[id];
    const tag = a.mode === "adaptive" ? "Adaptive · 40 questions" : a.mode === "fixed" ? a.total+" questions" : a.total+" questions · instant feedback";
    const status = run?.done ? "Completed · "+score(run)+"/"+a.total : run ? "In progress · "+answeredCount(run)+"/"+a.total+" answered" : "";
    const cta = run?.done ? "View results" : run ? "Resume" : a.mode === "drill" ? "Start set" : "Open exam";
    return '<article class="card '+(a.mode === "adaptive" ? "adaptive" : "")+'"><span class="chip '+(a.mode === "adaptive" ? "mint" : "")+'">'+tag+'</span><h3>'+a.title+'</h3><p>'+a.description+'</p>'+
      (status ? '<span class="status">'+status+'</span>' : '')+link(cta,routeLink(id),i === 0 && a.mode === "drill" ? "" : "light")+'</article>';
  };
  const ids = Object.keys(activities);
  const pathCards = levelingPaths.map(path => `<article class="card leveling-card">
    <h3>${path.title}</h3><p>${path.description}</p>
    <div class="level-starts">${path.starts.map(({id,label}) => {
      const run = saved[id];
      const action = run?.done ? "Results" : run ? "Resume" : "Start";
      return link(action+" "+label,routeLink(id),"light");
    }).join("")}</div></article>`).join("");
  setMain(`
    <section class="hero" aria-labelledby="home-title">
      <div><div class="eyebrow">Grade ${library.grade} · ELA Reading</div>
      <h1 id="home-title" tabindex="-1">Read closely.<br><em>Choose wisely.</em></h1>
      <p>Practice the skills behind Florida FAST Reading, learn how to choose more than one correct answer, and work through five full-length practice exams with instant feedback.</p>
      <div class="actions">${link("Choose a leveling path",routeLink("leveling"),"green")}${link("Multi-select practice",routeLink("multi-select"),"ghost")}${link("Browse exams",routeLink("exams"),"ghost")}</div></div>
      <aside class="sample" aria-label="Example of checking a multi-select answer"><span class="chip">Multi-select</span>
      <strong>Which two details support the claim?</strong>
      <div class="selected">✓ A detail that explains why</div><div>□ A true detail about a different idea</div><div class="selected">✓ A detail that shows the result</div></aside>
    </section>
    <section id="leveling" aria-labelledby="leveling-heading">
      <div class="section-head"><div><h2 id="leveling-heading">Leveling practice</h2>
      <p>Choose a level for independent practice or start an adaptive path. Labels describe practice difficulty.</p></div></div>
      <div class="cards" aria-label="Practice sets by level">${library.bank.map((sets,index) => {
        const stage = index+1;
        const complete = sets.filter(set=>saved[set.id]?.done && !earlierPracticeAttempt(activities[set.id],saved[set.id])).length;
        return `<article class="card leveling-card">
          <h3>${practiceStages[stage]}</h3><p>${stageDescriptions[stage]}</p>
          <span class="status">${complete} of ${sets.length} sets complete</span>
          ${link("Browse "+sets.length+" "+practiceStages[stage]+" sets",routeLink(bankId(stage)),"light")}
        </article>`;
      }).join("")}</div>
      <div class="section-head"><div><h3>Adaptive paths</h3><p>Your answers determine the next passage’s difficulty.</p></div></div>
      <div class="cards">${pathCards}</div>
    </section>
    <section id="multi-select" aria-labelledby="multi-select-heading">
      <div class="section-head"><div><h2 id="multi-select-heading">Multi-select passages</h2>
      <p>Every question has more than one correct answer. Check each choice against the passage, then review the evidence and why each choice fits or falls short.</p></div></div>
      <div class="cards">${ids.filter(id => activities[id].section === "multi-select").map(card).join("")}</div>
    </section>
    <section id="practice" aria-labelledby="practice-heading">
      <div class="section-head"><div><h2 id="practice-heading">Skill practice</h2><p>Check each answer and see the evidence while you practice.</p></div></div>
      <div class="cards">${ids.filter(id => id.startsWith("drill-")).map(card).join("")}</div>
    </section>
    <section id="exams" aria-labelledby="exams-heading">
      <div class="section-head"><div><h2 id="exams-heading">Practice exams</h2><p>Check each answer as you go. Review all your answers when you finish.</p></div></div>
      <div class="cards exams">${ids.filter(id => id.startsWith("exam-")).map(card).join("")}</div>
    </section>
    <section id="resources" aria-labelledby="resources-heading">
      <div class="section-head"><div><h2 id="resources-heading">Official Florida resources</h2>
      <p>Reading Lab uses Florida’s Grade ${library.grade} blueprint as a guide. These forms include original passages and a public-domain selection from Florida’s sample. Your practice results ${storageAvailable ? "are saved in this browser" : "can be kept for this open page only"}.</p></div></div>
      <div class="panel resources">
        <a href="https://flfast.org/families.html" target="_blank" rel="noopener">Florida testing portal</a>
        <a href="https://cdn.fldoe.org/core/fileparse.php/20102/urlt/TDS-FAST-ELA.pdf" target="_blank" rel="noopener">FAST Reading blueprint</a>
        <a href="https://www.fldoe.org/file/20102/AchieveLevelDesc.pdf" target="_blank" rel="noopener">Florida achievement level descriptions</a>
        ${library.resources.map(([label,url]) => '<a href="'+url+'" target="_blank" rel="noopener">'+label+'</a>').join("")}
      </div>
    </section>`,!anchor);
  if (anchor) document.getElementById(anchor)?.scrollIntoView();
}
function renderPracticeBank(stage) {
  const sets = library.bank[stage-1];
  const done = sets.filter(set=>saved[set.id]?.done && !earlierPracticeAttempt(activities[set.id],saved[set.id])).length;
  setMain(`<section class="target-intro">
    <div class="eyebrow">Grade ${library.grade} · Leveling practice</div>
    <h1 class="page-title" tabindex="-1">${practiceStages[stage]} practice sets</h1>
    <p>${stageDescriptions[stage]} Each set has vocabulary in context, a multi-select question, a linked Part A and Part B, and another reading question. Check each answer for immediate feedback.</p>
    <div class="actions">${link("All practice levels",routeLink("leveling"),"light")}</div>
    <p class="target-progress"><strong>${done} of ${sets.length} sets complete</strong></p>
    </section><section class="cards bank-cards" aria-label="Practice sets">
    ${sets.map(set=>{
      const run = saved[set.id];
      const earlier = earlierPracticeAttempt(activities[set.id],run);
      const status = earlier ? "Earlier attempt saved" : run?.done ? score(run)+"/"+set.items.length+" correct" : run ? "In progress" : "";
      const action = run?.done ? "View results" : run ? "Resume" : "Start set";
      return `<article class="card"><h2>${escape(set.title)}</h2>
        <p>${escape(set.genre)}${set.words ? " · "+set.words+" words" : ""}${status ? " · "+escape(status) : ""}</p>
        ${link(action,routeLink(set.id),"light",action+" · "+set.title)}</article>`;
    }).join("")}
    </section>`);
  window.scrollTo(0,0);
}
function earlierPracticeAttempt(activity,run) {
  return !!(activity.passages?.[0]?.words && run?.route.length && !allItems[run.route[0]].passage.words);
}
function intro(a) {
  const fixed = a.mode === "fixed", adaptive = a.mode === "adaptive";
  const details = fixed ? "Check each answer to see the explanation and supporting text. You can skip questions and return to them before finishing."
    : adaptive ? "Check each answer to see the explanation and supporting text. Your answer helps choose the next question."
      : a.mode === "leveling" ? "Check each answer for coaching. Three or four correct answers raise the challenge when a harder stage is available. Two keep the same stage. One or zero steps back when the path has an earlier stage."
      : "Select your answer, then check it to see the explanation and supporting text.";
  setMain(`<section class="panel intro">
    <span class="chip ${adaptive ? "mint" : ""}">Grade ${library.grade} · ${activityType(a)}</span>
    <h1 class="page-title" tabindex="-1">${a.title}</h1>
    <p>${a.description}</p><p>${a.passages?.[0]?.words ? a.passages[0].words+" words · " : ""}${a.total} questions. ${details}</p>
    <p>On multi-select questions, pick the number shown. ${a.stage || a.mode === "leveling" ?
      "For Part A and Part B, select one answer in each part before checking them together." : "Checking an answer records your choice. Credit requires selecting every correct choice."}</p>
    <div class="actions">${button("Begin","begin")}${link("Back to library",libraryLink(a),"light")}</div>
    </section>`);
}
function createRun(a) {
  const run = {index:0, level:a.mode === "adaptive" ? 1 : 2, route:[], answers:{}, locked:{}, flags:{}, done:false};
  if (a.mode === "adaptive") run.route = [adaptiveItem(a,run).id];
  else if (a.mode === "leveling") {
    run.practiceRoundSize = questionsPerRound;
    addPracticeRound(a,run);
  }
  else run.route = a.passages.flatMap(p => p.items.map(item => item.id));
  return run;
}
function addPracticeRound(a,run) {
  const bank = run.practiceRoundSize ? library.bank : library.legacyBank;
  const passage = nextPracticePassage(a,run,allItems,bank,saved);
  run.route.push(...passage.items.map(item => item.id));
}
function activityType(a) {
  if (a.mode === "leveling") return "Leveling practice";
  if (a.stage) return practiceStages[a.stage]+" practice";
  if (a.section === "multi-select") return "Multi-select practice";
  if (a.mode === "drill") return "Skill practice";
  return a.mode === "adaptive" ? "Adaptive exam" : "Full-length exam";
}
function progressSnapshot(grade,activityId,run) {
  const source = libraries[grade], activity = source?.activities[activityId];
  if (!activity || !run) return null;
  const standardResults = {};
  let correct = 0, answered = 0;
  for (const id of run.route) {
    if (!run.locked[id]) continue;
    const item = source.items[id];
    if (!item) continue;
    answered++;
    const right = isCorrect(item,run.answers[id] ?? []);
    if (right) correct++;
    const code = "ELA."+grade+"."+item.benchmark;
    standardResults[code] ??= {answered:0,correct:0};
    standardResults[code].answered++;
    if (right) standardResults[code].correct++;
  }
  const currentItem = source.items[run.route[Math.min(run.index,run.route.length-1)]];
  const currentLevel = currentItem?.stage ?? activity.stage ?? (activity.mode === "leveling" ? run.level : null);
  return {
    grade, activity_id:activityId, activity_title:activity.title,
    activity_type:activityType(activity), activity_stage:activity.stage ?? null,
    current_level:currentLevel >= 1 && currentLevel <= 6 ? currentLevel : null,
    questions_answered:answered, questions_correct:correct,
    questions_total:activityTotal(activity,run), completed:!!run.done,
    standard_results:standardResults, run_state:JSON.parse(JSON.stringify(run)),
    client_updated_at:run.updatedAt ?? new Date().toISOString()
  };
}
function answeredCount(run) { return run.route.filter(id => run.locked[id]).length; }
function recorded(run, id) { return run.locked[id] ? run.answers[id] : []; }
function score(run) { return run.route.filter(id => isCorrect(allItems[id],recorded(run,id))).length; }
function heading(a, sub, returnTo) {
  return `<div class="session-head"><div><h1 class="page-title" tabindex="-1">${a.title}</h1><p class="muted">Grade ${library.grade} · ${sub}</p></div>${returnTo}</div>`;
}
function passageHtml(item, highlight) {
  const p = item.passage;
  const label = evidenceLabel(p);
  const words = p.words || p.blocks.reduce((count,block) =>
    count+(block.num ? passageWordCount(block.text.replaceAll("<br>"," ")) : 0),0);
  return `<div class="panel reading-panel"><article class="reading" aria-label="Reading passage" tabindex="0"><span class="eyebrow">${escape(p.genre)}</span>
    <h2>${escape(p.title)}</h2><div class="muted">${escape(p.credit)}${p.source ? ' · <a href="'+escape(p.source)+'" target="_blank" rel="noopener">Read the original</a>' : ''}</div>
    ${p.blocks.map(block => block.num
      ? '<div id="para-'+block.num+'" class="para '+(highlight && item.evidence.includes(block.num) ? "evidence" : "")+'"><span class="para-num" aria-label="'+label+' '+block.num+'">'+block.num+'</span><p>'+escape(block.text).replaceAll("&lt;br&gt;","<br>")+'</p></div>'
      : '<h3>'+escape(block.text)+'</h3>').join("")}</article>
    <p class="passage-word-count"><span>Passage word count</span> <strong>${words.toLocaleString("en-US")} words</strong></p></div>`;
}
function questionHtml(item, picks, graded, controls) {
  const multi = !item.parts && item.key.length > 1;
  const groups = item.parts ?? [{stem:item.stem,start:0,end:item.options.length}];
  return `<section class="panel item">${groups.map((part,partIndex)=>`<fieldset>
    <legend>${part.label ? '<span class="part-label">'+part.label+'</span>' : ""}${escape(part.stem)}</legend>
    <p class="muted">${multi ? "Select "+item.key.length+" answers." : "Select one answer."}</p>
    ${item.options.slice(part.start,part.end).map((option,offset) => {
      const i = part.start+offset;
      const selected = picks.includes(i), marked = graded ? option.correct ? "right" : selected ? "wrong" : "" : "";
      return '<label class="option '+marked+'"><input data-choice name="choice-'+partIndex+'" type="'+(multi ? "checkbox" : "radio")+'" value="'+i+'" '+(selected ? "checked " : "")+(graded ? "disabled" : "")+'><span><b>'+String.fromCharCode(65+offset)+'.</b> '+escape(option.text)+
        (graded && option.correct ? ' <strong>· Correct choice</strong>' : graded && selected ? ' <strong>· Incorrect choice</strong>' : '')+'</span></label>';
    }).join("")}</fieldset>`).join("")}${controls}</section>`;
}
let danceSequence = 0;
function nextDanceUrl() {
  return "./celebration-cat.gif?play=2-"+(++danceSequence);
}
function feedback(item, picks, celebrate = false, streak = 0, perfectLabel = "") {
  const correct = isCorrect(item,picks);
  const found = picks.filter(index => item.key.includes(index)).length;
  const message = correct ? "Correct" : !picks.length ? "Unanswered" : item.parts
    ? "You answered "+found+" of 2 parts correctly." : item.key.length > 1
    ? "You found "+found+" of "+item.key.length+" correct choices." : "Review this answer";
  const label = evidenceLabel(item.passage);
  const playDance = celebrate && correct && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return `<div class="feedback ${correct ? "" : "missed"}" tabindex="-1">
    ${perfectLabel ? perfectCelebration(perfectLabel,playDance) : ""}
    ${streak ? kittyCelebration(streak,playDance) : correct ? `<div class="correct-celebration">
      <img src="${playDance ? nextDanceUrl() : "./celebration-cat.png"}" alt="" width="96" height="96">
      <div><strong>${message}</strong><p>Nice work!</p>
      <button class="replay-dance" type="button" data-action="replay-dance">Replay cat dance</button></div>
    </div>` : `<strong>${message}</strong>`}
    <p>${escape(item.explanation)}</p>
    <p class="muted">${item.benchmark ? "ELA."+library.grade+"."+item.benchmark+" · " : ""}${item.skill ?? item.category}</p>
    <div class="actions"><span>Supporting text</span>${item.evidence.map(n => '<button class="inline-button" data-action="evidence" data-index="'+n+'">'+label+' '+n+'</button>').join("")}</div>
    ${practiceChoiceReview(item,picks,library.grade)}</div>`;
}
let celebrationSequence = 0;
function celebrationUrl(name, play) {
  return play ? "./"+name+".gif?play="+celebrationSequence : "./"+name+"-still.png";
}
function replayCelebration(name, text) {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "" :
    `<button class="replay-dance" type="button" data-action="replay-celebration" data-asset="${name}">${text}</button>`;
}
function kittyCelebration(streak, play) {
  celebrationSequence++;
  const images = `<img src="${celebrationUrl("kitty-jump",play)}" alt="" width="128" height="128">`.repeat(streak);
  return `<div class="kitty-celebration" data-celebration>
    <strong role="status">Correct! ${streak} in a row</strong>
    <div class="kitty-line" aria-hidden="true">${images}</div>
    ${replayCelebration("kitty-jump","Replay kitty jumps")}
    </div>`;
}
function perfectCelebration(label, play) {
  celebrationSequence++;
  return `<div class="perfect-celebration" data-celebration>
    <strong role="status">${label}</strong>
    <img src="${celebrationUrl("tiger-roar",play)}" alt="" width="256" height="256">
    ${replayCelebration("tiger-roar","Replay tiger roar")}
    </div>`;
}
function perfectPracticeLabel(a,run) {
  const size = a.mode === "leveling" ? run.practiceRoundSize ?? 2 : a.total;
  if ((a.mode !== "drill" && a.mode !== "leveling") || (run.index+1)%size) return "";
  const last = run.index+1;
  const round = run.route.slice(last-size,last);
  if (!round.every(id=>isCorrect(allItems[id],recorded(run,id)))) return "";
  const bankComplete = a.stage && !earlierPracticeAttempt(a,run) && library.bank[a.stage-1].every(set => {
    const attempt = saved[set.id];
    return set.id === place.id || (attempt?.done && !earlierPracticeAttempt(activities[set.id],attempt) && score(attempt) === set.items.length);
  });
  return bankComplete ? "Perfect level! All 30 sets correct." : "Perfect set! Every answer is correct.";
}
function mapHtml(run) {
  return `<details class="panel test-tools" ${main.querySelector(".test-tools")?.open ? "open" : ""}>
  <summary>Question navigator · ${answeredCount(run)} answered</summary><div class="question-map">${run.route.map((id,i) => {
    const answered = !!run.locked[id], flagged = !!run.flags[id];
    return '<button class="map-button '+(answered ? "answered " : "")+(flagged ? "flagged" : "")+'" aria-current="'+(i===run.index)+'" aria-label="Question '+(i+1)+', '+(answered ? "answered" : "unanswered")+(flagged ? ", marked for review" : "")+'" data-action="jump" data-index="'+i+'">'+(i+1)+'</button>';
  }).join("")}</div></details>`;
}
function renderSession(a, run, {focus = true, celebrate = false} = {}) {
  const id = run.route[run.index], item = allItems[id], picks = run.answers[id] ?? [];
  const fixed = a.mode === "fixed", leveling = a.mode === "leveling";
  const graded = !!run.locked[id];
  const total = activityTotal(a,run), end = run.index+1 === total;
  const size = run.practiceRoundSize ?? 2;
  const note = activityType(a);
  const lastInPassage = leveling && (run.index+1)%size === 0;
  const streak = !fixed && a.mode !== "adaptive" && graded ? currentStreak(run,allItems) : 0;
  const next = fixed && end ? button("Review and finish","submit",graded ? "" : "light") :
    button(end ? "See results" : lastInPassage ? "Next passage" : graded ? "Next question" : "Skip question","next",graded ? "" : "light");
  const controls = (graded ? feedback(item,picks,celebrate,streak,perfectPracticeLabel(a,run)) : "")+'<div class="actions">'+
    (graded ? "" : button(item.parts ? "Check both answers" : "Check answer","lock"))+(graded || fixed ? next : "")+
    (fixed && run.index > 0 ? button("Previous","prev","light") : "")+
    (fixed ? button(run.flags[id] ? "Remove flag" : "Flag for review","flag","light") : "")+
    '</div><p class="notice" data-notice role="status" hidden></p>';
  const leave = `<div class="actions">${earlierPracticeAttempt(a,run) ? button("Start longer version","restart","light") : ""}${link("Save and exit",libraryLink(a),"light")}</div>`;
  setMain(heading(a,note,leave)+`<div class="progress-row"><span>Question ${run.index+1} of ${total}</span>
    <progress aria-label="Questions checked" max="${total}" value="${answeredCount(run)}"></progress>
    ${a.mode === "adaptive" ? '<span class="chip">'+tiers[item.difficulty]+'</span>' : ""}
    ${leveling ? `<span class="chip mint">${practiceStages[item.stage]} · Passage ${Math.floor(run.index/size)+1} of ${levelingRounds}</span>` : ""}
    ${fixed ? button("Submit exam","submit","light") : ""}</div>
    <div class="workbench">${passageHtml(item,graded)}${questionHtml(item,picks,graded,controls)}</div>${fixed ? mapHtml(run) : ""}`,focus);
  const reading = main.querySelector(".reading");
  if (readPosition.id === item.passageId) reading.scrollTop = readPosition.top;
  reading.addEventListener("scroll", () => {readPosition = {id:item.passageId,top:reading.scrollTop};});
  if (fixed) updateProgress(a,run);
}
function results(a, run) {
  const accuracy = score(run);
  const total = activityTotal(a,run);
  const size = run.practiceRoundSize ?? 2;
  const stats = Object.values(categories).flatMap(category => {
    const items = run.route.map(id => allItems[id]).filter(item => item.category === category);
    if (!items.length) return [];
    const count = items.filter(item => isCorrect(item,recorded(run,item.id))).length;
    return ['<div class="metric"><strong>'+count+'/'+items.length+'</strong>'+category+'</div>'];
  });
  const questions = run.route.map(id=>allItems[id]);
  for (const [label,group] of [
    ["Multi-select",questions.filter(item=>!item.parts && item.key.length>1)],
    ["Part A and Part B",questions.filter(item=>item.parts)]
  ]) {
    if (group.length) stats.push('<div class="metric"><strong>'+group.filter(item=>isCorrect(item,recorded(run,item.id))).length+'/'+group.length+'</strong>'+label+'</div>');
  }
  const rounds = a.mode === "leveling" ? Array.from({length:levelingRounds}, (_,index) => {
    const items = run.route.slice(index*size,(index+1)*size).map(id=>allItems[id]);
    const correct = items.filter(item=>isCorrect(item,recorded(run,item.id))).length;
    return `<li><strong>${practiceStages[items[0].stage]}</strong> · ${escape(items[0].passage.title)} · ${correct}/${items.length} correct</li>`;
  }).join("") : "";
  const perfect = accuracy === total ? perfectPracticeLabel(a,run) : "";
  setMain(heading(a,"Results",link("Back to library",libraryLink(a),"light"))+
    `<section class="panel"><h2 class="page-title">${accuracy} of ${total} correct</h2>
    <p class="muted">Practice accuracy · ${Math.round(accuracy/total*100)}%</p>
    ${perfect ? perfectCelebration(perfect,false) : ""}
    ${rounds ? `<h3>Your passage results</h3><ol class="level-results">${rounds}</ol><p class="muted">These are practice results. Florida FAST reports official achievement levels.</p>` : ""}
    <div class="overview">${stats.join("")}</div><div class="actions">
    ${button("Review all answers","review")}${accuracy < total ? button("Review missed answers","mistakes","light") : ""}
    ${button(earlierPracticeAttempt(a,run) ? "Start longer version" : "Start a new attempt","restart","light")}</div></section>`);
}
function review(a, run) {
  const ids = run.route.filter(id => reviewFilter === "all" || !isCorrect(allItems[id],recorded(run,id)));
  const id = ids[run.reviewIndex], item = allItems[id], picks = recorded(run,id);
  const realIndex = run.route.indexOf(id)+1;
  const streak = a.mode === "drill" || a.mode === "leveling" ? currentStreak(run,allItems,realIndex-1) : 0;
  const controls = feedback(item,picks,false,streak)+'<div class="actions">'+
    (run.reviewIndex > 0 ? button("Previous","review-prev","light") : "")+
    (run.reviewIndex+1 < ids.length ? button("Next review item","review-next") : button("Return to results","results"))+'</div>';
  setMain(heading(a,"Answer review · Question "+realIndex+" · "+(run.reviewIndex+1)+" of "+ids.length,
    button("Back to results","results","light"))+
    '<div class="workbench">'+passageHtml(item,true)+questionHtml(item,picks,true,controls)+'</div>');
}
function updateProgress(a,run) {
  const progress = main.querySelector("progress");
  if (progress) progress.value = answeredCount(run);
  if (a.mode !== "fixed") return;
  const tools = main.querySelector(".test-tools");
  if (tools) tools.outerHTML = mapHtml(run);
}
function submitDialog(a, run, restart = false) {
  const dialog = document.createElement("dialog");
  dialog.className = "dialog";
  const left = activityTotal(a,run)-answeredCount(run);
  const title = restart ? "Start a new attempt?" : "Submit this exam?";
  const message = restart ? "This replaces the saved attempt and its answer review." : (left ? left+" question"+(left===1 ? " has" : "s have")+" yet to be checked. " : "")+"Submitting opens your score and the answer explanations.";
  dialog.innerHTML = '<h2>'+title+'</h2><p>'+message+'</p><form method="dialog" class="actions"><button class="btn light" value="cancel" autofocus>Cancel</button><button class="btn" value="confirm">'+(restart?"Start over":"Submit exam")+'</button></form>';
  main.append(dialog);
  dialog.addEventListener("close", () => {
    if (dialog.returnValue === "confirm") {
      if (restart) { saved[place.id] = createRun(a); save(); renderSession(a,saved[place.id]); }
      else finish(a,run);
    }
    dialog.remove();
  });
  dialog.showModal();
}
function finish(a,run) { run.done = true; save(); results(a,run); window.scrollTo(0,0); }

main.addEventListener("change", event => {
  const input = event.target;
  if (!input.matches("input[data-choice]") || !place.id) return;
  const a = activities[place.id], run = saved[place.id], item = allItems[run.route[run.index]];
  const selected = [...main.querySelectorAll("input[data-choice]:checked")].map(node => Number(node.value));
  run.answers[item.id] = selected;
  save();
  updateProgress(a,run);
  const notice = main.querySelector("[data-notice]");
  if (notice) notice.hidden = true;
});

main.addEventListener("click", event => {
  const target = event.target.closest("[data-action]");
  if (!target || !place.id) return;
  const a = activities[place.id], run = saved[place.id], action = target.dataset.action;
  if (action === "replay-dance") {
    const cat = target.closest(".correct-celebration")?.querySelector("img");
    if (cat) cat.src = nextDanceUrl();
    return;
  }
  if (action === "replay-celebration") {
    celebrationSequence++;
    target.closest("[data-celebration]").querySelectorAll("img").forEach(image => {
      image.src = celebrationUrl(target.dataset.asset,true);
    });
    return;
  }
  if (action === "evidence") {
    const block = main.querySelector("#para-"+target.dataset.index);
    main.querySelector(".evidence-focus")?.classList.remove("evidence-focus");
    block?.classList.add("evidence-focus");
    block?.scrollIntoView({block:"nearest",behavior:"instant"});
    return;
  }
  if (action === "begin") { saved[place.id] = createRun(a); save(); renderSession(a,saved[place.id]); return; }
  if (action === "restart") { submitDialog(a,run,true); return; }
  if (action === "submit") { submitDialog(a,run); return; }
  if (action === "results") { results(a,run); return; }
  if (action === "review" || action === "mistakes") {
    reviewFilter = action === "review" ? "all" : "missed";
    run.reviewIndex = 0; review(a,run); window.scrollTo(0,0); return;
  }
  if (action === "review-next" || action === "review-prev") {
    run.reviewIndex += action === "review-next" ? 1 : -1; review(a,run); window.scrollTo(0,0); return;
  }
  const id = run.route[run.index], item = allItems[id];
  if (action === "lock") {
    const picks = run.answers[id] ?? [];
    const complete = item.parts
      ? item.parts.every(part=>picks.filter(i=>i>=part.start && i<part.end).length === 1)
      : picks.length === item.key.length;
    if (!complete) {
      const notice = main.querySelector("[data-notice]");
      notice.textContent = item.parts ? "Select one answer in Part A and one answer in Part B."
        : "Select exactly "+item.key.length+" "+(item.key.length === 1 ? "answer" : "answers")+" before continuing.";
      notice.hidden = false;
      return;
    }
    run.locked[id] = true;
    save();
    renderSession(a,run,{celebrate:true});
    main.querySelector(".feedback")?.focus();
    return;
  }
  if (action === "flag") { run.flags[id] = !run.flags[id]; save(); renderSession(a,run,{focus:false}); main.querySelector('[data-action="flag"]')?.focus(); return; }
  if (action === "prev") run.index--;
  if (action === "jump") run.index = Number(target.dataset.index);
  if (action === "next") {
    if (run.index+1 === activityTotal(a,run)) { finish(a,run); return; }
    if (a.mode === "adaptive") {
      run.level = nextLevel(run.level,isCorrect(item,recorded(run,id)));
      run.route.push(adaptiveItem(a,run).id);
    }
    if (a.mode === "leveling" && run.index+1 === run.route.length) addPracticeRound(a,run);
    run.index++;
  }
  save();
  renderSession(a,run);
  window.scrollTo(0,0);
});

function route() {
  const path = location.hash.slice(1);
  const isGrade10 = path === "grade-10" || path.startsWith("grade-10/");
  const id = isGrade10 ? path.slice("grade-10/".length) : path;
  library = libraries[isGrade10 ? 10 : 9];
  ({activities, items:allItems, saved} = library);
  const a = Object.hasOwn(activities,id) ? activities[id] : null;
  const sections = ["targeted","leveling","multi-select","practice","exams","resources"];
  const stage = Number(/^level-bank-([1-6])$/.exec(id)?.[1]);
  const section = sections.includes(id) || stage ? id : a?.section ?? (a?.targeted ? "targeted" : "");
  document.title = "Reading Lab | Grade "+library.grade+" FAST Practice";
  document.querySelector(".brand").href = routeLink();
  document.querySelectorAll("[data-section]").forEach(link => { link.href = routeLink(link.dataset.section); });
  document.querySelectorAll("[data-grade]").forEach(link => {
    link.href = link.dataset.grade === "9" ? "#"+section : "#grade-10"+(section ? "/"+section : "");
    if (Number(link.dataset.grade) === library.grade) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  });
  readPosition = {id:null,top:0};
  if (id === "account" || id === "teacher") {
    place = {id:null,screen:id};
    window.ReadingLabBackend?.render(id,main);
    return;
  }
  if (id === "targeted") { place = {id:null,screen:"targeted"}; renderTargeted(); return; }
  if (stage) { place = {id:null,screen:"practice-bank"}; renderPracticeBank(stage); return; }
  if (!a) { place = {id:null,screen:"home"}; home(sections.includes(id) ? id : null); if (!id) window.scrollTo(0,0); return; }
  place = {id,screen:"activity"};
  window.scrollTo(0,0);
  const run = saved[id];
  if (run?.done) results(a,run);
  else if (run) renderSession(a,run);
  else intro(a);
}
document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
});
window.addEventListener("hashchange", route);
route();
window.ReadingLabBackend?.start({libraries,refresh:route,snapshotFor:progressSnapshot});

