"use strict";

const practiceStages = ["", "Level 1", "Level 2", "Upper Level 2", "Level 3", "Level 4", "Level 5"];
const stageDescriptions = [
  "", "Find explicit details and use nearby clues to figure out word meanings.",
  "Connect a character’s actions or an author’s ideas across paragraphs.",
  "Distinguish strong evidence from details that are only related.",
  "Build stamina with longer passages that ask you to connect details and draw inferences.",
  "Analyze how an author develops an argument or theme across a longer text, including its trade-offs and counterevidence.",
  "Work through the longest sets and weigh competing evidence, qualified claims, and interpretations."
];
const levelingRounds = 3;
const questionsPerRound = 4;
const levelingPaths = [
  {title:"Build foundations", description:"Start with clear events, explicit ideas, and evidence you can find in one paragraph. Work up to short inferences across paragraphs.", starts:[
    {id:"level-1-2", start:1, min:1, max:2, label:"Level 1 to 2"},
    {id:"level-2-growth", start:2, min:2, max:3, label:"Level 2 to Upper Level 2"}
  ]},
  {title:"Bridge to Level 3", description:"Connect details across the passage, sort strong evidence from related details, and explain what a section contributes.", starts:[
    {id:"level-2-3", start:3, min:2, max:4, label:"Upper Level 2 to Level 3"}
  ]},
  {title:"Stretch to Level 5", description:"Work through denser passages, competing interpretations, and paired texts. Weigh how an author’s choices shape meaning or an argument.", starts:[
    {id:"level-3-5", start:4, min:4, max:6, label:"Level 3 to 5"},
    {id:"level-4-5", start:5, min:4, max:6, label:"Level 4 to 5"}
  ]}
];

const levelingAlternates = {
  9:[["9schedule","9lunch"], ["9dunes","9brush"], ["9stairs","9canal"],
    ["9fog","9benchkey"], ["9clock","9stagebus"], ["9echo","9epic2"]],
  10:[["10route","10bell"], ["10coldcase","10harborword"], ["10swim","10dust"],
    ["10spring","10forgehour"], ["10ledgerword","10remnant"], ["10bikes","10courts"]]
};

function practiceLibraries(grade, targets, drills) {
  const original = parseTargeted(window.levelingSources[grade]);
  const legacyBank = levelingAlternates[grade].map((ids, index) =>
    [original[index], ...ids.map(id => targets.find(p => p.id === "target-"+id))]
      .map(passage => {
        const items = passage === original[index]
          ? [passage.items[index === 5 ? 1 : 0], passage.items.at(-1)]
          : passage.items;
        return {...passage, stage:index+1, items};
      })
  );
  const multi = [...drills, ...original].map(passage => ({
    ...passage,
    items:passage.items.filter(item => item.key.length > 1)
  }));
  return {...createPracticeBank(grade), legacyBank, multi, original};
}

function nextPracticePassage(activity, run, items, bank, saved) {
  const size = run.practiceRoundSize ?? 2;
  const previous = run.route.slice(-size).map(id => items[id]);
  const used = new Set(run.route.map(id => items[id].passageId));
  const score = previous.filter(item => isCorrect(item,run.answers[item.id])).length;
  const change = score >= Math.ceil(size*.75) ? 1 : score <= Math.floor(size*.25) ? -1 : 0;
  const current = previous[0]?.stage ?? activity.start;
  const stage = previous.length ? Math.max(activity.min,Math.min(activity.max,current+change)) : activity.start;
  const available = bank[stage-1].filter(passage => !used.has(passage.id));
  const unfinished = available.filter(passage => {
    const attempt = saved[passage.id];
    return !attempt?.done || attempt.route[0] !== passage.items[0].id;
  });
  const eligible = unfinished.length ? unfinished : available;
  if (eligible[0]?.words && run.route.length%(2*size) === size) {
    return eligible.reduce((longer,passage)=>longer.words>=passage.words ? longer : passage);
  }
  return eligible[0];
}

function activityTotal(activity, run) {
  return activity.mode === "leveling" && run ? levelingRounds*(run.practiceRoundSize ?? 2) : activity.total;
}

function currentStreak(run, items, checkedIndex = run.index) {
  let count = 0;
  for (let index = checkedIndex; index >= 0; index--) {
    const id = run.route[index];
    if (!run.locked[id] || !isCorrect(items[id],run.answers[id])) break;
    count++;
  }
  return count;
}
