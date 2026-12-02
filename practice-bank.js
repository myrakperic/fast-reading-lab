"use strict";

const practiceTexts = [...foundationPractice, ...bridgePractice, ...stretchPractice];
const advancedPracticeTexts = {4:level3Long,5:level4Long,6:level5Long};
const bankId = stage => "level-bank-"+stage;

function createPracticeBank(grade) {
  const earlierPassages = [];
  const bank = practiceTexts.map((source, stageIndex) => {
    const stage = stageIndex+1;
    const advancedRows = advancedPracticeTexts[stage]?.trim().split(/\r?\n/);
    const sets = source.trim().split(/\r?\n/).map((row, setIndex) => {
      const core = row.split("|").map(field => field.trim());
      const id = "level-set-"+stage+"-"+(setIndex+1);
      const original = createPracticePassage(grade,stage,id,core);
      if (!advancedRows) return original;
      earlierPassages.push(original);
      return createPracticePassage(grade,stage,id,core,advancedRows[setIndex]);
    });
    return advancedRows ? alternatePracticeLengths(sets) : sets;
  });
  return {bank,earlierPassages};
}

function alternatePracticeLengths(sets) {
  const ordered = [...sets].sort((a,b)=>a.words-b.words);
  const alternating = [];
  for (let short=0, long=ordered.length-1; short<=long; short++, long--) {
    alternating.push(ordered[short]);
    if (short!==long) alternating.push(ordered[long]);
  }
  return alternating;
}

function createPracticePassage(grade,stage,id,core,extension) {
  const [
    title, genre, first, second, third, fourth,
    word, meaning, wrongWord1, wrongWord2, wrongWord3, wordClue,
    evidence1, evidence2, wrongEvidence1, wrongEvidence2, multiStem,
    readingAnswer, wrongReading1, wrongReading2, wrongReading3, readingStem,
    detailStem, detailAnswer, wrongDetail1, wrongDetail2, wrongDetail3, bestRef, evidenceReason
  ] = core;
  const paragraphs = [first, second, third, fourth];
  const expanded = extension?.split("|").map(field=>field.trim());
  const {blocks, refs} = practiceParagraphs(paragraphs,genre,expanded);
  const words = expanded ? blocks.filter(block=>block.num).reduce((count,block)=>count+passageWordCount(block.text),0) : 0;
  const passage = {id,title,genre,stage,blocks,words,credit:"Original practice passage · Reading Lab",items:[]};
  const lead = genre === "Fiction" ? "Fiction" : genre === "Paired texts" ? "Paired texts" : "Informational text";
  const updateReferences = text => text.replace(/\b(paragraphs?\s+)([1-4])\b(?:([–-])([1-4])\b)?/gi,
    (_,label,first,dash,last) => label+refs[first]+(last ? dash+refs[last] : ""));
  const ref = refs[bestRef];
  const vocabRef = refs[2];
  const clue = updateReferences(wordClue);
  const rationale = updateReferences(evidenceReason);
  const vocabulary = [
    practiceOption(meaning,true,vocabRef,clue),
    ...[wrongWord1,wrongWord2,wrongWord3].map(text => practiceOption(text,false,vocabRef,
      `Substituting “${text}” changes what the sentence is saying. ${clue}`))
  ];
  addPracticeItem(passage,grade,"vocabulary",`What does “${word}” mean as used in paragraph ${vocabRef}?`,vocabulary,clue,"Vocabulary in context");

  if (expanded) {
    const options = advancedOptions(expanded.slice(6,10),2,refs);
    addPracticeItem(passage,grade,"multi-select",expanded[5],options,options.slice(0,2).map(option=>option.reason).join(" "),lead);
  } else {
    const multi = [
      ...[evidence1,evidence2].map(text => practiceOption(text,true,2,
        `Paragraph 2 supports this choice directly. Test it alongside the other supported detail, “${text === evidence1 ? evidence2 : evidence1}.”`)),
      ...[wrongEvidence1,wrongEvidence2].map(text => practiceOption(text,false,2,
        `The details that answer this question are “${evidence1}” and “${evidence2}.” This choice does not show the same thing in paragraph 2.`))
    ];
    addPracticeItem(passage,grade,"multi-select",multiStem,multi,
      `Read paragraph 2 for both details. The supported choices are “${evidence1}” and “${evidence2}.”`,lead);
  }

  const reading = [
    practiceOption(readingAnswer,true,ref,rationale),
    ...[wrongReading1,wrongReading2,wrongReading3].map(text => practiceOption(text,false,ref,
      `This interpretation does not fit the key evidence. ${rationale}`))
  ];
  const evidence = paragraphs.map((text,index) => {
    const num = refs[index+1];
    return practiceOption(expanded ? text : "Paragraph "+num,num === ref,num,
      num === ref ? rationale : `This paragraph begins “${firstSentence(text)}” Recheck paragraph ${ref} for the strongest support. ${rationale}`);
  });
  const evidenceChoices = grade === 10 ? evidence : evidence.slice(0,3);
  addPracticeItem(passage,grade,"paired",updateReferences(readingStem),reading,rationale,lead,evidenceChoices);

  if (expanded) {
    const options = advancedOptions(expanded.slice(11,15),1,refs);
    addPracticeItem(passage,grade,"reading",expanded[10],options,options[0].reason,lead);
  } else {
    const detail = [
      practiceOption(detailAnswer,true,4,`Paragraph 4 supports this answer. Read it again and match the detail to “${detailAnswer}.”`),
      ...[wrongDetail1,wrongDetail2,wrongDetail3].map(text => practiceOption(text,false,4,
        `Check what paragraph 4 actually supports. It points to “${detailAnswer},” so this choice goes beyond or changes the information given.`))
    ];
    addPracticeItem(passage,grade,"reading",detailStem,detail,
      `The answer is “${detailAnswer}.” Return to paragraph 4 and compare that detail with the wording of the question.`,lead);
  }
  return passage;
}

function practiceParagraphs(paragraphs,genre,expanded) {
  const blocks = [];
  const refs = {};
  let num = 0;
  paragraphs.forEach((text,index)=>{
    const anchor = index+1;
    if (genre === "Paired texts" && (index === 0 || index === 2)) {
      blocks.push({num:null,text:index === 0 ? "Text A" : "Text B"});
    }
    const additions = expanded ? expanded[anchor].split(/\s+~\s+/).map(value=>value.trim()).filter(Boolean) : [];
    [text,...additions].forEach((paragraph,offset)=>{
      const key = offset ? anchor+String.fromCharCode(96+offset) : String(anchor);
      refs[key] = ++num;
      blocks.push({num,text:paragraph});
    });
  });
  return {blocks,refs};
}

function passageWordCount(text) {
  return (text.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu) ?? []).length;
}

function advancedOptions(fields,correctCount,refs) {
  return fields.map((field,index)=>{
    const [text,anchors,reason] = field.split("~").map(value=>value.trim());
    return {text,correct:index<correctCount,refs:anchors.split(",").map(key=>refs[key.trim()]),reason};
  });
}

function practiceOption(text, correct, ref, reason) {
  return {text,correct,refs:[ref],reason};
}

function firstSentence(text) {
  return text.match(/^[^.!?]+[.!?]/)?.[0] ?? text;
}

function addPracticeItem(passage, grade, kind, stem, choices, explanation, skill, evidenceChoices) {
  const id = passage.id+(passage.words ? "-long" : "")+"-"+kind;
  const shuffle = (options,label) => stableOrder(options.length,grade+"-"+id+label).map(index => options[index]);
  const options = shuffle(choices,"A");
  const parts = evidenceChoices ? [
    {label:"Part A", stem, start:0, end:options.length},
    {label:"Part B", stem:passage.words ? "Which excerpt provides the strongest evidence for the correct answer to Part A?"
      : "Which paragraph provides the strongest evidence for the correct answer to Part A?",
      start:options.length,end:options.length+evidenceChoices.length}
  ] : undefined;
  if (parts) options.push(...shuffle(evidenceChoices,"B"));
  const key = options.flatMap((option,index)=>option.correct ? [index] : []);
  const evidence = [...new Set(key.flatMap(index=>options[index].refs))];
  passage.items.push({id,passageId:passage.id,stage:passage.stage,kind,stem,options,key,evidence,parts,
    explanation,skill,detailed:true,benchmark:kind === "vocabulary" ? "V.1.3" : undefined,
    category:kind === "vocabulary" || passage.genre === "Paired texts" ? categories["3"]
      : passage.genre === "Fiction" ? categories["1"] : categories["2"]});
}
