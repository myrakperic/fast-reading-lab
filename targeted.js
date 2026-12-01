"use strict";

const targetedNames = {
  9: {
    "R.2.1":"Text structure and features", "R.2.2":"Support for a central idea",
    "R.3.1":"Figurative language and mood", "R.2.3":"Purpose through appeals",
    "R.3.4":"Rhetorical choices", "R.1.3":"Narrator perspective and irony",
    "R.3.3":"Adaptations of source texts", "R.1.4":"Epic poetry",
    "R.1.1":"Literary elements", "R.1.2":"Development of universal themes"
  },
  10: {
    "R.1.2":"Comparing universal themes", "R.3.1":"Figurative language and mood",
    "R.3.4":"Effectiveness of rhetoric", "R.2.3":"Purpose in historical speeches",
    "R.2.1":"Impact of text structures", "R.1.1":"Layers of literary meaning",
    "V.1.3":"Context and connotation", "R.2.2":"Central ideas in historical speeches",
    "R.1.3":"Coming of age and conflicting perspectives", "R.2.4":"Opposing arguments"
  }
};

function evidenceLabel(passage) {
  return passage.genre.includes("poetry") || passage.genre === "Poetry" ? "Stanza" : "Paragraph";
}

function parseTargeted(sources) {
  // @ id | benchmark | genre | title | credit | source URL
  // ? stem | explanation | *evidence numbers ~ choice ~ rationale
  // ! stem | explanation | *one evidence number ~ rationale
  // An asterisk marks a correct choice. Hash-prefixed lines are unnumbered headings.
  const passages = [];
  for (const line of sources.join("\n").trim().split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (line.startsWith("@")) {
      const [id, benchmark, genre, title, credit = "Original passage · Reading Lab", source] = line.slice(1).split("|");
      passages.push({id:"target-"+id, benchmark, genre, title, credit, source, blocks:[], items:[]});
      continue;
    }
    const p = passages.at(-1);
    if (line.startsWith("?") || line.startsWith("!")) {
      const [stem, explanation, ...choices] = line.slice(1).split("|");
      const id = p.id+"-"+(p.items.length+1);
      const options = stableOrder(choices.length,id).map(i => {
        const choice = choices[i];
        const correct = choice.startsWith("*");
        const [refs, text, reason] = choice.replace(/^\*/,"").split("~");
        return {correct, refs:refs.split(",").map(Number),
          text:reason ? text : evidenceLabel(p)+" "+refs, reason:reason ?? text};
      });
      const key = options.flatMap((option,i) => option.correct ? [i] : []);
      const evidence = [...new Set(options.filter(o=>o.correct).flatMap(o=>o.refs))].sort((a,b)=>a-b);
      p.items.push({id, passageId:p.id, benchmark:p.benchmark, category:categories[p.benchmark.startsWith("V")?"3":p.benchmark[2]],
        stem, explanation, evidence, options, key, detailed:true, evidenceQuestion:line.startsWith("!")});
    } else if (line.startsWith("#")) {
      p.blocks.push({num:null,text:line.slice(1)});
    } else {
      p.blocks.push({num:p.blocks.filter(block=>block.num).length+1,text:line});
    }
  }
  return passages;
}

function renderTargeted() {
  const groups = Object.entries(targetedNames[library.grade]);
  const total = library.targets.filter(p=>saved[p.id]?.done).length;
  const cards = groups.map(([benchmark,name])=>{
    const passages = library.targets.filter(p=>p.benchmark===benchmark);
    return `<article class="panel target-group" id="skill-${benchmark.replaceAll(".","-")}">
      <h2>${name}</h2><p class="muted">ELA.${library.grade}.${benchmark}</p>
      ${passages.map(p=>{
        const run=saved[p.id];
        const status=run?.done ? score(run)+"/"+p.items.length+" correct" : run ? "In progress" : p.genre;
        return '<div class="target-entry"><div><h3>'+escape(p.title)+'</h3><span class="muted">'+status+'</span></div>'+
          link(run?.done ? "Review" : run ? "Resume" : "Start",routeLink(p.id),"light")+'</div>';
      }).join("")}</article>`;
  });
  setMain(`<section class="target-intro">
      <div class="eyebrow">Grade ${library.grade} · ELA Reading</div>
      <h1 class="page-title" tabindex="-1">Targeted practice</h1>
      <p>Choose a skill and read a short passage. Check each answer to see why each choice fits or falls short and where to look in the text.</p>
      <p class="target-progress"><strong>${total} of ${library.targets.length} passages complete</strong></p>
    </section><section class="target-grid" aria-label="Grade ${library.grade} benchmark practice">${cards.join("")}</section>`);
  window.scrollTo(0,0);
}

function practiceChoiceReview(item,picks,grade) {
  if (!item.detailed) return "";
  const label = evidenceLabel(item.passage);
  const tip = item.evidenceQuestion
    ? "Underline the part of the claim you need to prove. Choose the passage section that directly proves it, even if another section discusses the same topic."
    : practiceTip(item,grade);
  const groups = item.parts ?? [{start:0,end:item.options.length}];
  const explanations = groups.map(part => `
    ${part.label ? '<h4>'+part.label+'</h4>' : ''}
    <ol class="choice-review" type="A">${item.options.slice(part.start,part.end).map((option,offset)=>{
    const index = part.start+offset;
    const state=option.correct
      ? (picks.includes(index) ? "Correct · Selected" : "Correct · Missed")
      : (picks.includes(index) ? "Incorrect · Selected" : "Incorrect choice");
    return '<li><strong>'+state+'</strong><p>'+escape(option.reason)+'</p>'+
      option.refs.map(n=>'<button class="inline-button" data-action="evidence" data-index="'+n+'">'+label+' '+n+'</button>').join(" ")+'</li>';
  }).join("")}</ol>`).join("");
  return `<section class="practice-coaching" aria-label="Practice coaching">
    ${tip ? '<div class="strategy"><strong>Try this strategy</strong><p>'+escape(tip)+'</p></div>' : ''}
    <h3>Why each choice fits or falls short</h3>
    ${explanations}</section>`;
}

